import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

export async function smsSettingsBusinessId(requested?: string) {
  const session = await auth() as { role?: string } | null
  if (session?.role !== 'SUPER_ADMIN' || !requested) return null
  const business = await prisma.business.findUnique({ where: { id: requested }, select: { id: true } })
  return business?.id ?? null
}
