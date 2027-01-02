import { redirect } from 'next/navigation'
import { auth } from '@/lib/business-auth'
import { prisma } from '@/lib/prisma'
import { canManageRooms, type RoomSession } from '@/lib/room-catalog'
import { isAccommodationCategory } from '@/lib/business-categories'
import RoomCatalog from './room-catalog'

export default async function ServiciiPage() {
  const session = await auth() as RoomSession | null
  if (!session?.businessId) redirect('/login')
  if (!canManageRooms(session) || !session.userId) redirect('/dashboard/setari#servicii')
  const business = await prisma.business.findUnique({
    where: { id: session.businessId },
    select: {
      category: true, showServicePrices: true,
      resources: { orderBy: { name: 'asc' }, select: { id: true, name: true, capacity: true, basePrice: true } },
    },
  })
  if (!business || !isAccommodationCategory(business.category)) redirect('/dashboard/setari#servicii')
  const actor = await prisma.user.findUnique({ where: { id: session.userId }, select: { role: true, businessId: true } })
  if (!actor || actor.role !== session.role || (actor.role === 'OWNER' && actor.businessId !== session.businessId)) redirect('/login')
  return <RoomCatalog key={session.businessId} businessId={session.businessId} showPrices={business.showServicePrices} rooms={business.resources.map(r => ({
    ...r, basePrice: r.basePrice === null ? null : Number(r.basePrice),
  }))} />
}
