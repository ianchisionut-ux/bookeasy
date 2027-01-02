import { z } from 'zod'
import { MAX_ROOM_GUESTS, validRoomRate } from './room-catalog'

export const stayDay = z.string().regex(/^[1-9]\d{3}-\d\d-\d\d$/).refine(day => {
  const ms = Date.parse(day)
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day
})
export function nights(from: string, to: string) {
  return (Date.parse(to) - Date.parse(from)) / 86400000
}
export function fits(rate: number, days: number, paid: number) {
  return Math.round(100 * paid) <= Math.round(100 * rate) * days
}
const id = z.string().min(1).max(128)
const version = z.number().int().positive().max(2147483646)
const paid = z.number().min(0).max(365000000).refine(n => Number(n.toFixed(2)) === n)
const windowInput = z.object({ roomId: id, arrival: stayDay, departure: stayDay })
const customer = windowInput.extend({
  guest: z.string().trim().min(2).max(100).refine(s => /[\p{L}]/u.test(s) && !/[\p{Cc}\p{Cf}]/u.test(s)),
  guests: z.number().int().min(1).max(MAX_ROOM_GUESTS),
  phone: z.string().trim().max(32).refine(s => !s || (/^\+?[\d ().-]+$/.test(s) && /^\d{7,15}$/.test(s.replace(/\D/g, '')))).nullish(),
  rate: z.number().refine(validRoomRate),
  paid,
})
export const newStay = z.discriminatedUnion('status', [
  customer.extend({ status: z.literal('CONFIRMED') }).strict(),
  windowInput.extend({ status: z.literal('BLOCKED') }).strip(),
])
export const changedStay = z.union([
  customer.extend({ id, version }).strict(),
  z.object({ id, version, status: z.enum(['CANCELLED', 'CHECKED_IN', 'CHECKED_OUT']).optional(), paid: paid.optional() })
    .strict().refine(v => !!v.status || v.paid != null),
])
export function canChangeStatus(previous: { status: string; arrival: string; departure: string }, next: string | undefined, today: string) {
  if (!next) return ['CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT'].includes(previous.status)
  if (next === 'CANCELLED') return ['CONFIRMED', 'BLOCKED'].includes(previous.status)
  if (next === 'CHECKED_IN') return previous.status === 'CONFIRMED' && previous.arrival <= today && today < previous.departure
  return next === 'CHECKED_OUT' && previous.status === 'CHECKED_IN'
}
