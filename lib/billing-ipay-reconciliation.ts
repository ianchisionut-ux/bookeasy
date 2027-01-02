import { prisma } from '@/lib/prisma'
import { amountToMinorUnits, getInvoiceReference } from '@/lib/billing-invoice'
import {
  getIpayInvoiceStatus,
  isIpayInvoiceConfirmed,
  isIpayInvoiceTerminalFailure,
  canReconcilePlatformIpay,
} from '@/lib/billing-ipay'
import { lockLaunchBusiness } from '@/lib/launch-campaign'

export type IpayReconciliationResult = 'confirmed' | 'declined' | 'pending' | 'stale'

const checkable = ['REGISTERED', 'VERIFYING', 'REVIEW_REQUIRED']
const queued = ['REGISTERED', 'VERIFYING']
const reviewAfter = 24 * 60 * 60_000

async function concurrentResult(business: NonNullable<Awaited<ReturnType<typeof loadIpayBusiness>>>): Promise<IpayReconciliationResult> {
  const current = await loadIpayBusiness(business.id)
  if (!current || current.billingIpayOrderId !== business.billingIpayOrderId ||
      current.billingIpayOrderNumber !== business.billingIpayOrderNumber ||
      current.billingIpayInvoiceReference !== business.billingIpayInvoiceReference) return 'stale'
  if (current.billingStatus === 'PLATIT' && current.billingIpayPaymentState === 'DEPOSITED') return 'confirmed'
  if (current.billingIpayPaymentState === 'DECLINED') return 'declined'
  return checkable.includes(current.billingIpayPaymentState ?? '') ? 'pending' : 'stale'
}

export async function reconcileIpayBusiness(business: Awaited<ReturnType<typeof loadIpayBusiness>>) {
  if (!business || !business.billingIpayOrderId || business.billingIpayAmountMinor === null) return 'stale' as const
  if (business.billingStatus === 'PLATIT' && business.billingIpayPaymentState === 'DEPOSITED') return 'confirmed' as const
  if (business.billingIpayPaymentState === 'DECLINED') return 'declined' as const
  if (!checkable.includes(business.billingIpayPaymentState ?? '')) return 'stale' as const
  if (
    getInvoiceReference(business) !== business.billingIpayInvoiceReference ||
    amountToMinorUnits(Number(business.billingAmount)) !== business.billingIpayAmountMinor ||
    business.billingCurrency.toUpperCase() !== 'RON'
  ) return 'stale' as const

  // The return page, manual review and queue can observe different responses.
  // Never downgrade a terminal state or apply an old result to a new invoice.
  const attempt = {
    id: business.id,
    billingIpayOrderId: business.billingIpayOrderId,
    billingIpayOrderNumber: business.billingIpayOrderNumber,
    billingIpayAmountMinor: business.billingIpayAmountMinor,
    billingIpayCurrency: business.billingIpayCurrency,
    billingIpayInvoiceReference: business.billingIpayInvoiceReference,
    billingInvoiceUrl: business.billingInvoiceUrl,
    billingAmount: business.billingAmount,
    billingCurrency: business.billingCurrency,
    billingStatus: { in: ['NEPLATIT', 'RESTANT'] as ('NEPLATIT' | 'RESTANT')[] },
    billingIpayPaymentState: { in: checkable },
  }
  const status = await getIpayInvoiceStatus(business)
  if (isIpayInvoiceConfirmed(status, business)) {
    const paidAt = new Date()
    const updated = await prisma.$transaction(async tx => {
      await lockLaunchBusiness(tx, business.id)
      const enrollment = await tx.launchEnrollment.findUnique({ where: { businessId: business.id } })
      const managed = Boolean(enrollment && !enrollment.cancelledAt)
      if (managed && enrollment!.billingCycle === null) return false
      const period = managed ? await tx.launchBillingPeriod.findUnique({
        where: { enrollmentId_cycle: { enrollmentId: enrollment!.id, cycle: enrollment!.billingCycle! } },
      }) : null
      if (managed && (!period || period.invoiceUrl !== business.billingInvoiceUrl || period.amountMinor !== business.billingIpayAmountMinor)) return false

      const changed = await tx.business.updateMany({
        where: attempt,
        data: {
          billingStatus: 'PLATIT',
          billingPaidAt: paidAt,
          billingIpayPaymentState: 'DEPOSITED',
          billingIpayPaymentError: null,
          billingIpayNextCheckAt: null,
          billingDueNotifiedAt: null,
        },
      })
      if (changed.count !== 1) return false

      // A campaign period is the billing source of truth. Record the deposit
      // there too, otherwise the next campaign sync could reopen the invoice.
      if (period && !period.paidAt) {
        const updatedPeriod = await tx.launchBillingPeriod.updateMany({
          where: {
            id: period.id,
            invoiceUrl: business.billingInvoiceUrl,
            amountMinor: business.billingIpayAmountMinor!,
            paidAt: null,
          },
          data: { paidAt },
        })
        // Rolling back is essential if the period changed after it was read.
        if (updatedPeriod.count !== 1) throw new Error('Perioada campaniei s-a modificat în timpul reconcilierii.')
      }
      // The daily billing job may have suspended this business after the
      // bank request started. Inspect the current row through a conditional
      // write, not the pre-bank snapshot; never undo a manual disable.
      const overdue = enrollment && !enrollment.cancelledAt
        ? await tx.launchBillingPeriod.count({ where: { enrollmentId: enrollment.id, amountMinor: { gt: 0 }, paidAt: null, startsAt: { lte: new Date(paidAt.getTime() - 15 * 86400000) } } })
        : 0
      if (!overdue) await tx.business.updateMany({
        where: { id: business.id, billingIpayOrderId: business.billingIpayOrderId, billingStatus: 'PLATIT', billingIpayPaymentState: 'DEPOSITED', billingSuspendedAt: { not: null } },
        data: { accountActive: true, billingSuspendedAt: null },
      })
      return true
    }, { timeout: 20000 })
    if (updated) return 'confirmed' as const
    const observed = await concurrentResult(business)
    return observed === 'pending' ? 'stale' as const : observed
  }

  if (isIpayInvoiceTerminalFailure(status, business)) {
    const changed = await prisma.business.updateMany({
      where: attempt,
      data: {
        billingIpayPaymentState: 'DECLINED',
        billingIpayPaymentError: String(status.actionCodeDescription || status.errorMessage || 'Plată refuzată').slice(0, 500),
        billingIpayNextCheckAt: null,
      },
    })
    return changed.count === 1 ? 'declined' as const : concurrentResult(business)
  }

  const changed = await prisma.business.updateMany({
    where: { ...attempt, billingIpayPaymentState: { in: queued } },
    data: { billingIpayPaymentState: 'VERIFYING', billingIpayPaymentError: 'Confirmarea băncii este în curs.' },
  })
  return changed.count === 1 ? 'pending' as const : concurrentResult(business)
}

