import { isAccommodationCategory } from '@/lib/business-categories'
import { dpaStatus } from '@/lib/dpa-status'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { getDaySlotsWithStatus, getPractitionerDaySlotsWithStatus, getVenueDaySlotsWithStatus } from '@/lib/availability'
import { canReschedule, requiresPublicPractitioner, rescheduleSchema } from '@/lib/public-booking-rules'
import { rateLimit, getClientIp } from '@/lib/rate-limit'
import { isPastBucharestDate } from '@/lib/public-booking-dates'

export function GET(req: NextRequest) {
  return availability(req, false)
}

// Keep the SMS credential in the body and out of availability URLs.
export function POST(req: NextRequest) {
  return availability(req, true)
}

async function availability(req: NextRequest, rescheduling: boolean) {
  const ip = getClientIp(req)
  const { allowed } = await rateLimit(`public-availability:${ip}`, 60, 60 * 1000) // 60/minut/IP — generos pt navigare normală
  if (!allowed) {
    return NextResponse.json({ error: 'Prea multe cereri. Așteaptă puțin.' }, { status: 429 })
  }

  const businessId = req.nextUrl.searchParams.get('businessId')
  const serviceId = req.nextUrl.searchParams.get('serviceId')
  const dateParam = req.nextUrl.searchParams.get('date') // 'YYYY-MM-DD'
  const practitionerId = req.nextUrl.searchParams.get('practitionerId') // opțional — doar pentru clinici

  const resourceId = req.nextUrl.searchParams.get('resourceId')
  const durationMinutes = Number(req.nextUrl.searchParams.get('durationMinutes') ?? 60)

  if (!businessId || !serviceId || !dateParam) {
    return NextResponse.json({ error: 'Parametri lipsă' }, { status: 400 })
  }

  const business = await prisma.business.findUnique({ where: { id: businessId } })
  if (!business || !business.publicListed || !business.accountActive || isAccommodationCategory(business.category)) {
    return NextResponse.json({ error: 'not found' }, { status: 404 })
  }

  // parsăm explicit ca UTC (sufix Z) — indiferent de fusul cu care rulează efectiv
  // procesul Node.js pe server, ziua calendaristică rămâne mereu cea corectă
  const date = new Date(`${dateParam}T00:00:00Z`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateParam) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== dateParam) return NextResponse.json({ error: 'Data invalidă.' }, { status: 400 })
  if (isPastBucharestDate(dateParam)) {
    return NextResponse.json({ slots: [], allSlots: [] })
  }

  if (requiresPublicPractitioner(business) !== Boolean(practitionerId) || (resourceId && practitionerId)) {
    return NextResponse.json({ error: 'Selecția persoanei nu mai este valabilă.' }, { status: 400 })
  }

  let ignoreBookingId: string | undefined
  if (rescheduling) {
    const input = rescheduleSchema.safeParse(await req.json().catch(() => null))
    if (!input.success || !(await canReschedule(businessId, input.data))) {
      return NextResponse.json({ error: 'Linkul de reprogramare nu mai este valabil.' }, { status: 409 })
    }
    ignoreBookingId = input.data.bookingId
  }

  if (!ignoreBookingId && !(await dpaStatus(businessId))?.bookingAllowed) {
    return NextResponse.json({ slots: [], allSlots: [] })
  }
  const allSlots = resourceId
    ? await getVenueDaySlotsWithStatus(businessId, resourceId, date, durationMinutes, ignoreBookingId)
    : practitionerId
      ? await getPractitionerDaySlotsWithStatus(businessId, serviceId, practitionerId, date, false, undefined, ignoreBookingId)
      : await getDaySlotsWithStatus(businessId, serviceId, date, false, ignoreBookingId)
  const slots = allSlots.filter((slot) => slot.available).map((slot) => slot.time)

  return NextResponse.json({ slots, allSlots }, { headers: { 'Cache-Control': 'private, no-store' } })
}
