import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { z } from 'zod'
import { BUSINESS_CATEGORIES } from '@/lib/business-categories'
import { hasUnresolvedIpayPayment, resetIpayPaymentFields } from '@/lib/billing-ipay'

const patchSchema = z.object({
  name: z.string().min(2).optional(),
  category: z.enum(BUSINESS_CATEGORIES).optional(),
  planName: z.string().nullable().optional(),
  billingStatus: z.enum(['GRATUIT', 'NEPLATIT', 'PLATIT', 'RESTANT']).optional(),
  billingNote: z.string().nullable().optional(),
  billingAmount: z.number().nonnegative().nullable().optional(),
  billingSubtotal: z.number().positive().nullable().optional(),
  billingVatRate: z.number().refine((value) => [0, 5, 9, 11, 19, 21].includes(value)).optional(),
  billingDueAt: z.string().datetime().nullable().optional(),
  billingLegalName: z.string().max(200).nullable().optional(),
  billingClientType: z.enum(['PF', 'PJ']).optional(),
  billingCif: z.string().max(40).nullable().optional(),
  billingRegCom: z.string().max(100).nullable().optional(),
  billingAddress: z.string().max(500).nullable().optional(),
  billingCounty: z.string().max(100).nullable().optional(),
  billingCity: z.string().max(100).nullable().optional(),
  billingPostalCode: z.string().max(20).nullable().optional(),
  billingEmail: z.string().email().nullable().optional(),
  contractRepresentativeName: z.string().max(120).nullable().optional(),
  contractRepresentativeRole: z.string().max(120).nullable().optional(),
  publicListed: z.boolean().optional(),
  accountActive: z.boolean().optional(),
  teamSize: z.number().min(1).max(200).optional(),
  dentalClinic: z.boolean().optional(),
})

