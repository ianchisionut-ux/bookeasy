import { prisma } from '@/lib/prisma'
import { decrypt, encrypt } from '@/lib/crypto'
import { createHash } from 'node:crypto'

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const API = 'https://www.googleapis.com/calendar/v3'
// A pending attempt is recoverable by the existing error/retry scan, even if a
// worker stops between Google's response and the local write. Five sequential
// requests can each take 15s. Don't hold a database transaction during HTTP.
const SYNC_IN_PROGRESS = 'Sincronizare Google Calendar în curs până la '
const SYNC_LEASE_MS = 120_000

async function accessToken(connection: { id: string; accessToken: string; refreshToken: string | null; expiresAt: Date | null }) {
  if (!connection.expiresAt || connection.expiresAt.getTime() > Date.now() + 60_000) return decrypt(connection.accessToken)
  if (!connection.refreshToken) throw new Error('Contul Google trebuie reconectat.')
  const response = await fetch(TOKEN_URL, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    signal: AbortSignal.timeout(15000),
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? '', client_secret: process.env.GOOGLE_CLIENT_SECRET ?? '',
      refresh_token: decrypt(connection.refreshToken), grant_type: 'refresh_token',
    }),
  })
  const data = await response.json()
  if (!response.ok || !data.access_token) throw new Error(data.error_description ?? 'Reautorizarea Google a eșuat.')
  await prisma.googleCalendarConnection.update({ where: { id: connection.id }, data: {
    accessToken: encrypt(data.access_token), expiresAt: new Date(Date.now() + Number(data.expires_in ?? 3600) * 1000),
  } })
  return data.access_token as string
}

async function googleFetch(token: string, url: string, init: RequestInit = {}, acceptedStatuses: number[] = []) {
  const response = await fetch(url, { ...init, signal: init.signal ?? AbortSignal.timeout(15000), headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...init.headers } })
  if (!response.ok && response.status !== 404 && response.status !== 410 && !acceptedStatuses.includes(response.status)) {
    const data = await response.json().catch(() => ({}))
    throw new Error(data.error?.message ?? `Google Calendar a răspuns cu ${response.status}.`)
  }
  return response
}

function bookEasyEventId(bookingId: string) {
  // Hexadecimal is a subset of the base32hex alphabet required by Google.
  return `be${createHash('sha256').update(bookingId).digest('hex')}`
}

async function findExistingEventId(token: string, calendarId: string, bookingId: string) {
  const url = new URL(`${API}/calendars/${encodeURIComponent(calendarId)}/events`)
  url.searchParams.set('privateExtendedProperty', `bookeasyBookingId=${bookingId}`)
  url.searchParams.set('maxResults', '2')
  const response = await googleFetch(token, url.toString())
  if (!response.ok) throw new Error(`Google Calendar a răspuns cu ${response.status}.`)
  const data = await response.json() as { items?: Array<{ id?: string }> }
  return data.items?.find((item) => item.id)?.id ?? null
}

export async function createBookEasyCalendar(token: string, practitionerName: string, timezone: string) {
  const response = await googleFetch(token, `${API}/calendars`, {
    method: 'POST', body: JSON.stringify({ summary: `BookEasy – ${practitionerName}`, description: 'Programări sincronizate automat din BookEasy. Modifică programările în BookEasy.', timeZone: timezone }),
  })
  const calendar = await response.json()
  return { id: calendar.id as string, name: calendar.summary as string }
}

type SyncResult = 'disconnected' | 'pending' | 'removed' | 'synced' | 'failed'

