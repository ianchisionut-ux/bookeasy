import { isBookingConflict } from '@/lib/booking-conflict'
import { isAccommodationCategory } from '@/lib/business-categories'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/business-auth'
import { hasActiveBookingConflict, isIntervalBlocked, isWithinWorkingHours } from '@/lib/availability'
import { z } from 'zod'
import { syncBookingToGoogle } from '@/lib/google-calendar'

const schema = z.object({
  startAt: z.string().optional(),
  endAt: z.string().optional(),
  staffId: z.string().nullable().optional(),
  resourceId: z.string().nullable().optional(),
  status: z.enum(['PENDING', 'CONFIRMED', 'CANCELLED', 'COMPLETED', 'NO_SHOW']).optional(),
})

async function assertOwnership(id: string, businessId: string) {
  const booking = await prisma.booking.findUnique({ where: { id }, include: { business: { select: { category: true } } } })
  return booking && booking.businessId === businessId ? booking : null
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const { id } = await params
  const businessId = (session as any).businessId
  const owned = await assertOwnership(id, businessId)
  if (!owned) return NextResponse.json({ error: 'not found' }, { status: 404 })

  const body = await req.json()
  const parsed = schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })
  // Old appointments can still be closed or cancelled after switching to lodging.
  const becomesActive = parsed.data.status && ['PENDING', 'CONFIRMED'].includes(parsed.data.status) && !['PENDING', 'CONFIRMED'].includes(owned.status)
  if (isAccommodationCategory(owned.business.category) && (
    becomesActive ||
    (parsed.data.resourceId !== undefined && parsed.data.resourceId !== owned.resourceId) ||
    (parsed.data.startAt !== undefined && Date.parse(parsed.data.startAt) !== owned.startAt.getTime()) ||
    (parsed.data.endAt !== undefined && Date.parse(parsed.data.endAt) !== owned.endAt.getTime())
  )) return NextResponse.json({ error: 'Gestionează sejururile în Recepție și cazare.' }, { status: 409 })

  const [staff, resource] = await Promise.all([
    parsed.data.staffId ? prisma.staff.findFirst({ where: { id: parsed.data.staffId, businessId, active: true } }) : null,
    parsed.data.resourceId ? prisma.resource.findFirst({ where: { id: parsed.data.resourceId, businessId } }) : null,
  ])
  if (parsed.data.staffId && !staff) return NextResponse.json({ error: 'Membrul selectat nu este disponibil.' }, { status: 404 })
  if (parsed.data.resourceId && !resource) return NextResponse.json({ error: 'Resursa selectată nu este disponibilă.' }, { status: 404 })
  const serviceRoom = owned.serviceId?.startsWith('venue-service-') ? owned.serviceId.slice('venue-service-'.length) : null
  const assignedRoom = parsed.data.resourceId === undefined ? owned.resourceId ?? serviceRoom : parsed.data.resourceId
  if (serviceRoom && parsed.data.resourceId !== undefined && serviceRoom !== assignedRoom) {
    return NextResponse.json({ error: 'Sala selectată nu corespunde serviciului de închiriere.' }, { status: 400 })
  }

  if (parsed.data.endAt && !parsed.data.startAt) {
    return NextResponse.json({ error: 'Durata programării nu poate fi modificată.' }, { status: 400 })
  }

  let startAtActuallyChanged = false
  if (parsed.data.startAt) {
    const newStart = new Date(parsed.data.startAt)
    const duration = owned.endAt.getTime() - owned.startAt.getTime()
    const newEnd = new Date(newStart.getTime() + duration)

    if (!Number.isFinite(newStart.getTime()) || duration <= 0) {
      return NextResponse.json({ error: 'Intervalul programării nu este valid.' }, { status: 400 })
    }
    if (parsed.data.endAt && new Date(parsed.data.endAt).getTime() !== newEnd.getTime()) {
      return NextResponse.json({ error: 'Durata programării nu poate fi modificată.' }, { status: 400 })
    }

    // verificăm "mutare în trecut" doar dacă ora CHIAR se schimbă — editarea statusului
    // (ex: marcare "Finalizată") pe o rezervare deja trecută retrimite același startAt
    // neschimbat și nu trebuie blocată niciodată
    startAtActuallyChanged = newStart.getTime() !== owned.startAt.getTime()

    if (startAtActuallyChanged && newStart < new Date()) {
      return NextResponse.json({ error: 'Nu poți muta o rezervare într-un interval din trecut.' }, { status: 400 })
    }

    if (startAtActuallyChanged && await isIntervalBlocked(businessId, newStart, newEnd)) {
      return NextResponse.json({ error: 'Intervalul selectat este blocat pentru rezervări.' }, { status: 409 })
    }

    if (startAtActuallyChanged && !(await isWithinWorkingHours(businessId, owned.practitionerId, newStart, newEnd))) {
      return NextResponse.json({ error: 'Intervalul este în afara programului de lucru sau se suprapune peste o pauză.' }, { status: 409 })
    }

    if (startAtActuallyChanged && await hasActiveBookingConflict(businessId, owned.practitionerId, newStart, newEnd, id, assignedRoom)) {
      return NextResponse.json({ error: 'Intervalul se suprapune cu o altă programare.' }, { status: 409 })
    }

    parsed.data.endAt = newEnd.toISOString()
  }

  if (becomesActive) {
    const activeStart = parsed.data.startAt ? new Date(parsed.data.startAt) : owned.startAt
    const activeEnd = parsed.data.endAt ? new Date(parsed.data.endAt) : owned.endAt
    if (await hasActiveBookingConflict(businessId, owned.practitionerId, activeStart, activeEnd, id, assignedRoom)) {
      return NextResponse.json({ error: 'Programarea nu poate fi reactivată: intervalul este deja ocupat.' }, { status: 409 })
    }
    if (await isIntervalBlocked(businessId, activeStart, activeEnd) || !(await isWithinWorkingHours(businessId, owned.practitionerId, activeStart, activeEnd))) {
      return NextResponse.json({ error: 'Programarea nu poate fi reactivată în afara programului, într-o pauză sau într-un interval blocat.' }, { status: 409 })
    }
  }

  const data: Record<string, any> = { ...parsed.data }
  if (serviceRoom && !owned.resourceId && (startAtActuallyChanged || becomesActive)) {
    const room = await prisma.resource.findFirst({ where: { id: serviceRoom, businessId }, select: { id: true } })
    if (!room) return NextResponse.json({ error: 'Sala nu mai este disponibilă.' }, { status: 409 })
    data.resourceId = room.id
  }
  data.googleCalendarSyncedAt = null
  if (data.startAt) data.startAt = new Date(data.startAt)
  if (data.endAt) data.endAt = new Date(data.endAt)

  // Confirmarea clientului se referă doar la intervalul pentru care a fost cerută.
  // Păstrăm istoricul SMS și limitele de expediere ale programării.
  if (startAtActuallyChanged || becomesActive) {
    Object.assign(data, {
      customerConfirmed: null,
      confirmationRequestSent: false,
      confirmationRequestToken: null,
      confirmationSeenByAdmin: true,
      unconfirmedAlertSent: false,
      reminder24hSent: false,
      reminder1hSent: false,
    })
  }

  const change = {
    where: {
      id, businessId, startAt: owned.startAt, endAt: owned.endAt, status: owned.status,
      customerConfirmed: owned.customerConfirmed,
      confirmationRequestSent: owned.confirmationRequestSent,
      confirmationRequestToken: owned.confirmationRequestToken,
    },
    data,
  }
  const updated = owned.business.category === 'CLINICA' && (startAtActuallyChanged || becomesActive)
    ? await prisma.$transaction(async tx => {
        const result = await tx.booking.updateMany(change)
        if (result.count) {
          await tx.cnasRequest.updateMany({
            where: { businessId, bookingId: id, status: { not: 'REQUESTED' } },
            data: { status: 'REQUESTED', reviewedAt: null, reviewedBy: null },
          })
        }
        return result
      })
    : await prisma.booking.updateMany(change)
  if (updated.count !== 1) {
    return NextResponse.json({ error: 'Programarea s-a modificat între timp. Reîncarcă înainte de a salva.' }, { status: 409 })
  }
  await syncBookingToGoogle(id).catch((error) => console.error('[google-calendar] sync update:', error))
  return NextResponse.json({ success: true })
  } catch (error) {
    if (isBookingConflict(error)) return NextResponse.json({ error: 'Intervalul tocmai a fost ocupat. Alege altă oră.' }, { status: 409 })
    throw error
  }
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const { id } = await params
  const businessId = (session as any).businessId
  const owned = await assertOwnership(id, businessId)
  if (!owned) return NextResponse.json({ error: 'not found' }, { status: 404 })

  // nu ștergem definitiv — anulăm, ca istoricul/statisticile să rămână corecte
  await prisma.booking.update({ where: { id }, data: { status: 'CANCELLED', googleCalendarSyncedAt: null } })
  await syncBookingToGoogle(id).catch((error) => console.error('[google-calendar] sync cancel:', error))
  return NextResponse.json({ success: true })
}
