import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'

// Use the stored category, not canonicalCategory or isPatientCategory.
// Only service IDs may be passed to the public booking flow.
export async function getCnasOptions(businessId: string, category: string) {
  if (category !== 'CLINICA') return null
  const config = await prisma.cnasConfig.findFirst({
    where: { businessId, enabled: true, business: { category: 'CLINICA', accountActive: true } },
    select: { serviceIds: true, referralServiceIds: true },
  })
  return config?.serviceIds.length ? config : null
}

// Recheck on the booking transaction, even if the form showed the choice earlier.
export async function canRequestCnas(tx: Prisma.TransactionClient, businessId: string, serviceId: string) {
  const match = await tx.service.findFirst({
    where: {
      id: serviceId, businessId, active: true, type: 'APPOINTMENT',
      business: {
        category: 'CLINICA', accountActive: true,
        cnasConfig: { is: { enabled: true, serviceIds: { has: serviceId } } },
      },
    },
    select: { id: true },
  })
  return !!match
}
