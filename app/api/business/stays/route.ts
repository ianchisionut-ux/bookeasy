import { NextRequest, NextResponse } from 'next/server'
import { Prisma } from '@prisma/client'
import { auth } from '@/lib/business-auth'
import { isAccommodationCategory } from '@/lib/business-categories'
import { mayTakeBooking } from '@/lib/dpa-status'
import { prisma } from '@/lib/prisma'
import { bucharestDateKey } from '@/lib/public-booking-dates'
import { canManageRooms, type RoomSession } from '@/lib/room-catalog'
import { canChangeStatus, changedStay, fits, newStay, nights, stayDay } from '@/lib/stay-rules'

const json = (body: object, status = 200) =>
  NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
const fail = (error: string, errorEn: string, code = 400) => json({ error, errorEn }, code)
const denied = () => fail('Acces restricționat.', 'Access denied.', 403)
const stale = () => fail('Datele s-au schimbat. Actualizează recepția.', 'Details changed. Refresh the front desk.', 409)
const invalid = () => fail('Verifică datele sejurului, tariful și suma încasată.', 'Check the stay, rate and amount collected.')
const agreement = () => fail('Validează acordul de prelucrare înainte de a adăuga sejururi.', 'Validate the data agreement before adding stays.', 403)
type Host = RoomSession & { businessId: string; userId: string }
async function host() {
  const who = await auth() as RoomSession | null
  return canManageRooms(who) ? who as Host : null
}
async function authorized(tx: Prisma.TransactionClient, who: Host, lock: boolean) {
  // Room edits and all stay writes acquire the same business row first. The overlap
  // check below is a fresh statement under READ COMMITTED, after taking this lock.
  const [business] = await tx.$queryRaw<{ category: string }[]>`
    SELECT b.category::text FROM "Business" b JOIN "User" u ON u.id = ${who.userId}
    WHERE b.id = ${who.businessId} AND b."accountActive" AND u.role::text = ${who.role}
      AND (u.role::text = 'SUPER_ADMIN' OR u."businessId" = b.id)
    ${lock ? Prisma.sql`FOR UPDATE OF b` : Prisma.empty}`
  return !!business && isAccommodationCategory(business.category)
}

export async function GET(req: NextRequest) {
  const who = await host()
  if (!who || !await authorized(prisma, who, false)) return denied()
  const a = stayDay.safeParse(req.nextUrl.searchParams.get('from'))
  const b = stayDay.safeParse(req.nextUrl.searchParams.get('to'))
  if (!a.success || !b.success || nights(a.data, b.data) < 1 || nights(a.data, b.data) > 62) return invalid()
  const businessId = who.businessId
  const today = bucharestDateKey()
  const [canBook, resources, stays] = await Promise.all([
    mayTakeBooking(businessId),
    prisma.resource.findMany({ where: { businessId }, orderBy: { name: 'asc' }, select: { id: true, name: true, capacity: true, basePrice: true } }),
    prisma.$queryRaw<unknown[]>`
      SELECT id, "roomId", "arrival"::text, "departure"::text, guest, phone, guests,
             rate::float8, paid::float8, status, version
      FROM "HotelStay" WHERE "businessId" = ${businessId}
        AND "arrival" < ${b.data}::date AND ("departure" >= ${a.data}::date
          OR (${a.data <= today && today < b.data}::boolean AND status = 'CHECKED_IN'))
      ORDER BY "arrival", "id"`,
  ])
  const rooms = resources.map(r => ({ id: r.id, name: r.name, capacity: r.capacity ?? 0, rate: Number(r.basePrice) }))
  return json({ today, canBook, rooms, stays })
}

