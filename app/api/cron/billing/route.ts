import { createHash, randomUUID } from 'node:crypto'
import type { Business, Prisma } from '@prisma/client'
import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'
import { prisma } from '@/lib/prisma'
import { sendBillingDueEmail } from '@/lib/email'

const DAY = 24 * 60 * 60 * 1000
const LEASE_MS = 5 * 60_000
const ownerInclude = { users: { where: { role: 'OWNER' as const }, select: { email: true } } }

// Match the same invoice and current unpaid state, not just the business ID.
// A payment or invoice replacement may commit while a notification is in flight.
function unpaidInvoice(business: Business): Prisma.BusinessWhereInput {
  return {
    id: business.id,
    onboardingDone: business.onboardingDone,
    professionalLimit: business.professionalLimit,
    subscriptionTrialEndsAt: business.subscriptionTrialEndsAt,
    billingDueAt: business.billingDueAt,
    billingInvoiceUrl: business.billingInvoiceUrl,
    billingInvoiceExternalId: business.billingInvoiceExternalId,
    billingInvoiceUploadedAt: business.billingInvoiceUploadedAt,
    billingAmount: business.billingAmount,
    billingCurrency: business.billingCurrency,
    billingPaidAt: business.billingPaidAt,
    billingStatus: { in: ['NEPLATIT', 'RESTANT'] },
    OR: [{ billingIpayPaymentState: null, billingIpayOrderId: null }, { billingIpayPaymentState: 'DECLINED' }],
  }
}

function noticeKey(business: Business) {
  // Namespace internal deliveries separately from Meta webhook message IDs.
  // Stable across both hosting platforms and retries; contains no raw PII.
  const identity = JSON.stringify([
    business.id, business.billingDueAt?.toISOString(),
    business.billingInvoiceExternalId, business.billingInvoiceUrl,
    business.billingInvoiceUploadedAt?.toISOString(),
    business.billingAmount?.toString(), business.billingCurrency,
  ])
  return 'billing-due:v1:' + createHash('sha256').update(identity).digest('hex')
}

function isUniqueConflict(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002'
}

// Reuse the existing durable message receipt/lease table. No schema migration,
// and no DB transaction or business-row lock is held during the email request.
async function claimNotice(id: string) {
  const now = new Date()
  const claimToken = randomUUID()
  const leaseUntil = new Date(now.getTime() + LEASE_MS)
  try {
    await prisma.processedWebhookMessage.create({
      data: { id, status: 'PROCESSING', claimToken, leaseUntil },
    })
    return { state: 'claimed' as const, claimToken }
  } catch (error) {
    if (!isUniqueConflict(error)) throw error
  }
  const reclaimed = await prisma.processedWebhookMessage.updateMany({
    where: { id, status: 'PROCESSING', leaseUntil: { lte: now } },
    data: { claimToken, leaseUntil },
  })
  if (reclaimed.count === 1) return { state: 'claimed' as const, claimToken }
  const saved = await prisma.processedWebhookMessage.findUnique({ where: { id }, select: { status: true } })
  return { state: saved?.status === 'DONE' ? 'done' as const : 'busy' as const }
}

async function releaseNotice(id: string, claimToken: string) {
  await prisma.processedWebhookMessage.deleteMany({ where: { id, claimToken, status: 'PROCESSING' } })
}

async function notifyDue(business: Business, now: Date) {
  const id = noticeKey(business)
  const claim = await claimNotice(id)
  if (claim.state === 'busy') return false
  let sent = false
  if (claim.state === 'claimed') {
    // Recheck the invoice after winning the claim, before contacting the provider.
    const current = await prisma.business.findFirst({
      where: { ...unpaidInvoice(business), billingDueNotifiedAt: null },
      include: ownerInclude,
    })
    const owner = current?.users[0]
    if (!current || !owner) {
      await releaseNotice(id, claim.claimToken)
      return false
    }
    try {
      await sendBillingDueEmail({
        to: owner.email, businessName: current.name,
        amount: current.billingAmount === null ? null : Number(current.billingAmount),
        dueAt: current.billingDueAt!, idempotencyKey: id,
      })
      sent = true
    } catch (error) {
      // A failure remains retryable; Resend's idempotency key also protects
      // retries inside its deduplication window after an ambiguous response.
      await releaseNotice(id, claim.claimToken)
      console.error('Eroare notificare scadență:', error)
      return false
    }
    // Complete the delivery receipt BEFORE stamping the business. If stamping
    // fails, the next runner repairs the marker without sending another email.
    await prisma.processedWebhookMessage.updateMany({
      where: { id, claimToken: claim.claimToken, status: 'PROCESSING' },
      data: { status: 'DONE', processedAt: new Date(), claimToken: null, leaseUntil: null },
    })
  }
  await prisma.business.updateMany({
    where: { ...unpaidInvoice(business), billingDueNotifiedAt: null },
    data: { billingDueNotifiedAt: now },
  })
  return sent
}

export async function GET(req: NextRequest) {
  if (!isAuthorizedCronRequest(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const now = new Date()
  const due = await prisma.business.findMany({
    where: { billingStatus: { in: ['NEPLATIT', 'RESTANT'] }, billingDueAt: { not: null, lte: now },
      // A stale due date cannot override the trial. New trial accounts also
      // need an invoice to be able to pay once their free period expires.
      AND: [
        { OR: [{ professionalLimit: null }, { onboardingDone: true }] },
        { OR: [{ subscriptionTrialEndsAt: null }, { subscriptionTrialEndsAt: { lte: now }, billingInvoiceUrl: { not: null } }] },
      ],
      OR: [{ billingIpayPaymentState: null, billingIpayOrderId: null }, { billingIpayPaymentState: 'DECLINED' }] },
  })
  let notified = 0, suspended = 0
  for (const business of due) {
    if (!business.billingDueNotifiedAt && await notifyDue(business, now)) notified++
    const where = unpaidInvoice(business)
    if (business.accountActive && now.getTime() >= business.billingDueAt!.getTime() + 15 * DAY) {
      const changed = await prisma.business.updateMany({
        where: { ...where, accountActive: true, billingSuspendedAt: business.billingSuspendedAt },
        data: { accountActive: false, billingSuspendedAt: now, billingStatus: 'RESTANT' },
      })
      suspended += changed.count
      if (changed.count === 1) continue
    }
    // A concurrent payment or new invoice makes this a no-op as well.
    if (business.billingStatus === 'NEPLATIT') await prisma.business.updateMany({
      where: { ...where, billingStatus: 'NEPLATIT' },
      data: { billingStatus: 'RESTANT' },
    })
  }
  return NextResponse.json({ checked: due.length, notified, suspended })
}
