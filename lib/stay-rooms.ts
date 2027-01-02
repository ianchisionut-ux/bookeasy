import { MAX_ROOMS, MAX_ROOM_GUESTS, MAX_ROOM_NAME, validRoomRate } from './room-catalog'

export type StayRoom = {
  title: string
  capacity: number
  nightlyBani: number | null
}

type Resource = {
  name: string
  capacity: number | null
  basePrice: { toString(): string } | null
}

function priceInBani(price: Resource['basePrice']): number | null {
  // Use the canonical decimal string from Prisma. Never round a legacy rate
  // with fractional bani, or use floating point arithmetic for stay totals.
  const raw = price?.toString()
  if (!raw || !/^\d{1,6}(?:\.\d{1,2})?$/.test(raw) || !validRoomRate(Number(raw))) return null
  const [whole, fraction = ''] = raw.split('.')
  return Number(whole) * 100 + Number(fraction.padEnd(2, '0'))
}

// Only this projection crosses the server/client boundary. Room IDs, internal
// rates, bookings and guest details have no role in an availability inquiry.
export function publicStayRooms(resources: Resource[], showServicePrices: boolean): StayRoom[] {
  const rooms: StayRoom[] = []
  for (const resource of resources) {
    const { capacity, name } = resource
    if (capacity === null || !Number.isInteger(capacity) || capacity < 1 || capacity > MAX_ROOM_GUESTS) continue
    if (typeof name !== 'string' || /[\p{Cc}\p{Cf}]/u.test(name)) continue
    const title = name.normalize('NFC').trim().replace(/\s+/gu, ' ')
    if (title.length > MAX_ROOM_NAME || !/[\p{L}\p{N}]/u.test(title)) continue
    rooms.push({ title, capacity, nightlyBani: showServicePrices === true ? priceInBani(resource.basePrice) : null })
    if (rooms.length >= MAX_ROOMS) break
  }
  return rooms
}
