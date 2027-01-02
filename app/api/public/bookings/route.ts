import { isAccommodationCategory } from '@/lib/business-categories'
import { isBookingConflict } from '@/lib/booking-conflict'
import { mayTakeBooking } from '@/lib/dpa-status'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import {
  activeBookingScope,
  getDaySlotsWithStatus,
  getPractitionerDaySlotsWithStatus,
  getVenueDaySlotsWithStatus,
  isSlotStillAvailable,
  isIntervalBlocked,
  isWithinLeadTime,
  isPractitionerSlotStillAvailable,
  isWithinWorkingHours,
} from '@/lib/availability'
import { venueServiceId } from '@/lib/venue-services'
import { canReschedule, requiresPublicPractitioner, rescheduleSchema } from '@/lib/public-booking-rules'
import { schedulePublicBookingCalendarSync } from '@/lib/public-booking-calendar-sync'
import { rateLimit, getClientIp } from '@/lib/rate-limit'
import { z } from 'zod'
import { clientIdentity, saveBookingClientProfile } from '@/lib/client-profile'
import { canonicalCustomerPhone } from '@/lib/customer-phone'
import { INVALID_PHONE, isPlausiblePhone } from '@/lib/contact-phone'
import { findCustomerByPhone } from '@/lib/customer-lookup'
import { createHash, randomBytes } from 'node:crypto'
import { createBookingWalletRedirectUrl } from '@/lib/google-wallet'
import { SIGNAL_COOKIE, signalCookieTag, signalTag } from '@/lib/signal-campaign'
import { canRequestCnas } from '@/lib/cnas'

const schema = z.object({
  businessId: z.string(),
  serviceId: z.string(),
  practitionerId: z.string().min(1).optional(),
  resourceId: z.string().optional(),
  durationMinutes: z.number().int().min(60).max(720).optional(),
  startAt: z.string(),
  customerName: z.string().trim().min(1).max(181),
  customerPhone: z.string().trim().refine(isPlausiblePhone, INVALID_PHONE).transform(canonicalCustomerPhone),
  customerEmail: z.string().trim().email().max(254).optional(),
  paymentMethod: z.enum(['CASH', 'ONLINE']).optional(),
  cnas: z.boolean().optional(),
  reschedule: rescheduleSchema.optional(),
  googleAnalyticsConsent: z.boolean().optional(),
})

class RescheduleConflict extends Error {}
class CnasUnavailable extends Error {}

