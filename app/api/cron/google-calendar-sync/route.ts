import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'
import { prisma } from '@/lib/prisma'
import { syncBookingToGoogle } from '@/lib/google-calendar'

export async function GET(req: NextRequest) {
  if (!isAuthorizedCronRequest(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const now = new Date()
  const retryBefore = new Date(now.getTime() - 15 * 60_000)
  const recent = new Date(now.getTime() - 7 * 86400_000)
  const bookings = await prisma.booking.findMany({
    where: {
      AND: [
        { OR: [{ googleCalendarSyncAttemptedAt: null }, { googleCalendarSyncAttemptedAt: { lte: retryBefore } }] },
        { OR: [
          { googleCalendarSyncError: { not: null }, endAt: { gte: recent } },
          { googleCalendarSyncedAt: null, status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW'] }, endAt: { gte: recent } },
          { googleCalendarSyncedAt: null, status: 'CANCELLED', endAt: { gte: recent } },
          { status: 'CANCELLED', googleCalendarEventId: { not: null } },
        ] },
        { OR: [
          { business: { is: { teamSize: { lte: 1 }, googleCalendarConnections: { some: { syncEnabled: true } } } } },
          { practitioner: { is: { googleCalendar: { is: { syncEnabled: true } } } } },
        ] },
      ],
    },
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
  return NextResponse.json({ considered: bookings.length, claimed })
}
