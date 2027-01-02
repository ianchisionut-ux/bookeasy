import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { rateLimit } from '@/lib/rate-limit'
import { amountToMinorUnits, getInvoiceReference } from '@/lib/billing-invoice'
import {
  canReconcilePlatformIpay, getIpayInvoiceStatus, invoiceIdentity, IPAY_ATTEMPT_TTL_MS,
  signalIpayReconciliation,
} from '@/lib/billing-ipay'
import { isIpayOrderIdentityMatch } from '@/lib/payments/ipay'
import { loadIpayBusiness, reconcileIpayBusiness } from '@/lib/billing-ipay-reconciliation'

type Params = { params: Promise<{ id: string }> }
const json = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
const conflict = () => json({ error: 'Factura sau încercarea s-a schimbat. Reîncarcă pagina.' }, 409)

function eligible(b: Awaited<ReturnType<typeof loadIpayBusiness>>) {
  return b && b.billingIpayOrderNumber && ['NEPLATIT', 'RESTANT'].includes(b.billingStatus)
    && ['REGISTERED', 'VERIFYING', 'REVIEW_REQUIRED'].includes(b.billingIpayPaymentState ?? '')
    && b.billingIpayInvoiceReference && getInvoiceReference(b) === b.billingIpayInvoiceReference
    && b.billingCurrency === 'RON' && b.billingIpayCurrency === 946 && b.billingIpayAmountMinor
    && amountToMinorUnits(Number(b.billingAmount)) === b.billingIpayAmountMinor
}

function canRelease(b: NonNullable<Awaited<ReturnType<typeof loadIpayBusiness>>>) {
  return b.billingIpayPaymentState === 'REVIEW_REQUIRED' && !b.billingIpayOrderId &&
    Boolean(b.billingIpayStartedAt && Date.now() - b.billingIpayStartedAt.getTime() >= IPAY_ATTEMPT_TTL_MS)
}

export async function GET(_req: NextRequest, { params }: Params) {
  if (!(await auth() as any)?.isSuperAdmin) return json({ error: 'Acces interzis.' }, 403)
  const { id } = await params
  const b = await loadIpayBusiness(id)
  if (!b || !eligible(b)) return conflict()
  return json({ orderNumber: b.billingIpayOrderNumber, needsOrderId: !b.billingIpayOrderId, canRelease: canRelease(b) })
}

export async function POST(req: NextRequest, { params }: Params) {
  const session = await auth() as any
  if (!session?.isSuperAdmin || !session.userId || req.headers.get('origin') !== req.nextUrl.origin) return json({ error: 'Acces interzis.' }, 403)
  const { id } = await params
  if (!(await rateLimit(`ipay-review:${id}`, 15, 60 * 60_000)).allowed) return json({ error: 'Prea multe verificări. Revino mai târziu.' }, 429)
  const input = await req.json().catch(() => null)
  const b = await loadIpayBusiness(id)
  if (!b || !eligible(b) || input?.orderNumber !== b.billingIpayOrderNumber) return conflict()
  const where = {
    id, billingStatus: b.billingStatus, billingIpayOrderId: b.billingIpayOrderId,
    billingIpayOrderNumber: b.billingIpayOrderNumber, billingIpayPaymentState: b.billingIpayPaymentState,
    billingIpayInvoiceReference: b.billingIpayInvoiceReference, billingInvoiceUrl: b.billingInvoiceUrl,
    billingIpayStartedAt: b.billingIpayStartedAt, billingAmount: b.billingAmount, billingCurrency: b.billingCurrency,
    billingIpayAmountMinor: b.billingIpayAmountMinor, billingIpayCurrency: b.billingIpayCurrency,
  }
  if (input.action === 'release') {
    // This is ONLY for a lost register.do response when BT explicitly states
    // that no transaction exists. A known order always requires bank status.
    const reference = typeof input.bankReference === 'string' ? input.bankReference.trim() : ''
    if (!canRelease(b) || input.confirmedAbsent !== true || input.typedOrder !== b.billingIpayOrderNumber ||
        !/^[A-Za-z0-9][A-Za-z0-9._/# -]{4,79}$/.test(reference)) {
      return json({ error: 'Deblocarea necesită confirmarea BT că tranzacția nu există, numărul comenzii și referința răspunsului BT.' }, 409)
    }
    const record = `[BT iPay ${new Date().toISOString()}] ${session.userId} • ${b.billingIpayOrderNumber} • BT a confirmat absența tranzacției • ref. ${reference}`
    const released = await prisma.business.updateMany({
      where: { ...where, billingNote: b.billingNote },
      data: {
        billingNote: [b.billingNote, record].filter(Boolean).join('\n'), billingIpayPaymentState: 'DECLINED',
        billingIpayNextCheckAt: null, billingIpayPaymentError: 'Nu s-a înregistrat o plată. Poți încerca din nou.',
      },
    })
    if (released.count !== 1) return conflict()
    return json({ state: 'released', message: 'Factura rămâne neachitată. Proprietarul poate iniția o nouă plată.' })
  }
  if (input.action !== 'check') return json({ error: 'Operațiune necunoscută.' }, 400)
  if (!canReconcilePlatformIpay()) return json({ error: 'Verificarea BT iPay nu este configurată.' }, 503)
  try {
    if (!b.billingIpayOrderId) {
      if (typeof input.orderId !== 'string' || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(input.orderId)) {
        return json({ error: 'Introdu ID-ul BT al tranzacției, în format UUID.' }, 400)
      }
      const bank = await getIpayInvoiceStatus({ ...b, billingIpayOrderId: input.orderId })
      if (!isIpayOrderIdentityMatch(bank, invoiceIdentity(b))) return json({ error: 'BT nu a confirmat numărul comenzii, moneda și suma acestei facturi.' }, 409)
      const attached = await prisma.business.updateMany({
        where, data: { billingIpayOrderId: input.orderId, billingIpayPaymentState: 'VERIFYING', billingIpayNextCheckAt: null },
      })
      if (attached.count !== 1) return conflict()
      await signalIpayReconciliation()
    }
    const current = await loadIpayBusiness(id)
    if (!current || current.billingIpayOrderNumber !== b.billingIpayOrderNumber || current.billingIpayOrderId !== (b.billingIpayOrderId ?? input.orderId)) return conflict()
    const state = await reconcileIpayBusiness(current)
    if (state === 'stale') return conflict()
    return json({ state, message: state === 'confirmed' ? 'BT a confirmat plata.' : state === 'declined' ? 'BT a confirmat că plata nu a fost încasată.' : 'Plata rămâne în verificare. Nu iniția o a doua plată.' })
  } catch {
    return json({ error: 'Verificarea nu s-a putut finaliza. Reîncarcă starea înainte de a continua.' }, 502)
  }
}