async function requireSuperAdmin() {
  const session = await auth()
  if (!session || !(session as any).isSuperAdmin) return null
  return session
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireSuperAdmin()
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await req.json()
  const parsed = patchSchema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const current = await prisma.business.findUnique({ where: { id }, select: { category: true, planName: true, professionalLimit: true, subscriptionTrialEndsAt: true, onboardingDone: true, billingSuspendedAt: true, billingDueAt: true, billingInvoiceUrl: true, billingAmount: true, billingSubtotal: true, billingVatRate: true, billingStatus: true, billingIpayOrderId: true, billingIpayPaymentState: true } })
  if (!current) return NextResponse.json({ error: 'Business-ul nu există.' }, { status: 404 })
  // Only the dedicated transition can validate team capacity and trial terms.
  if (parsed.data.planName !== undefined && parsed.data.planName !== current.planName) {
    return NextResponse.json({ error: 'Schimbă tipul contului din cardul „Tipul contului”.' }, { status: 409 })
  }
  const trialProtected = (current.professionalLimit != null && !current.onboardingDone)
    || (current.subscriptionTrialEndsAt && current.subscriptionTrialEndsAt > new Date())
  if (trialProtected) {
    // Saving billing contact details also submits the entire form. Its date-only
    // field serializes at noon UTC, so preserve the exact trial expiry instant.
    const form = parsed.data
    if (
      (form.billingStatus !== undefined && form.billingStatus !== current.billingStatus) ||
      (form.billingAmount !== undefined && form.billingAmount !== (current.billingAmount === null ? null : Number(current.billingAmount))) ||
      (form.billingSubtotal !== undefined && form.billingSubtotal !== (current.billingSubtotal === null ? null : Number(current.billingSubtotal))) ||
      (form.billingVatRate !== undefined && form.billingVatRate !== Number(current.billingVatRate)) ||
      (form.billingDueAt !== undefined && form.billingDueAt?.slice(0, 10) !== current.billingDueAt?.toISOString().slice(0, 10))
    ) return NextResponse.json({ error: 'Poți modifica suma, scadența și starea plății după cele 30 de zile gratuite.' }, { status: 409 })
    delete form.billingStatus
    delete form.billingAmount
    delete form.billingSubtotal
    delete form.billingVatRate
    delete form.billingDueAt
  }
  if (hasUnresolvedIpayPayment(current) && ['planName', 'billingStatus', 'billingAmount', 'billingSubtotal', 'billingVatRate', 'billingDueAt'].some(key => key in parsed.data)) {
    return NextResponse.json({ error: 'Plata iPay este în curs. Verifică rezultatul înainte de a modifica facturarea.' }, { status: 409 })
  }
  const campaign = await prisma.launchEnrollment.findUnique({ where: { businessId: id }, select: { cancelledAt: true } })
  if (campaign && !campaign.cancelledAt && ['planName', 'billingStatus', 'billingAmount', 'billingSubtotal', 'billingVatRate', 'billingDueAt'].some(key => key in parsed.data)) return NextResponse.json({ error: 'Tariful este gestionat de campanie. Înregistrează plata în cardul campaniei sau treci afacerea la facturare manuală.' }, { status: 409 })
  if (parsed.data.billingStatus === 'GRATUIT' || (current.billingStatus === 'GRATUIT' && parsed.data.billingStatus !== undefined)) return NextResponse.json({ error: 'Schimbă tipul contului din cardul „Tipul contului”.' }, { status: 409 })

  const targetCategory = parsed.data.category ?? current.category
  if (targetCategory === 'FITNESS' && parsed.data.teamSize !== undefined && parsed.data.teamSize !== 1) return NextResponse.json({ error: 'Fiecare afacere Fitness are un singur instructor.' }, { status: 400 })
  if (parsed.data.dentalClinic === true && targetCategory !== 'CLINICA') {
    return NextResponse.json({ error: 'Odontograma poate fi activată numai pentru o clinică.' }, { status: 400 })
  }

  const { billingDueAt, ...input } = parsed.data
  delete input.planName
  const data: any = {
    ...input,
    ...(billingDueAt !== undefined ? { billingDueAt: billingDueAt ? new Date(billingDueAt) : null } : {}),
  }
  if (parsed.data.billingSubtotal !== undefined || parsed.data.billingVatRate !== undefined) {
    const subtotal = parsed.data.billingSubtotal === undefined ? (current.billingSubtotal === null ? null : Number(current.billingSubtotal)) : parsed.data.billingSubtotal
    const vatRate = parsed.data.billingVatRate ?? Number(current.billingVatRate)
    data.billingAmount = subtotal === null ? null : Number((subtotal * (1 + vatRate / 100)).toFixed(2))
  }
  const monetaryChanged =
    (data.billingAmount !== undefined && (current.billingAmount === null ? null : Number(current.billingAmount)) !== data.billingAmount) ||
    (parsed.data.billingSubtotal !== undefined && (current.billingSubtotal === null ? null : Number(current.billingSubtotal)) !== parsed.data.billingSubtotal) ||
    (parsed.data.billingVatRate !== undefined && Number(current.billingVatRate) !== parsed.data.billingVatRate)
  if (current.billingInvoiceUrl && monetaryChanged) {
    return NextResponse.json({ error: current.billingInvoiceUrl.startsWith('signal:')
      ? 'Factura a fost deja emisă în Signal. Corecteaz-o prin storno înainte de schimbarea sumei.'
      : 'Elimină factura încărcată și încarcă documentul corect înainte de schimbarea sumei.' }, { status: 409 })
  }
  if (targetCategory === 'FITNESS') data.teamSize = 1
  if (parsed.data.category && parsed.data.category !== 'CLINICA') data.dentalClinic = false
  const billingChanged =
    monetaryChanged ||
    (parsed.data.billingDueAt !== undefined && current.billingDueAt?.toISOString() !== parsed.data.billingDueAt) ||
    (parsed.data.billingStatus === 'NEPLATIT' && current.billingStatus !== 'NEPLATIT')
  if (billingChanged) {
    data.billingStripeCheckoutSessionId = null
    data.billingStripePaymentIntentId = null
    data.billingPaidAt = null
    Object.assign(data, resetIpayPaymentFields())
  }
  if (monetaryChanged) data.billingStatus = 'NEPLATIT'
  if (data.billingStatus === 'PLATIT') {
    data.billingDueNotifiedAt = null
    data.billingPaidAt = new Date()
    Object.assign(data, resetIpayPaymentFields())
    if (current.billingSuspendedAt) {
      data.accountActive = true
      data.billingSuspendedAt = null
    }
  } else if (parsed.data.billingDueAt !== undefined || data.billingStatus === 'NEPLATIT') {
    data.billingDueNotifiedAt = null
  }
  if (parsed.data.accountActive === true) data.billingSuspendedAt = null
  if (
    parsed.data.billingDueAt && current.billingInvoiceUrl?.startsWith('signal:') &&
    current.billingDueAt?.toISOString() !== parsed.data.billingDueAt
  ) {
    data.billingInvoiceUrl = null
    data.billingInvoiceName = null
    data.billingInvoiceUploadedAt = null
    data.billingInvoiceExternalId = null
  }

  const updated = await prisma.business.updateMany({
    where: {
      id, billingIpayOrderId: current.billingIpayOrderId, billingIpayPaymentState: current.billingIpayPaymentState,
      // Avoid applying stale billing data if a trial began during this request.
      professionalLimit: current.professionalLimit, subscriptionTrialEndsAt: current.subscriptionTrialEndsAt,
    },
    data,
  })
  if (updated.count !== 1) return NextResponse.json({ error: 'Starea plății s-a modificat. Reîncarcă pagina.' }, { status: 409 })

  return NextResponse.json({ success: true })
}

