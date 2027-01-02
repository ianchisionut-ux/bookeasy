import type { Prisma } from '@prisma/client'
import { prisma } from './prisma'
import { publicMarketplaceWhere } from './public-marketplace'

const ATTENTION_LIMIT = 6
const WEEK = 7 * 24 * 60 * 60 * 1000

type AttentionItem = {
  id: string
  name: string
  kind: 'overdue' | 'trial' | 'setup'
  date: Date
}

// Keep directory links and overview counts on the same predicates. Never
// treat a trial awaiting activation or expiration as unpaid.
export function adminBusinessWhere(phase: string, now: Date, onlyUnpaid = false): Prisma.BusinessWhereInput {
  const unpaid: Prisma.BusinessWhereInput = {
    billingStatus: { in: ['NEPLATIT', 'RESTANT'] },
    billingPaidAt: null,
    AND: [
      { OR: [{ billingIpayPaymentState: null }, { billingIpayPaymentState: { not: 'DEPOSITED' } }] },
      { OR: [{ professionalLimit: null }, { onboardingDone: true }] },
      { OR: [{ subscriptionTrialEndsAt: null }, { subscriptionTrialEndsAt: { lte: now } }] },
    ],
  }
  let where: Prisma.BusinessWhereInput = {}
  switch (phase) {
    case 'public': where = publicMarketplaceWhere; break
    case 'onboarding': where = { onboardingDone: false }; break
    case 'expiring':
      where = { accountActive: true, subscriptionTrialEndsAt: { gt: now, lte: new Date(now.getTime() + WEEK) } }
      break
    case 'overdue':
      return { ...unpaid, billingInvoiceUrl: { not: null }, billingDueAt: { lt: now } }
    case 'free':
      where = { launchEnrollment: { is: { cancelledAt: null, activatedAt: { not: null }, OR: [{ freeUntilNotice: true }, { freeEndsAt: { gt: now } }] } } }
      break
    case 'promo':
      where = { launchEnrollment: { is: { cancelledAt: null, freeEndsAt: { lte: now }, promoEndsAt: { gt: now } } } }
      break
    case 'standard':
      where = { launchEnrollment: { is: { cancelledAt: null, promoEndsAt: { lte: now } } } }
      break
  }
  return onlyUnpaid ? { AND: [where, unpaid] } : where
}

// Called only after the page verifies superadmin access.
export async function getAdminOverview(now = new Date()) {
  const until = new Date(now.getTime() + WEEK)
  const setup = adminBusinessWhere('onboarding', now)
  const trial = adminBusinessWhere('expiring', now)
  const pastDue = adminBusinessWhere('overdue', now)
  // One snapshot for counts and lists, on one DB connection. Return only
  // aggregate numbers and up to six candidates from each priority group.
  const [businesses, publicBusinesses, incomplete, upcomingBookings, expiringTrials, overdue,
    unhandledRequests, recent, invoices, trials, unfinished] = await prisma.$transaction([
    prisma.business.count(),
    prisma.business.count({ where: adminBusinessWhere('public', now) }),
    prisma.business.count({ where: setup }),
    prisma.booking.count({ where: { status: { not: 'CANCELLED' }, startAt: { gte: now, lt: until } } }),
    prisma.business.count({ where: trial }),
    prisma.business.count({ where: pastDue }),
    prisma.accessRequest.count({ where: { status: 'NEW' } }),
    prisma.business.findMany({
      select: { id: true, name: true, city: true, createdAt: true, onboardingDone: true, publicListed: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 5,
    }),
    prisma.business.findMany({
      where: pastDue, select: { id: true, name: true, billingDueAt: true },
      orderBy: [{ billingDueAt: 'asc' }, { id: 'asc' }], take: ATTENTION_LIMIT,
    }),
    prisma.business.findMany({
      where: trial, select: { id: true, name: true, subscriptionTrialEndsAt: true },
      orderBy: [{ subscriptionTrialEndsAt: 'asc' }, { id: 'asc' }], take: ATTENTION_LIMIT,
    }),
    prisma.business.findMany({
      where: setup, select: { id: true, name: true, createdAt: true },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }], take: ATTENTION_LIMIT,
    }),
  ], { isolationLevel: 'RepeatableRead' })

  const attention: AttentionItem[] = []
  function add({ id, name }: { id: string; name: string }, kind: AttentionItem['kind'], date: Date | null) {
    if (date && attention.length < ATTENTION_LIMIT && !attention.some(row => row.id === id)) {
      attention.push({ id, name, kind, date })
    }
  }
  for (const row of invoices) add(row, 'overdue', row.billingDueAt)
  for (const row of trials) add(row, 'trial', row.subscriptionTrialEndsAt)
  for (const row of unfinished) add(row, 'setup', row.createdAt)

  return { businesses, publicBusinesses, incomplete, upcomingBookings, expiringTrials, overdue, unhandledRequests, recent, attention }
}