export async function syncBookingToGoogle(bookingId: string): Promise<SyncResult> {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId }, include: {
    customer: true, service: true, business: true,
    practitioner: { include: { googleCalendar: true } },
  } })
  if (!booking) return 'pending'

  // În modul Individual există un singur calendar pentru întreaga afacere, chiar dacă
  // au rămas profiluri vechi în bază. Programările fără practitionerId trebuie și ele
  // sincronizate, deci folosim prima conexiune activă a afacerii drept calendar implicit.
  const connection = booking.business.teamSize <= 1
    ? await prisma.googleCalendarConnection.findFirst({
        where: { businessId: booking.businessId, syncEnabled: true },
        orderBy: { createdAt: 'asc' },
      })
    : booking.practitioner?.googleCalendar
  if (!connection?.syncEnabled) return 'disconnected'

  // Serialize writers with deletion. A stale active snapshot must never POST
  // an event after the cancelled booking has been removed from the database.
  const attemptedAt = new Date()
  // The cron worker updates AttemptedAt when it claims a retry. Store the
  // deadline independently so a crashed worker's lease can still expire.
  if (booking.googleCalendarSyncError?.startsWith(SYNC_IN_PROGRESS) &&
      Date.parse(booking.googleCalendarSyncError.slice(SYNC_IN_PROGRESS.length)) > attemptedAt.getTime()) return 'pending'
  const snapshot = { id: booking.id, status: booking.status, startAt: booking.startAt, endAt: booking.endAt }
  const lease = {
    googleCalendarSyncAttemptedAt: attemptedAt,
    googleCalendarSyncError: SYNC_IN_PROGRESS + new Date(attemptedAt.getTime() + SYNC_LEASE_MS).toISOString(),
  }
  const claimed = await prisma.booking.updateMany({
    where: {
      ...snapshot,
      googleCalendarSyncError: booking.googleCalendarSyncError,
      googleCalendarSyncAttemptedAt: booking.googleCalendarSyncAttemptedAt,
    },
    data: lease,
  })
  if (claimed.count !== 1) return 'pending'

  async function releaseStaleAttempt() {
    // The operator changed the booking during HTTP. Leave the new state
    // pending for reconciliation, without unlocking any newer attempt.
    await prisma.booking.update({
      where: { id: bookingId, ...lease },
      data: { googleCalendarSyncError: null, googleCalendarSyncedAt: null },
    }).catch(() => null)
  }

  try {
    const token = await accessToken(connection)
    const calendarEventsUrl = `${API}/calendars/${encodeURIComponent(connection.calendarId)}/events`
    let eventId = booking.googleCalendarEventId || await findExistingEventId(token, connection.calendarId, booking.id)
    if (booking.status === 'CANCELLED') {
      if (eventId) await googleFetch(token, `${calendarEventsUrl}/${encodeURIComponent(eventId)}`, { method: 'DELETE' })
      const removed = await prisma.booking.updateMany({
        where: { ...snapshot, ...lease },
        data: { googleCalendarEventId: null, googleCalendarSyncedAt: new Date(), googleCalendarSyncError: null },
      })
      if (removed.count === 1) return 'removed'
      await releaseStaleAttempt()
      return 'pending'
    }

    const details = connection.includeCustomerDetails
    const summary = details ? `${booking.customer.name ?? 'Client'} – ${booking.service.name}` : 'Programare BookEasy'
    const description = details
      ? `Client: ${booking.customer.name ?? 'Client'}\nTelefon: ${booking.customer.phone}\nServiciu: ${booking.service.name}\nStatus: ${booking.status}\n\nModifică programarea numai în BookEasy.`
      : 'Programare sincronizată din BookEasy. Modifică programarea numai în BookEasy.'
    const payload = { summary, description, start: { dateTime: booking.startAt.toISOString(), timeZone: booking.business.timezone }, end: { dateTime: booking.endAt.toISOString(), timeZone: booking.business.timezone }, extendedProperties: { private: { bookeasyBookingId: booking.id } } }
    let response = eventId ? await googleFetch(token, `${calendarEventsUrl}/${encodeURIComponent(eventId)}`, { method: 'PUT', body: JSON.stringify(payload) }) : null
    if (!response || response.status === 404 || response.status === 410) {
      eventId = bookEasyEventId(booking.id)
      response = await googleFetch(token, calendarEventsUrl, { method: 'POST', body: JSON.stringify({ ...payload, id: eventId }) }, [409])
      if (response.status === 409) {
        response = await googleFetch(token, `${calendarEventsUrl}/${eventId}`, { method: 'PUT', body: JSON.stringify(payload) })
      }
      if (!response.ok) throw new Error(`Google Calendar a răspuns cu ${response.status}.`)
    }
    const saved = await prisma.booking.updateMany({
      where: { ...snapshot, ...lease },
      data: { googleCalendarEventId: eventId, googleCalendarSyncedAt: new Date(), googleCalendarSyncError: null },
    })
    if (saved.count !== 1) {
      await releaseStaleAttempt()
      return 'pending'
    }
    await prisma.googleCalendarConnection.update({ where: { id: connection.id }, data: { lastSyncAt: new Date(), lastError: null } })
    return 'synced'
  } catch (error) {
    const message = error instanceof Error ? error.message.slice(0, 500) : 'Eroare necunoscută Google Calendar.'
    await Promise.all([
      prisma.booking.update({ where: { id: booking.id, ...lease }, data: { googleCalendarSyncError: message } }).catch(() => null),
      prisma.googleCalendarConnection.update({ where: { id: connection.id }, data: { lastError: message } }).catch(() => null),
    ])
    console.error(`[google-calendar] booking ${booking.id}:`, message)
    return 'failed'
  }
}

export async function syncFutureBookings(practitionerId: string) {
  const practitioner = await prisma.practitioner.findUnique({
    where: { id: practitionerId },
    include: { business: { select: { teamSize: true } } },
  })
  if (!practitioner) return 0

  const bookings = await prisma.booking.findMany({
    where: {
      ...(practitioner.business.teamSize <= 1
        ? { businessId: practitioner.businessId }
        : { practitionerId }),
      endAt: { gte: new Date() },
      status: { not: 'CANCELLED' },
    },
    select: { id: true },
    orderBy: { startAt: 'asc' },
    take: 500,
  })
  for (const booking of bookings) await syncBookingToGoogle(booking.id)
  return bookings.length
}
