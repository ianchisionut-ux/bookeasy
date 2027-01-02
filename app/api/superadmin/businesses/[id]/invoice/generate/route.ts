import { randomUUID } from 'crypto'
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { rateLimit } from '@/lib/rate-limit'
import { createSignalInvoice } from '@/lib/signal-billing'
import { hasUnresolvedIpayPayment, resetIpayPaymentFields } from '@/lib/billing-ipay'
import { lockLaunchBusiness, refreshLaunchIfDue } from '@/lib/launch-campaign'

export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!(session as any)?.isSuperAdmin)
    return NextResponse.json({ error: 'Neautorizat.' }, { status: 401 })
  const { id } = await params
  const { allowed } = await rateLimit(`signal-invoice:${id}`, 10, 60 * 60 * 1000)
  if (!allowed)
    return NextResponse.json({ error: 'Prea multe încercări. Reîncearcă mai târziu.' }, { status: 429 })

  let issuedReference: string | undefined
  const reconcile = () => NextResponse.json({
    error: `Factura ${issuedReference} a fost emisă în Signal, dar atașarea în BookEasy nu a putut fi confirmată. Verifică factura și plata înainte de o nouă emitere.`,
    reference: issuedReference,
  }, { status: 409 })
  try {
    await refreshLaunchIfDue(id)
    const snapshot = await prisma.$transaction(async tx => {
      await lockLaunchBusiness(tx, id)
      const business = await tx.business.findUnique({ where: { id } })
      const enrollment = await tx.launchEnrollment.findUnique({ where: { businessId: id } })
      const period = enrollment && !enrollment.cancelledAt && enrollment.billingCycle !== null ? await tx.launchBillingPeriod.findUnique({ where: { enrollmentId_cycle: { enrollmentId: enrollment.id, cycle: enrollment.billingCycle } } }) : null
      return { business, period }
    })
    const business = snapshot.business
    const period = snapshot.period
    if (!business) return NextResponse.json({ error: 'Business-ul nu există.' }, { status: 404 })
    if ((business.subscriptionTrialEndsAt && business.subscriptionTrialEndsAt > new Date()) || (business.professionalLimit && !business.onboardingDone)) return NextResponse.json({ error: 'Abonamentul nu poate fi facturat înainte de încheierea perioadei gratuite.' }, { status: 409 })
    if (business.billingInvoiceUrl)
      return NextResponse.json({ error: 'Există deja o factură pentru ciclul curent.' }, { status: 409 })
    if (hasUnresolvedIpayPayment(business))
      return NextResponse.json({ error: 'Plata iPay este în curs. Verifică rezultatul înainte de emitere.' }, { status: 409 })
    if (!business.billingSubtotal || Number(business.billingSubtotal) <= 0 || !business.billingDueAt)
      return NextResponse.json({ error: 'Completează valoarea fără TVA și scadența.' }, { status: 400 })
    if (!business.billingLegalName || !business.billingAddress || !business.billingCounty || !business.billingCity)
      return NextResponse.json({ error: 'Completează datele de facturare ale clientului.' }, { status: 400 })
    if (business.billingClientType === 'PJ' && !business.billingCif)
      return NextResponse.json({ error: 'CIF-ul este obligatoriu pentru persoana juridică.' }, { status: 400 })

    const vatRate = Number(business.billingVatRate)
    if (![0, 5, 9, 11, 19, 21].includes(vatRate))
      return NextResponse.json({ error: 'Cota TVA configurată nu este acceptată.' }, { status: 400 })

    // Until the invoice URL is present the timestamp marks the reservation.
    // A retry after a timeout reuses the same Signal idempotency key.
    const startedAt = new Date()
    if (business.billingInvoiceExternalId && business.billingInvoiceUploadedAt &&
        startedAt.getTime() - business.billingInvoiceUploadedAt.getTime() < 60_000)
      return NextResponse.json({ error: 'Emiterea facturii este în curs. Reîncarcă pagina peste un minut.' }, { status: 409 })
    const externalId = business.billingInvoiceExternalId ??
      (period ? `launch-period-${period.id}` : `subscription-${business.id}-${randomUUID()}`)
    const cycle = {
      id, planName: business.planName, billingInvoiceUrl: null, billingDueAt: business.billingDueAt,
      billingAmount: business.billingAmount, billingSubtotal: business.billingSubtotal,
      billingVatRate: business.billingVatRate, billingCurrency: business.billingCurrency,
    }
    const reserved = await prisma.business.updateMany({
      where: {
        ...cycle, billingInvoiceExternalId: business.billingInvoiceExternalId,
        billingInvoiceUploadedAt: business.billingInvoiceUploadedAt,
        billingIpayOrderId: business.billingIpayOrderId, billingIpayPaymentState: business.billingIpayPaymentState,
      },
      data: { billingInvoiceExternalId: externalId, billingInvoiceUploadedAt: startedAt },
    })
    if (reserved.count !== 1) return NextResponse.json({ error: 'Facturarea s-a actualizat. Reîncarcă pagina înainte de emitere.' }, { status: 409 })
    const result = await createSignalInvoice({
      externalId,
      dueDate: business.billingDueAt.toISOString().slice(0, 10),
      currency: business.billingCurrency || 'RON',
      notes: `Abonament Bookeasy${business.planName ? ` — plan ${business.planName}` : ''}`,
      customer: {
        externalId: business.id,
        type: business.billingClientType,
        name: business.billingLegalName,
        cif: business.billingClientType === 'PJ' ? business.billingCif || '' : '',
        cnp: business.billingClientType === 'PF' ? business.billingCif || '' : '',
        regCom: business.billingRegCom || '',
        address: business.billingAddress,
        county: business.billingCounty,
        city: business.billingCity,
        postalCode: business.billingPostalCode || '',
        email: business.billingEmail || '',
        countryCode: 'RO',
      },
      items: [{
        description: `Abonament Bookeasy${business.planName ? ` — ${business.planName}` : ''}`,
        um: 'buc',
        unitCode: 'H87',
        qty: 1,
        unitPrice: Number(business.billingSubtotal),
        vatRate,
        vatCategoryCode: vatRate > 0 ? 'S' : 'O',
        taxExemptionReason: vatRate > 0 ? '' : 'Emitent neînregistrat în scopuri de TVA.',
      }],
    })

    issuedReference = result.reference
    const recordedAmountMinor = business.billingAmount === null ? null : Math.round(Number(business.billingAmount) * 100)
    const invoiceAmountMinor = Math.round(Number(result.total) * 100)
    if (result.externalId !== externalId || (result.currency && result.currency !== business.billingCurrency) ||
        (recordedAmountMinor !== null && recordedAmountMinor !== invoiceAmountMinor)) return reconcile()

    const invoiceUrl = `signal:${externalId}`
    const invoiceName = `${result.reference.replace(/\s+/g, '_')}.pdf`
    // Re-read payments after HTTP and guard the final write too. No database
    // transaction is held while Signal is issuing the document.
    const saved = await prisma.$transaction(async tx => {
      await lockLaunchBusiness(tx, id)
      const current = await tx.business.findUnique({ where: { id } })
      if (!current || hasUnresolvedIpayPayment(current)) return false
      const paid = current.billingStatus === 'PLATIT' || current.billingPaidAt !== null
      if (paid && recordedAmountMinor !== invoiceAmountMinor) return false
      const updated = await tx.business.updateMany({
        where: {
          ...cycle, billingInvoiceExternalId: externalId, billingInvoiceUploadedAt: startedAt,
          billingStatus: current.billingStatus, billingPaidAt: current.billingPaidAt,
          billingIpayOrderId: current.billingIpayOrderId, billingIpayPaymentState: current.billingIpayPaymentState,
          billingStripeCheckoutSessionId: current.billingStripeCheckoutSessionId,
          billingStripePaymentIntentId: current.billingStripePaymentIntentId,
        },
        data: {
          billingAmount: result.total, billingInvoiceUrl: invoiceUrl, billingInvoiceName: invoiceName,
          billingInvoiceUploadedAt: new Date(), billingDueNotifiedAt: null,
          ...(!period && !paid ? { billingStatus: 'NEPLATIT' as const, billingPaidAt: null } : {}),
          ...(!paid ? { billingStripeCheckoutSessionId: null, billingStripePaymentIntentId: null, ...resetIpayPaymentFields() } : {}),
        },
      })
      if (updated.count !== 1) return false
      if (period) await tx.launchBillingPeriod.update({
        where: { id: period.id, invoiceUrl: null, amountMinor: period.amountMinor },
        data: { invoiceUrl, invoiceName, invoiceExternalId: externalId },
      })
      return true
    })
    if (!saved) return reconcile()
    return NextResponse.json({ success: true, reference: result.reference, total: result.total, duplicate: result.duplicate })
  } catch (error) {
    console.error('Eroare emitere factură Signal:', error)
    if (issuedReference) return reconcile()
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Factura nu a putut fi emisă.' }, { status: 502 })
  }
}
