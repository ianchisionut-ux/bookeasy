import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { venueServiceId } from '@/lib/venue-services'
import { redirect } from 'next/navigation'
import Step3Form from './step3-form'

export default async function OnboardingStep3() {
  const session = await auth()
  const businessId = (session as any)?.businessId
  if (!businessId) redirect('/login')

  const business = await prisma.business.findUnique({
    where: { id: businessId },
    select: {
      category: true,
      showServicePrices: true,
      resources: { select: { id: true, name: true, capacity: true, basePrice: true }, orderBy: { name: 'asc' } },
      services: {
        where: { OR: [{ active: true, type: 'APPOINTMENT' }, { type: 'VENUE_RENTAL' }] },
        select: { id: true, name: true, durationMin: true, price: true, type: true, active: true },
        orderBy: { name: 'asc' },
      },
    },
  })
  if (!business) redirect('/login')

  const inactive = new Set(business.services.filter(service => !service.active).map(service => service.id))
  const saved = business.category === 'EVENT_VENUE'
    ? business.resources.map(room => ({
        id: room.id, name: room.name, capacity: room.capacity?.toString(), price: room.basePrice?.toString(),
        inactive: inactive.has(venueServiceId(room.id)),
      }))
    : business.services.filter(service => service.type === 'APPOINTMENT')
        .map(service => ({ id: service.id, name: service.name, durationMin: service.durationMin?.toString(), price: service.price?.toString() }))
  const canReactivate = ['OWNER', 'SUPER_ADMIN'].includes((session as any).role)
  return <Step3Form category={business.category} saved={saved} initialShowPrices={business.showServicePrices} canReactivate={canReactivate} />
}
