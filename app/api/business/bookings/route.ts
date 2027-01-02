import { isBookingConflict } from '@/lib/booking-conflict'
import { isAccommodationCategory } from '@/lib/business-categories'
import { mayTakeBooking } from '@/lib/dpa-status'
import { after, NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/business-auth'
import { activeBookingScope, hasActiveBookingConflict, isIntervalBlocked, isWithinWorkingHours } from '@/lib/availability'
import { venueServiceId } from '@/lib/venue-services'
import { z } from 'zod'
import { syncBookingToGoogle } from '@/lib/google-calendar'
import { canonicalCustomerPhone } from '@/lib/customer-phone'
import { findCustomerByPhone } from '@/lib/customer-lookup'
import { buildRecurringSlots, type RecurringSlot } from '@/lib/booking-recurrence'
import { canRequestCnas } from '@/lib/cnas'
import { clinicAccess } from '@/lib/cnas-access'

const schema = z
  .object({
    customerId: z.string().optional(),
    customerName: z.string().min(1).optional(),
    customerPhone: z.string().min(6).transform(canonicalCustomerPhone).optional(),
    serviceId: z.string(),
    cnas: z.boolean().optional(),
    staffId: z.string().nullable().optional(),
    resourceId: z.string().nullable().optional(),
    practitionerId: z.string().nullable().optional(),
    startAt: z.string(),
    endAt: z.string(),
    recurrence: z.object({
      frequency: z.enum(['WEEKLY', 'BIWEEKLY', 'MONTHLY']),
      untilDate: z.string(),
    }).optional(),
  })
  .refine((data) => data.customerId || (data.customerName && data.customerPhone), {
    message: 'Alege un client existent sau completează numele și telefonul pentru unul nou.',
  })

const rangeSchema = z.object({
  from: z.string().datetime(),
  to: z.string().datetime(),
})

export const maxDuration = 300

export async function GET(req: NextRequest) {
  const session = await auth()
  const businessId: string | undefined = (session as any)?.businessId
  if (!businessId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const parsed = rangeSchema.safeParse({
    from: req.nextUrl.searchParams.get('from'),
    to: req.nextUrl.searchParams.get('to'),
  })
  if (!parsed.success) return NextResponse.json({ error: 'Interval invalid.' }, { status: 400 })

  const from = new Date(parsed.data.from)
  const to = new Date(parsed.data.to)
  if (to <= from || to.getTime() - from.getTime() > 366 * 86400000) {
    return NextResponse.json({ error: 'Intervalul solicitat este prea mare.' }, { status: 400 })
  }

  const includeCnas = req.nextUrl.searchParams.get('cnas') === '1' &&
    (await clinicAccess(session))?.businessId === businessId
  const bookings = await prisma.booking.findMany({
    where: { businessId, status: { not: 'CANCELLED' }, startAt: { gte: from, lte: to } },
    select: {
      id: true,
      startAt: true,
      endAt: true,
      status: true,
      channel: true,
      customerId: true,
      contactName: true,
      serviceId: true,
      resourceId: true,
      practitionerId: true,
      seriesId: true,
      confirmationRequestSent: true,
      customerConfirmed: true,
      arrivedAt: true,
      customer: { select: { name: true, phone: true, createdAt: true } },
      service: { select: { name: true } },
      practitioner: { select: { name: true } },
      cnasRequest: includeCnas ? { select: { businessId: true, status: true } } : false,
    },
    orderBy: { startAt: 'asc' },
  })

  return NextResponse.json({
    events: bookings.map((booking) => ({
      id: booking.id,
      title: `${booking.contactName ?? booking.customer.name ?? booking.customer.phone} — ${booking.service.name}${booking.practitioner ? ` (${booking.practitioner.name})` : ''}`,
      start: booking.startAt.toISOString(),
      end: booking.endAt.toISOString(),
      status: booking.status,
      channel: booking.channel,
      ...(includeCnas && booking.cnasRequest?.businessId === businessId ? { cnasStatus: booking.cnasRequest.status } : {}),
      customerId: booking.customerId,
      customerName: booking.contactName ?? booking.customer.name ?? booking.customer.phone ?? 'Fără nume',
      customerPhone: booking.customer.phone ?? '',
      customerCreatedAt: booking.customer.createdAt.toISOString(),
      serviceId: booking.serviceId,
      serviceName: booking.service.name,
      resourceId: booking.resourceId,
      practitionerId: booking.practitionerId,
      seriesId: booking.seriesId,
      practitionerName: booking.practitioner?.name ?? null,
      confirmationRequestSent: booking.confirmationRequestSent,
      customerConfirmed: booking.customerConfirmed,
      arrivedAt: booking.arrivedAt?.toISOString() ?? null,
    })),
  })
}

class CustomerPhoneConflict extends Error {}
class CnasUnavailable extends Error {}

async function prepareManualBooking(tx: Prisma.TransactionClient, businessId: string, input: z.infer<typeof schema>) {
  if (input.cnas && !(await canRequestCnas(tx, businessId, input.serviceId))) throw new CnasUnavailable()
  const { customerId, customerName, customerPhone } = input
  const matching = customerPhone ? await findCustomerByPhone(businessId, customerPhone, tx) : null
  if (customerId) {
    if (matching && matching.id !== customerId) throw new CustomerPhoneConflict()
    // Explicit edits on a selected customer replace their previous details.
    if (customerName || customerPhone) {
      await tx.customer.update({
        where: { id: customerId },
        data: {
          archivedAt: null,
          ...(customerName ? { name: customerName } : {}),
          ...(customerPhone ? { phone: customerPhone } : {}),
        },
      })
    }
    return customerId
  }

  // A phone match restores the record without overwriting an existing name.
  if (matching) {
    await tx.customer.update({
      where: { id: matching.id },
      data: { archivedAt: null, ...(customerName && !matching.name ? { name: customerName } : {}) },
    })
    return matching.id
  }
  // The request schema requires a phone when no customer was selected.
  const created = await tx.customer.create({ data: { businessId, name: customerName, phone: customerPhone! } })
  return created.id
}

export async function POST(req: NextRequest) {
  try {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const businessId = (session as any).businessId
  const body = await req.json()
  const parsed = schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  if (parsed.data.cnas && (!businessId || (await clinicAccess(session))?.businessId !== businessId)) {
    return NextResponse.json({ error: 'Opțiunea solicitată nu este disponibilă.' }, { status: 403 })
  }

  if (!businessId || !(await mayTakeBooking(businessId))) {
    return NextResponse.json({ error: 'Acordul GDPR trebuie validat înainte de o programare nouă. Verifică Setări → Contracte și semnături.' }, { status: 409 })
  }
  const startDate = new Date(parsed.data.startAt)
  const endDate = new Date(parsed.data.endAt)

  if (!Number.isFinite(startDate.getTime()) || !Number.isFinite(endDate.getTime()) || endDate <= startDate) {
    return NextResponse.json({ error: 'Intervalul programării nu este valid.' }, { status: 400 })
  }

  const [service, customer, practitioner, staff, resource] = await Promise.all([
    prisma.service.findFirst({ where: { id: parsed.data.serviceId, businessId, active: true }, include: { business: { select: { category: true } } } }),
    parsed.data.customerId ? prisma.customer.findFirst({ where: { id: parsed.data.customerId, businessId } }) : null,
    parsed.data.practitionerId
      ? prisma.practitioner.findFirst({ where: { id: parsed.data.practitionerId, businessId, active: true } })
      : null,
    parsed.data.staffId ? prisma.staff.findFirst({ where: { id: parsed.data.staffId, businessId, active: true } }) : null,
    parsed.data.resourceId ? prisma.resource.findFirst({ where: { id: parsed.data.resourceId, businessId } }) : null,
  ])
  if (!service) return NextResponse.json({ error: 'Serviciul selectat nu este disponibil.' }, { status: 404 })
  if (isAccommodationCategory(service.business.category)) {
    return NextResponse.json({ error: 'Adaugă sejurul în Recepție și cazare.' }, { status: 409 })
  }
  if (parsed.data.customerId && !customer) return NextResponse.json({ error: 'Clientul selectat nu a fost găsit.' }, { status: 404 })
  if (parsed.data.practitionerId && !practitioner) return NextResponse.json({ error: 'Profilul selectat nu este disponibil.' }, { status: 404 })
  if (parsed.data.staffId && !staff) return NextResponse.json({ error: 'Membrul selectat nu este disponibil.' }, { status: 404 })
  if (parsed.data.resourceId && !resource) return NextResponse.json({ error: 'Resursa selectată nu este disponibilă.' }, { status: 404 })

  // The calendar sends the selected service, even when it omits its room.
  // Use only the corresponding resource from the current business.
  if (service.type === 'VENUE_RENTAL') {
    const prefix = venueServiceId('')
    const roomId = service.id.startsWith(prefix) ? service.id.slice(prefix.length) : ''
    if (!roomId || (resource && resource.id !== roomId)) {
      return NextResponse.json({ error: 'Sala nu corespunde serviciului de închiriere.' }, { status: 400 })
    }
    if (!resource && !await prisma.resource.findFirst({ where: { id: roomId, businessId }, select: { id: true } })) {
      return NextResponse.json({ error: 'Sala nu mai este disponibilă.' }, { status: 404 })
    }
    parsed.data.resourceId = roomId
  }

  const expectedEnd = new Date(startDate.getTime() + (service.durationMin ?? 30) * 60000)
  if (endDate.getTime() !== expectedEnd.getTime()) {
    return NextResponse.json({ error: 'Durata programării trebuie să rămână egală cu durata serviciului.' }, { status: 400 })
  }

  if (startDate < new Date()) {
    return NextResponse.json({ error: 'Nu poți crea o rezervare într-un interval din trecut.' }, { status: 400 })
  }

  if (await isIntervalBlocked(businessId, startDate, endDate)) {
    return NextResponse.json({ error: 'Intervalul selectat este blocat pentru rezervări.' }, { status: 409 })
  }

  if (!(await isWithinWorkingHours(businessId, parsed.data.practitionerId, startDate, endDate))) {
    return NextResponse.json({ error: 'Intervalul este în afara programului de lucru sau se suprapune peste o pauză.' }, { status: 409 })
  }

  if (await hasActiveBookingConflict(businessId, parsed.data.practitionerId, startDate, endDate, undefined, parsed.data.resourceId)) {
    return NextResponse.json({ error: 'Intervalul se suprapune cu o altă programare.' }, { status: 409 })
  }

  let recurringSlots: RecurringSlot[] | null = null
  if (parsed.data.recurrence) {
    try {
      recurringSlots = buildRecurringSlots(startDate, service.durationMin ?? 30, parsed.data.recurrence.frequency, parsed.data.recurrence.untilDate)
    } catch (error) {
      return NextResponse.json({ error: error instanceof Error ? error.message : 'Seria nu este validă.' }, { status: 400 })
    }
    const unavailable: string[] = []
    // Check every occurrence before creating a customer or any booking.
    for (let index = 0; index < recurringSlots.length; index += 6) {
      const results = await Promise.all(recurringSlots.slice(index, index + 6).map(async (slot) => {
        const [blocked, withinHours, conflict] = await Promise.all([
          isIntervalBlocked(businessId, slot.startAt, slot.endAt),
          isWithinWorkingHours(businessId, parsed.data.practitionerId, slot.startAt, slot.endAt),
          hasActiveBookingConflict(businessId, parsed.data.practitionerId, slot.startAt, slot.endAt, undefined, parsed.data.resourceId),
        ])
        return blocked || !withinHours || conflict ? slot.localDate : null
      }))
      unavailable.push(...results.filter((date): date is string => date !== null))
    }
    if (unavailable.length) {
      return NextResponse.json({
        error: `Seria nu a fost creată. ${unavailable.length} ${unavailable.length === 1 ? 'dată este indisponibilă' : 'date sunt indisponibile'}: ${unavailable.slice(0, 5).join(', ')}${unavailable.length > 5 ? '…' : ''}. Alege altă oră sau altă perioadă.`,
        unavailableDates: unavailable,
      }, { status: 409 })
    }
  }

  if (recurringSlots && parsed.data.recurrence) {
    const slots = recurringSlots
    const recurrence = parsed.data.recurrence
    try {
      const series = await prisma.$transaction(async (tx) => {
        const existing = await tx.booking.findMany({
          where: {
            businessId,
            ...activeBookingScope(parsed.data.practitionerId, parsed.data.resourceId),
            status: { in: ['CONFIRMED', 'PENDING'] },
            startAt: { lt: slots[slots.length - 1].endAt },
            endAt: { gt: slots[0].startAt },
          },
          select: { startAt: true, endAt: true },
        })
        if (slots.some((slot) => existing.some((booking) => slot.startAt < booking.endAt && booking.startAt < slot.endAt))) {
          throw new Error('RECURRENCE_CONFLICT')
        }
        const customerId = await prepareManualBooking(tx, businessId, parsed.data)
        const created = await tx.bookingSeries.create({
          data: {
            businessId,
            customerId,
            serviceId: parsed.data.serviceId,
            practitionerId: parsed.data.practitionerId ?? null,
            frequency: recurrence.frequency,
            firstStartAt: slots[0].startAt,
            untilDate: new Date(`${recurrence.untilDate}T00:00:00Z`),
          },
        })
        const data: Prisma.BookingCreateManyInput[] = slots.map((slot) => ({
          businessId,
          customerId,
          ...(parsed.data.cnas && parsed.data.customerName ? { contactName: parsed.data.customerName } : {}),
          serviceId: parsed.data.serviceId,
          staffId: parsed.data.staffId ?? null,
          resourceId: parsed.data.resourceId ?? null,
          practitionerId: parsed.data.practitionerId ?? null,
          startAt: slot.startAt,
          endAt: slot.endAt,
          status: 'CONFIRMED',
          channel: 'MANUAL',
          seriesId: created.id,
        }))
        if (parsed.data.cnas) {
          const bookings = await tx.booking.createManyAndReturn({ data, select: { id: true } })
          await tx.cnasRequest.createMany({ data: bookings.map(({ id }) => ({ businessId, bookingId: id })) })
        } else {
          await tx.booking.createMany({ data })
        }
        return created
      }, { timeout: 30_000 })

      after(async () => {
        const calendarConnected = await prisma.googleCalendarConnection.count({ where: { businessId, syncEnabled: true } })
        if (!calendarConnected) return
        const createdBookings = await prisma.booking.findMany({ where: { seriesId: series.id }, select: { id: true } })
        for (let index = 0; index < createdBookings.length; index += 5) {
          await Promise.all(createdBookings.slice(index, index + 5).map((booking) => syncBookingToGoogle(booking.id)))
        }
      })
      return NextResponse.json({ seriesId: series.id, count: slots.length })
    } catch (error) {
      if (error instanceof Error && error.message === 'RECURRENCE_CONFLICT') {
        return NextResponse.json({ error: 'Unul dintre intervale tocmai a fost ocupat. Seria nu a fost creată.' }, { status: 409 })
      }
      throw error
    }
  }

  const booking = await prisma.$transaction(async tx => {
    const customerId = await prepareManualBooking(tx, businessId, parsed.data)
    return tx.booking.create({
      data: {
        businessId,
        customerId,
        serviceId: parsed.data.serviceId,
        staffId: parsed.data.staffId ?? null,
        resourceId: parsed.data.resourceId ?? null,
        practitionerId: parsed.data.practitionerId ?? null,
        startAt: startDate,
        endAt: endDate,
        // Programările operatorului pornesc mereu confirmate; statusul nu vine din browser.
        status: 'CONFIRMED',
        channel: 'MANUAL',
        ...(parsed.data.cnas ? { contactName: parsed.data.customerName, cnasRequest: { create: { businessId } } } : {}),
      },
    })
  })

  await syncBookingToGoogle(booking.id).catch((error) => console.error('[google-calendar] sync create:', error))


  return NextResponse.json({ booking })
  } catch (error) {
    if (error instanceof CnasUnavailable) return NextResponse.json({ error: 'Serviciul selectat nu este disponibil prin CNAS. Verifică setările clinicii.' }, { status: 409 })
    if (error instanceof CustomerPhoneConflict) return NextResponse.json({ error: 'Telefonul aparține unei fișe existente. Unește fișele duplicate din Clienți.' }, { status: 409 })
    if (isBookingConflict(error)) return NextResponse.json({ error: 'Intervalul tocmai a fost ocupat. Alege altă oră.' }, { status: 409 })
    throw error
  }
}
