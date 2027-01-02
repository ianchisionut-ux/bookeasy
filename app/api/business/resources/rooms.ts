import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { isAccommodationCategory } from '@/lib/business-categories'
import {
  canManageRooms, MAX_ROOMS, MAX_ROOM_GUESTS, MAX_ROOM_NAME, roomNameKey, validRoomRate, type RoomSession,
} from '@/lib/room-catalog'

const room = z.object({
  name: z.string().max(250).refine(name => !/[\p{Cc}\p{Cf}]/u.test(name))
    .transform(name => name.normalize('NFC').trim().replace(/\s+/gu, ' '))
    .refine(name => name.length <= MAX_ROOM_NAME && /[\p{L}\p{N}]/u.test(name)),
  capacity: z.number().int().min(1).max(MAX_ROOM_GUESTS),
  basePrice: z.number().refine(validRoomRate),
}).strict()
const visibility = z.object({ showServicePrices: z.boolean() }).strict()
const fail = (code: string, status = 400) => NextResponse.json({
  code,
  error: code === 'history'
    ? 'Camera are sejururi sau rezervări în istoric. Păstrează camera și verifică înregistrările în Recepție și cazare.'
    : code,
}, { status })

// Return null only for non-lodging businesses, whose existing venue/service routes
// handle their own data. A room must never create an hourly venue service.
export async function roomMutation(
  req: NextRequest, session: RoomSession | null,
  action: 'create' | 'prices' | 'edit' | 'delete', id?: string,
) {
  const businessId = session?.businessId
  if (!businessId) return fail('unauthorized', 401)
  const [business] = await prisma.$queryRaw<{ category: string }[]>`
    SELECT category::text FROM "Business" WHERE id = ${businessId}`
  if (!business) return fail('missing', 404)
  const expected = req.headers.get('x-bookeasy-rooms')
  if (expected !== null && (expected !== businessId || !isAccommodationCategory(business.category))) return fail('changed', 409)
  if (!isAccommodationCategory(business.category)) return null
  if (!canManageRooms(session) || !session.userId || req.headers.get('origin') !== req.nextUrl.origin) {
    return fail('forbidden', 403)
  }
  const userId = session.userId
  if ((action === 'edit' || action === 'delete') && !id) return fail('missing', 404)
  const body = action === 'delete' ? null : await req.json().catch(() => null)
  const option = visibility.safeParse(body)
  const input = room.safeParse(body)
  if (action === 'prices' ? !option.success : action !== 'delete' && !input.success) return fail('invalid')

  try {
    return await prisma.$transaction(async tx => {
      // Serialize the per-business quota and normalized-name check, including concurrent creates.
      const [locked] = await tx.$queryRaw<{ category: string }[]>`
        SELECT b.category::text FROM "Business" b JOIN "User" u ON u.id = ${userId}
        WHERE b.id = ${businessId} AND b."accountActive" AND u.role::text = ${session.role}
          AND (u.role::text = 'SUPER_ADMIN' OR u."businessId" = b.id)
        FOR UPDATE OF b`
      if (!locked) return fail('forbidden', 403)
      if (!isAccommodationCategory(locked.category)) return fail('changed', 409)
      if (action === 'prices' && option.success) {
        await tx.business.update({ where: { id: businessId }, data: option.data, select: { id: true } })
        return NextResponse.json({ success: true })
      }
      if (action === 'delete' && id) {
        const owned = await tx.resource.findFirst({ where: { id, businessId }, select: { id: true } })
        if (!owned) return fail('missing', 404)
        const history = await tx.booking.findFirst({ where: { resourceId: id }, select: { id: true } })
        if (history) return fail('history', 409)
        const stays = await tx.$queryRaw<{ found: number }[]>`
          SELECT 1 AS found FROM "HotelStay" WHERE "businessId" = ${businessId} AND "roomId" = ${id} LIMIT 1`
        if (stays.length) return fail('history', 409)
        await tx.resource.delete({ where: { id, businessId } })
        return NextResponse.json({ success: true })
      }
      if (!input.success) return fail('invalid')
      const others = await tx.resource.findMany({ where: { businessId }, select: { id: true, name: true, capacity: true } })
      if (action === 'edit' && id) {
        const owned = others.find(r => r.id === id)
        if (!owned) return fail('missing', 404)
        if (owned.capacity === null || input.data.capacity < owned.capacity) {
          const conflicts = await tx.$queryRaw<{ found: number }[]>`
            SELECT 1 AS found FROM "HotelStay"
            WHERE "businessId" = ${businessId} AND "roomId" = ${id} AND "guests" > ${input.data.capacity}
              AND (status = 'CHECKED_IN' OR (status = 'CONFIRMED' AND departure > (now() AT TIME ZONE 'Europe/Bucharest')::date))
            LIMIT 1`
          if (conflicts.length) return fail('capacity', 409)
        }
      }
      if (action === 'create' && others.length >= MAX_ROOMS) return fail('limit', 409)
      const key = roomNameKey(input.data.name)
      if (others.some(r => r.id !== id && roomNameKey(r.name) === key)) return fail('duplicate', 409)
      const resource = id
        ? await tx.resource.update({ where: { id, businessId }, data: input.data })
        : await tx.resource.create({ data: { businessId, ...input.data } })
      return NextResponse.json({ success: true, resource: { ...resource, basePrice: Number(resource.basePrice) } })
    })
  } catch (error) {
    if ((error as { code?: string })?.code === 'P2003') return fail('history', 409)
    if ((error as { code?: string })?.code === 'P2025') return fail('missing', 404)
    throw error
  }
}