export function loadIpayBusiness(id: string) {
  return prisma.business.findUnique({ where: { id } })
}

export async function reconcileIpayInvoicePayments() {
  if (!canReconcilePlatformIpay()) return { checked: 0, confirmed: 0, declined: 0 }
  const now = new Date()
  await prisma.business.updateMany({
    where: {
      billingIpayPaymentState: 'REGISTERING', billingIpayOrderId: null,
      OR: [{ billingIpayStartedAt: null }, { billingIpayStartedAt: { lte: new Date(now.getTime() - 30 * 60_000) } }],
    },
    data: { billingIpayPaymentState: 'REVIEW_REQUIRED', billingIpayPaymentError: 'Inițiere întreruptă. Verifică numărul comenzii în portalul BT.' },
  })
  const businesses = await prisma.business.findMany({
    where: {
      billingIpayPaymentState: { in: queued },
      billingIpayOrderId: { not: null },
      OR: [{ billingIpayNextCheckAt: null }, { billingIpayNextCheckAt: { lte: now } }],
    },
    orderBy: [{ billingIpayNextCheckAt: { sort: 'asc', nulls: 'first' } }, { billingIpayStartedAt: 'asc' }],
    take: 6,
  })
  let confirmed = 0
  let declined = 0
  let checked = 0
  async function check(business: typeof businesses[number]) {
    let claimed = false
    try {
      // Claim before the bank call. This also moves a pending or failed attempt
      // behind newer due invoices, so old orders cannot starve the queue.
      const claim = await prisma.business.updateMany({
        where: {
          id: business.id,
          billingIpayOrderId: business.billingIpayOrderId,
          billingIpayPaymentState: { in: queued },
          billingIpayNextCheckAt: business.billingIpayNextCheckAt,
        },
        data: { billingIpayNextCheckAt: new Date(Date.now() + 5 * 60_000) },
      })
      if (claim.count !== 1) return
      claimed = true
      checked++
      const result = await reconcileIpayBusiness(business)
      if (result === 'confirmed') { confirmed++; return }
      if (result === 'declined') { declined++; return }
    } catch (error) {
      console.error(`[billing-ipay:${business.id}] Reconciliere eșuată:`, error instanceof Error ? error.message : error)
    }
    if (claimed && (!business.billingIpayStartedAt || now.getTime() - business.billingIpayStartedAt.getTime() >= reviewAfter)) {
      // A timeout cannot establish that the bank did not collect the payment.
      await prisma.business.updateMany({
        where: { id: business.id, billingIpayOrderId: business.billingIpayOrderId, billingIpayPaymentState: { in: queued } },
        data: { billingIpayPaymentState: 'REVIEW_REQUIRED', billingIpayNextCheckAt: null, billingIpayPaymentError: 'Verificarea automată a depășit 24 h. Verifică plata la BT.' },
      })
    }
  }
  for (let i = 0; i < businesses.length; i += 3) await Promise.all(businesses.slice(i, i + 3).map(check))
  // A cooldown is still pending work, even if this round returned no due rows.
  const pending = Boolean(await prisma.business.findFirst({
    where: { billingIpayPaymentState: { in: ['REGISTERING', ...queued] } }, select: { id: true },
  }))
  return { checked, confirmed, declined, pending }
}
