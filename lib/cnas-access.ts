import { auth } from '@/lib/business-auth'
import { prisma } from '@/lib/prisma'

export async function clinicAccess(currentSession?: unknown) {
  const session = (currentSession === undefined ? await auth() : currentSession) as {
    businessId?: string; userId?: string; isSuperAdmin?: boolean
  } | null
  if (!session?.businessId || !session.userId) return null
  const { businessId, userId } = session
  const [clinic, actor] = await Promise.all([
    prisma.business.findFirst({
      where: { id: businessId, category: 'CLINICA', accountActive: true },
      select: { id: true },
    }),
    prisma.user.findFirst({
      where: session.isSuperAdmin
        ? { id: userId, role: 'SUPER_ADMIN' }
        : { id: userId, businessId, role: { in: ['OWNER', 'STAFF'] } },
      select: { role: true },
    }),
  ])
  if (!clinic || !actor) return null
  return { businessId, userId, canConfigure: actor.role !== 'STAFF' }
}