type RecordState = { status: string; version: number; arrival: string; departure: string; rate: number; paid: number; roomId: string }
async function write(req: NextRequest, edit: boolean) {
  if (req.headers.get('origin') !== req.nextUrl.origin || !req.headers.get('content-type')?.startsWith('application/json')) return denied()
  const who = await host()
  if (!who) return denied()
  const body = await req.json().catch(() => null)
  const parsed = edit ? changedStay.safeParse(body) : newStay.safeParse(body)
  if (!parsed.success) return invalid()
  const input = parsed.data
  const businessId = who.businessId
  if ('guest' in input && !await mayTakeBooking(businessId)) return agreement()
  const today = bucharestDateKey()

  return prisma.$transaction(async tx => {
    if (!await authorized(tx, who, true)) return denied()
    const id = 'id' in input ? input.id : crypto.randomUUID()
    if ('id' in input) {
      const [old] = await tx.$queryRaw<RecordState[]>`
        SELECT status, version, arrival::text, departure::text, rate::float8, paid::float8, "roomId"
        FROM "HotelStay" WHERE id = ${id} AND "businessId" = ${businessId} FOR UPDATE`
      if (!old || old.version !== input.version) return stale()
      if (!('roomId' in input)) {
        if (!canChangeStatus(old, input.status, today)) return stale()
        const amount = input.paid ?? old.paid
        if (!fits(old.rate, nights(old.arrival, old.departure), amount)) return invalid()
        if (input.status === 'CHECKED_IN') {
          const busy = await tx.$queryRaw<{id:string}[]>`
            SELECT id FROM "HotelStay" WHERE "businessId" = ${businessId} AND "roomId" = ${old.roomId}
              AND status = 'CHECKED_IN' AND id <> ${id} LIMIT 1`
          if (busy.length) return fail('Înregistrează mai întâi plecarea din cameră.', 'Check the previous guest out first.', 409)
        }
        await tx.$executeRaw`UPDATE "HotelStay" SET status = ${input.status ?? old.status},
          paid = ${amount}, version = version + 1, "updatedAt" = CURRENT_TIMESTAMP
          WHERE id = ${id} AND "businessId" = ${businessId}`
        return json({ id })
      }
      if (old.status !== 'CONFIRMED' || old.departure <= today) return stale()
    }
    const { roomId, arrival, departure } = input
    const days = nights(arrival, departure)
    if (arrival < today || days < 1 || days > 365) return invalid()
    const room = await tx.resource.findFirst({ where: { id: roomId, businessId }, select: { capacity: true } })
    if (!room) return stale()
    const booking = 'guest' in input ? input : null
    if (booking && (!room.capacity || booking.guests > room.capacity || !fits(booking.rate, days, booking.paid))) return invalid()
    // Stays occupy [arrival, departure). Adjacent checkout/check-in is intentional.
    const collision = await tx.$queryRaw<{id: string}[]>`
      SELECT id FROM "HotelStay" WHERE "businessId" = ${businessId} AND "roomId" = ${roomId}
        AND id <> ${id} AND status IN ('CONFIRMED','CHECKED_IN','BLOCKED')
        AND arrival < ${departure}::date AND departure > ${arrival}::date LIMIT 1`
    if (collision.length) return fail('Camera este ocupată sau blocată în acest interval.', 'The room is booked or blocked for these nights.', 409)
    const phone = booking?.phone || null
    if ('id' in input) {
      await tx.$executeRaw`UPDATE "HotelStay" SET "roomId" = ${roomId}, arrival = ${arrival}::date,
        departure = ${departure}::date, guest = ${input.guest}, phone = ${phone}, guests = ${input.guests},
        rate = ${input.rate}, paid = ${input.paid}, version = version + 1, "updatedAt" = CURRENT_TIMESTAMP
        WHERE id = ${id} AND "businessId" = ${businessId}`
    } else {
      await tx.$executeRaw`INSERT INTO "HotelStay" (id, "businessId", "roomId", arrival, departure, guest, phone, guests, rate, paid, status)
        VALUES (${id}, ${businessId}, ${roomId}, ${arrival}::date, ${departure}::date, ${booking?.guest ?? ''}, ${phone},
        ${booking?.guests ?? 0}, ${booking?.rate ?? 0}, ${booking?.paid ?? 0}, ${input.status})`
    }
    return json({ id }, edit ? 200 : 201)
  }, { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted })
}

export async function POST(req: NextRequest) { return write(req, false) }
export async function PATCH(req: NextRequest) { return write(req, true) }
