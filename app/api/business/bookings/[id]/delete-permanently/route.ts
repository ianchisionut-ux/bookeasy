import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/business-auth'
import { syncBookingToGoogle } from '@/lib/google-calendar'

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const { id } = await params
  const businessId = (session as any).businessId

  const booking = await prisma.booking.findUnique({ where: { id } })
  if (!booking || booking.businessId !== businessId) return NextResponse.json({ error: 'not found' }, { status: 404 })

  const snapshot = {
    id, businessId, startAt: booking.startAt, endAt: booking.endAt, status: booking.status,
    googleCalendarEventId: booking.googleCalendarEventId,
    googleCalendarSyncAttemptedAt: booking.googleCalendarSyncAttemptedAt,
    googleCalendarSyncedAt: booking.googleCalendarSyncedAt,
    googleCalendarSyncError: booking.googleCalendarSyncError,
  }
  const changed = () => NextResponse.json({ error: 'Programarea s-a modificat între timp. Reîncarcă lista.' }, { status: 409 })
  const neverSynced = !booking.googleCalendarEventId && !booking.googleCalendarSyncAttemptedAt &&
    !booking.googleCalendarSyncedAt && !booking.googleCalendarSyncError
  const alreadyRemoved = booking.status === 'CANCELLED' && booking.googleCalendarSyncedAt &&
    !booking.googleCalendarEventId && !booking.googleCalendarSyncError

  // Fără sincronizare nu e nevoie de o anulare intermediară. O programare
  // deja eliminată din Google de cron se poate șterge și după deconectare.
  if (alreadyRemoved || (neverSynced && !await prisma.googleCalendarConnection.findFirst({
    where: { businessId, syncEnabled: true }, select: { id: true },
  }))) {
    const deleted = await prisma.booking.deleteMany({ where: snapshot })
    return deleted.count === 1 ? NextResponse.json({ success: true }) : changed()
  }

  // Păstrăm rândul anulat ca să poată fi reluată sincronizarea dacă Google
  // nu răspunde sau procesul se oprește înainte de ștergerea definitivă.
  const cancelled = await prisma.booking.updateMany({
    where: snapshot,
    data: { status: 'CANCELLED', googleCalendarSyncedAt: null },
  })
  if (cancelled.count !== 1) return changed()

  const deferred = (error: string) => NextResponse.json({ cancelled: true, error }, { status: 503 })
  try {
    const result = await syncBookingToGoogle(id)
    if (result === 'synced') return changed()
    if (result === 'disconnected' && !neverSynced) {
      return deferred('Programarea a fost anulată în BookEasy și păstrată în istoric. Reactivează conexiunea Google Calendar și repetă ștergerea definitivă.')
    }
    if (result !== 'removed' && result !== 'disconnected') {
      return deferred('Programarea a fost anulată în BookEasy și păstrată în istoric. Evenimentul poate fi încă vizibil în Google Calendar. Repetă ștergerea după sincronizare.')
    }
    const deleted = await prisma.booking.deleteMany({
      where: {
        ...snapshot, status: 'CANCELLED', googleCalendarEventId: null, googleCalendarSyncError: null,
        googleCalendarSyncAttemptedAt: result === 'removed' ? undefined : null,
        googleCalendarSyncedAt: result === 'removed' ? { not: null } : null,
      },
    })
    return deleted.count === 1 ? NextResponse.json({ success: true }) : changed()
  } catch (error) {
    console.error('[google-calendar] permanent booking deletion:', error)
    return deferred('Programarea a fost anulată în BookEasy. Nu am putut confirma ștergerea definitivă. Reîncarcă lista și verifică Google Calendar înainte de a reîncerca.')
  }
}