export async function POST(req: NextRequest) {
  try {
  const ip = getClientIp(req)
  const { allowed } = await rateLimit(`public-booking:${ip}`, 5, 10 * 60 * 1000) // 5 rezervări / 10 min / IP
  if (!allowed) {
    return NextResponse.json({ error: 'Prea multe încercări. Așteaptă câteva minute și încearcă din nou.' }, { status: 429 })
  }

  const body = await req.json().catch(() => null)
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    const invalidPhone = parsed.error.issues.some(issue => issue.path[0] === 'customerPhone')
    return NextResponse.json({ error: invalidPhone ? INVALID_PHONE : 'Date invalide, verifică formularul.' }, { status: 400 })
  }

  const { businessId, serviceId, practitionerId, resourceId: requestedResourceId, customerName, customerPhone, paymentMethod } = parsed.data
  if (paymentMethod === 'ONLINE') return NextResponse.json({ error: 'Plata online este dezactivată. Fă rezervarea fără plată online.' }, { status: 410 })

  const business = await prisma.business.findUnique({ where: { id: businessId }, include: { launchEnrollment: { select: { cancelledAt: true } } } })
  if (!business || !business.publicListed || !business.accountActive || isAccommodationCategory(business.category)) {
    return NextResponse.json({ error: 'Afacerea nu este disponibilă pentru rezervări.' }, { status: 404 })
  }

  const reschedule = parsed.data.reschedule
  if (reschedule && !(await canReschedule(businessId, reschedule))) {
    return NextResponse.json({ error: 'Linkul de reprogramare nu mai este valabil.' }, { status: 409 })
  }
  if (!reschedule && !(await mayTakeBooking(businessId))) {
    return NextResponse.json({ error: 'Programările noi sunt momentan indisponibile. Contactează afacerea.' }, { status: 409 })
  }
  const ignoreBookingId = reschedule?.bookingId

  const service = await prisma.service.findUnique({ where: { id: serviceId } })
  if (!service || service.businessId !== businessId || !service.active) {
    return NextResponse.json({ error: 'Serviciul nu mai este disponibil.' }, { status: 404 })
  }
  const cnas = parsed.data.cnas === true
  if (cnas && (business.category !== 'CLINICA' || service.type !== 'APPOINTMENT')) {
    return NextResponse.json({ error: 'Opțiunea solicitată nu este disponibilă pentru acest serviciu.' }, { status: 400 })
  }

  if (requiresPublicPractitioner(business) !== Boolean(practitionerId) || (practitionerId && service.type !== 'APPOINTMENT')) {
    return NextResponse.json({ error: 'Selecția persoanei nu mai este valabilă.' }, { status: 400 })
  }
  if (practitionerId) {
    const practitioner = await prisma.practitioner.findUnique({ where: { id: practitionerId } })
    if (!practitioner || practitioner.businessId !== businessId || !practitioner.active) {
      return NextResponse.json({ error: 'Persoana aleasă nu mai este disponibilă.' }, { status: 404 })
    }
  }

  const startAt = new Date(parsed.data.startAt)
  if (!Number.isFinite(startAt.getTime()) || startAt < new Date()) {
    return NextResponse.json({ error: 'Nu poți rezerva un interval din trecut.' }, { status: 400 })
  }
  const venueDuration = parsed.data.durationMinutes ?? 60
  if (service.type === 'VENUE_RENTAL' && venueDuration % 60 !== 0) {
    return NextResponse.json({ error: 'Durata închirierii trebuie selectată în ore întregi.' }, { status: 400 })
  }
  const durationMinutes = service.type === 'VENUE_RENTAL' ? venueDuration : (service.durationMin ?? 30)
  const endAt = new Date(startAt.getTime() + durationMinutes * 60000)
  const localDateParam = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(startAt)
  const bookingDay = new Date(`${localDateParam}T00:00:00Z`)

  // verificare finală "ultima clipă" — cineva ar fi putut ocupa slotul chiar acum
  if (await isIntervalBlocked(businessId, startAt, endAt)) {
    return NextResponse.json({ error: 'Ne pare rău, intervalul tocmai a fost ocupat. Alege altă oră.' }, { status: 409 })
  }

  let resourceId: string | null = null

  if (service.type === 'APPOINTMENT') {
    if (await isWithinLeadTime(businessId, startAt)) {
      const business = await prisma.business.findUnique({ where: { id: businessId }, select: { minLeadTimeMinutes: true } })
      const hours = Math.round((business?.minLeadTimeMinutes ?? 120) / 60)
      return NextResponse.json(
        { error: `Rezervările online se fac cu minim ${hours} ${hours === 1 ? 'oră' : 'ore'} înainte. Sună direct pentru intervale mai apropiate.` },
        { status: 400 }
      )
    }

    const offeredSlots = practitionerId
      ? await getPractitionerDaySlotsWithStatus(businessId, serviceId, practitionerId, bookingDay, false, undefined, ignoreBookingId)
      : await getDaySlotsWithStatus(businessId, serviceId, bookingDay, false, ignoreBookingId)
    const wasOffered = offeredSlots.some((slot) => slot.available && new Date(slot.time).getTime() === startAt.getTime())
    if (!wasOffered) {
      return NextResponse.json({ error: 'Ora aleasă nu face parte din intervalele disponibile. Alege una dintre orele afișate.' }, { status: 409 })
    }

    const stillFree = practitionerId
      ? await isPractitionerSlotStillAvailable(businessId, serviceId, practitionerId, startAt, ignoreBookingId)
      : await isSlotStillAvailable(businessId, serviceId, startAt, ignoreBookingId)

    if (!stillFree) {
      return NextResponse.json({ error: 'Ne pare rău, intervalul tocmai a fost ocupat. Alege altă oră.' }, { status: 409 })
    }
  } else {
    if (!requestedResourceId || serviceId !== venueServiceId(requestedResourceId)) {
      return NextResponse.json({ error: 'Alege sala pe care vrei să o rezervi.' }, { status: 400 })
    }
    const resource = await prisma.resource.findFirst({
      where: {
        id: requestedResourceId,
        businessId,
      },
    })
    if (!resource) {
      return NextResponse.json({ error: 'Ne pare rău, data tocmai a fost ocupată. Alege altă zi.' }, { status: 409 })
    }
    const offeredSlots = await getVenueDaySlotsWithStatus(businessId, requestedResourceId, bookingDay, venueDuration, ignoreBookingId)
    const wasOffered = offeredSlots.some((slot) => slot.available && new Date(slot.time).getTime() === startAt.getTime())
    if (!wasOffered) {
      return NextResponse.json({ error: 'Ora aleasă nu face parte din intervalele disponibile. Alege una dintre orele afișate.' }, { status: 409 })
    }
    if (await isWithinLeadTime(businessId, startAt)) {
      return NextResponse.json({ error: 'Rezervarea este prea apropiată de ora curentă. Alege un interval ulterior.' }, { status: 400 })
    }
    if (!(await isWithinWorkingHours(businessId, null, startAt, endAt))) {
      return NextResponse.json({ error: 'Intervalul este în afara programului de lucru sau se suprapune peste o pauză.' }, { status: 409 })
    }
    const conflict = await prisma.booking.findFirst({
      where: {
        businessId,
        ...activeBookingScope(null, requestedResourceId),
        ...(ignoreBookingId ? { id: { not: ignoreBookingId } } : {}),
        status: { in: ['CONFIRMED', 'PENDING'] },
        startAt: { lt: endAt },
        endAt: { gt: startAt },
      },
      select: { id: true },
    })
    if (conflict) return NextResponse.json({ error: 'Sala este deja rezervată în acest interval. Alege altă oră.' }, { status: 409 })
    resourceId = resource.id
  }

  // clientul de pe web e identificat după telefon, la fel ca pe WhatsApp — dacă a mai
  // rezervat vreodată (indiferent de canal), îl recunoaștem pe același număr
  const session = await auth()
  const identity = clientIdentity(session)
  const customerEmail = identity?.email ?? parsed.data.customerEmail

  const reviewerGoogleSub = (session as any)?.role === 'CUSTOMER' && typeof (session as any)?.googleSub === 'string'
    ? (session as any).googleSub as string
    : null
  const arrivalToken = randomBytes(32).toString('hex')

  const bookingData = {
    businessId,
    contactName: customerName,
    contactEmail: customerEmail ?? null,
    reviewerGoogleSub,
    arrivalTokenHash: createHash('sha256').update(arrivalToken).digest('hex'),
    serviceId,
    resourceId,
    practitionerId: practitionerId ?? null,
    startAt,
    endAt,
    status: 'PENDING' as const,
    channel: 'WEB' as const,
    confirmationSeenByAdmin: false,
  }
  // A conflict must leave the previous booking, the client's profile and any
  // archived customer record untouched. Notify Google only after commit.
  const booking = await prisma.$transaction(async (tx) => {
    if (cnas && !(await canRequestCnas(tx, businessId, serviceId))) throw new CnasUnavailable()
    let signalCampaign: string | null = null
    const canAttribute = parsed.data.googleAnalyticsConsent === true && !/(^|[-_])(demo|test)([-_]|$)/i.test(business.slug)
    if (reschedule) {
      const changed = await tx.booking.updateMany({
        where: {
          id: reschedule.bookingId,
          businessId,
          confirmationRequestToken: reschedule.token,
          confirmationRequestSent: true,
          customerConfirmed: null,
          status: { in: ['PENDING', 'CONFIRMED'] },
          startAt: { gt: new Date() },
          // A stale form must not silently turn a prior request into a private visit.
          ...(business.category === 'CLINICA' && parsed.data.cnas === undefined ? { cnasRequest: { is: null } } : {}),
        },
        data: { status: 'CANCELLED', customerConfirmed: false, confirmationSeenByAdmin: false, googleCalendarSyncedAt: null },
      })
      if (changed.count !== 1) throw new RescheduleConflict()
      // Only a successful transfer may read the previous booking's campaign.
      // Rebooking through a reminder never attributes the sale to a new click.
      if (canAttribute) {
        const original = await tx.booking.findUnique({ where: { id: reschedule.bookingId }, select: { signalCampaign: true } })
        signalCampaign = signalTag(original?.signalCampaign)
      }
    } else if (canAttribute) {
      signalCampaign = signalCookieTag(req.cookies.get(SIGNAL_COOKIE)?.value)
    }
    const profile = identity ? await saveBookingClientProfile(identity, customerName, customerPhone, tx) : null
    const existingCustomer = await findCustomerByPhone(businessId, customerPhone, tx)
    const customer = await tx.customer.upsert({
      where: existingCustomer ? { id: existingCustomer.id } : { businessId_phone: { businessId, phone: customerPhone } },
      create: { businessId, name: customerName, phone: customerPhone, email: customerEmail },
      update: { archivedAt: null },
    })
    return tx.booking.create({ data: {
      ...bookingData, signalCampaign, customerId: customer.id, clientProfileId: profile?.id ?? null,
      ...(cnas ? { cnasRequest: { create: { businessId } } } : {}),
    } })
  })
  schedulePublicBookingCalendarSync(booking.id, reschedule?.bookingId)
  const walletUrl = createBookingWalletRedirectUrl({ id: booking.id, business }, req.nextUrl.origin)


  return NextResponse.json({
    bookingId: booking.id,
    walletUrl,
    arrival: business.mapLocationConfirmed && business.latitude !== null && business.longitude !== null
      ? { token: arrivalToken, startAt: booking.startAt.toISOString() }
      : null,
  }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    if (error instanceof CnasUnavailable) return NextResponse.json({ error: 'Clinica nu mai acceptă solicitări CNAS pentru acest serviciu. Reîncarcă pagina sau contactează clinica.' }, { status: 409 })
    if (error instanceof RescheduleConflict) return NextResponse.json({ error: 'Programarea inițială a fost deja modificată. Reîncarcă pagina.' }, { status: 409 })
    if (isBookingConflict(error)) return NextResponse.json({ error: 'Intervalul tocmai a fost ocupat. Alege altă oră.' }, { status: 409 })
    throw error
  }
}
