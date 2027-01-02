import type { Prisma } from '@prisma/client'
import { lockLaunchBusiness } from './launch-campaign'

// Applied at signup or on an explicit change of plan. Existing contracts keep
// their stored limit (null for legacy, campaign and individually agreed plans).
export function professionalLimitFor(mode: string, category: string) {
  if (category === 'CLINICA' || category === 'MEDICAL') return null
  const plan = mode.trim().toUpperCase()
  return plan === 'STANDARD' ? 3 : plan === 'PRO' ? 10 : null
}

// Individual businesses need one internal profile for Calendar. Recheck under
// the same lock as explicit additions so two concurrent connects cannot add two.
export async function soloCalendarProfile(tx: Prisma.TransactionClient, businessId: string, manual = false) {
  await lockLaunchBusiness(tx, businessId)
  const solo = await tx.business.findFirst({
    where: { id: businessId, accountActive: true, teamSize: { lte: 1 } }, select: { name: true },
  })
  if (!solo) return null
  const existing = await tx.practitioner.findFirst({
    where: { businessId, ...(manual ? { active: true } : {}) },
    orderBy: [{ active: 'desc' }, { createdAt: 'asc' }],
  })
  // Manual setup already checked a specific credential context before entering
  // this transaction. Never bind its tokens to a profile created meanwhile.
  if (existing) return manual ? null : existing
  return tx.practitioner.create({ data: { businessId, name: solo.name } })
}

export async function professionalSlotError(tx: Prisma.TransactionClient, businessId: string, editingId?: string) {
  // Serialize against plan transitions as well as concurrent adds/reactivations.
  await lockLaunchBusiness(tx, businessId)
  const business = await tx.business.findUnique({
    where: { id: businessId }, select: { category: true, professionalLimit: true },
  })
  if (!business) return { status: 404, error: 'Afacerea nu există.' }
  if (business.category === 'FITNESS' && !editingId) {
    return { status: 403, error: 'Fiecare afacere Fitness are un singur instructor.' }
  }
  const limit = business.category === 'FITNESS' ? 1 : business.professionalLimit
  if (limit == null || business.category === 'CLINICA' || business.category === 'MEDICAL') return null
  const others = await tx.practitioner.count({
    where: { businessId, active: true, ...(editingId ? { id: { not: editingId } } : {}) },
  })
  if (others < limit) return null
  return {
    status: 409, code: 'PROFESSIONAL_LIMIT', limit,
    error: limit === 1 ? 'Fiecare afacere Fitness are un singur instructor.'
      : `Planul permite cel mult ${limit} profesioniști activi. Dezactivează un profil sau schimbă planul.`,
  }
}