// Ștergere definitivă — curăță manual toate relațiile, pentru că nu avem
// onDelete: Cascade setat în schema (evităm ștergeri accidentale în lanț la alte operații)
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await requireSuperAdmin()
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const { id: businessId } = await params

  try {
    const blocked = await prisma.$transaction(
      async (tx) => {
        // Same lock as signing and DPA review. The Superadmin shortcut has no
        // archival step, so financial and signed records require owner closure.
        await tx.$queryRaw`SELECT id FROM "Business" WHERE id=${businessId} FOR UPDATE`
        const business = await tx.business.findUnique({ where: {id: businessId} })
        if (!business) return NextResponse.json({error:'Afacerea nu există.'},{status:404})
        if (hasUnresolvedIpayPayment(business)) return NextResponse.json({error:'Plata iPay este în curs. Verifică rezultatul înainte de a șterge afacerea.'},{status:409})
        const [history] = await tx.$queryRaw<{protected:boolean}[]>`
          SELECT EXISTS (SELECT 1 FROM "ContractSignature" WHERE "businessId"=${businessId})
            OR EXISTS (SELECT 1 FROM "DpaReview" WHERE "businessId"=${businessId} AND "decision"='APPROVED')
            OR EXISTS (SELECT 1 FROM "Subscription" WHERE "businessId"=${businessId})
            OR EXISTS (SELECT 1 FROM "LaunchBillingPeriod" p JOIN "LaunchEnrollment" e ON e.id=p."enrollmentId"
              WHERE e."businessId"=${businessId} AND (p."paidAt" IS NOT NULL OR p."invoiceUrl" IS NOT NULL OR p."invoiceExternalId" IS NOT NULL))
            OR EXISTS (SELECT 1 FROM "BillingModeChange" WHERE "businessId"=${businessId} AND
              ("previousBillingStatus"='PLATIT' OR "previousInvoiceUrl" IS NOT NULL OR "previousInvoiceExternalId" IS NOT NULL)) AS "protected"`
        if (history?.protected !== false || business.billingInvoiceUrl || business.billingInvoiceExternalId || business.billingPaidAt ||
            business.billingStatus === 'PLATIT' || business.billingIpayPaymentState === 'DEPOSITED') {
          return NextResponse.json({error:'Există documente, un abonament sau un istoric de facturare. Titularul trebuie să închidă contul din Setări pentru arhivarea dovezilor.'},{status:409})
        }
        const users = await tx.user.findMany({where:{businessId},select:{id:true}})
        const userIds = users.map(u=>u.id)
        // token-urile de parolă trebuie șterse ÎNAINTE de useri, altfel constrângerea
        // de cheie străină blochează întreaga ștergere
        await tx.passwordResetToken.deleteMany({ where: { userId: { in: userIds } } })
        await tx.missedMessageAlert.deleteMany({ where: { businessId } })
        await tx.chatMessage.deleteMany({ where: { businessId } })
        await tx.messageTemplate.deleteMany({ where: { businessId } })
        await tx.supportTicket.deleteMany({ where: { businessId } })
        await tx.review.deleteMany({ where: { businessId } })
        await tx.blockedSlot.deleteMany({ where: { businessId } })
        await tx.businessPhoto.deleteMany({ where: { businessId } })
        await tx.conversation.deleteMany({ where: { businessId } })
        await tx.booking.deleteMany({ where: { businessId } })
        await tx.bookingSeries.deleteMany({ where: { businessId } })
        // Lista de așteptare referă simultan business-ul, clientul și serviciul.
        // Trebuie eliminată înaintea medicilor, clienților și serviciilor.
        await tx.waitlistEntry.deleteMany({ where: { businessId } })
        await tx.googleCalendarConnection.deleteMany({ where: { businessId } })
        await tx.servicePractitioner.deleteMany({ where: { practitioner: { businessId } } })
        await tx.practitionerWorkingHours.deleteMany({ where: { practitioner: { businessId } } })
        await tx.practitioner.deleteMany({ where: { businessId } })
        await tx.patientDocument.deleteMany({ where: { businessId } })
        await tx.medicalLetter.deleteMany({ where: { businessId } })
        await tx.patientMedicalRecord.deleteMany({ where: { customer: { businessId } } })
        await tx.customer.deleteMany({ where: { businessId } })
        await tx.service.deleteMany({ where: { businessId } })
        await tx.resource.deleteMany({ where: { businessId } })
        await tx.staff.deleteMany({ where: { businessId } })
        await tx.workingHours.deleteMany({ where: { businessId } })
        await tx.channel.deleteMany({ where: { businessId } })
        await tx.subscription.deleteMany({ where: { businessId } })
        await tx.user.updateMany({where:{businessId,role:'SUPER_ADMIN'},data:{businessId:null}})
        await tx.user.deleteMany({ where: { businessId,role:{not:'SUPER_ADMIN'} } })
        await tx.business.delete({ where: { id: businessId } })
      },
      { timeout: 20000 } // implicit Prisma e 5s — insuficient pentru businessuri cu multe rezervări/recenzii
    )
    if (blocked) return blocked
  } catch {
    return NextResponse.json({error:'Ștergerea a eșuat. Verifică starea afacerii înainte de a reîncerca.'},{status:500})
  }

  return NextResponse.json({ success: true })
}
