import { notFound } from 'next/navigation'
import { auth } from '@/lib/business-auth'
import { prisma } from '@/lib/prisma'
import { canManageRooms, type RoomSession } from '@/lib/room-catalog'
import { isAccommodationCategory } from '@/lib/business-categories'
import StayBoard from './stay-board'

export const metadata = { title: 'Recepție și cazare | BookEasy' }
export default async function StayPage() {
  const session = await auth() as RoomSession | null
  if (!session?.businessId || !canManageRooms(session)) notFound()
  const business = await prisma.business.findUnique({ where: { id: session.businessId }, select: { category: true } })
  if (!isAccommodationCategory(business?.category)) notFound()
  return <StayBoard />
}
