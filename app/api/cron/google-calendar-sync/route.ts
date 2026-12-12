import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'
import { prisma } from '@/lib/prisma'
import { syncBookingToGoogle } from '@/lib/google-calendar'

export async function GET(req: NextRequest) {
  if (!isAuthorizedCronRequest(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const now = new Date()
  const retryBefore = new Date(now.getTime() - 15 * 60_000)
  const recent = new Date(now.getTime() - 7 * 86400_000)
  const pendingWhere: Prisma.BookingWhereInput = {
    AND: [
      { OR: [
        { googleCalendarSyncError: { not: null }, endAt: { gte: recent } },
        { googleCalendarSyncedAt: null, status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW', 'CANCELLED'] }, endAt: { gte: recent } },
        { status: 'CANCELLED', googleCalendarEventId: { not: null } },
      ] },
      { OR: [
        { business: { is: { teamSize: { lte: 1 }, googleCalendarConnections: { some: { syncEnabled: true } } } } },
        { practitioner: { is: { googleCalendar: { is: { syncEnabled: true } } } } },
      ] },
    ],
  }
  const bookings = await prisma.booking.findMany({
    where: { ...pendingWhere, OR: [{ googleCalendarSyncAttemptedAt: null }, { googleCalendarSyncAttemptedAt: { lte: retryBefore } }] },
    select: { id: true, googleCalendarSyncAttemptedAt: true },
    orderBy: [{ googleCalendarSyncAttemptedAt: { sort: 'asc', nulls: 'first' } }, { startAt: 'asc' }],
    take: 30,
  })

  let claimed = 0
  for (let index = 0; index < bookings.length; index += 3) {
    await Promise.all(bookings.slice(index, index + 3).map(async (booking) => {
      const claim = await prisma.booking.updateMany({
        where: { id: booking.id, googleCalendarSyncAttemptedAt: booking.googleCalendarSyncAttemptedAt },
        data: { googleCalendarSyncAttemptedAt: new Date() },
      })
      if (claim.count !== 1) return
      claimed++
      await syncBookingToGoogle(booking.id)
    }))
  }
  // A booking in the retry cooldown still needs a future cron invocation.
  const pending = Boolean(await prisma.booking.findFirst({ where: pendingWhere, select: { id: true } }))
  return NextResponse.json({ considered: bookings.length, claimed, pending })
}
