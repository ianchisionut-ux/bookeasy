import { isAccommodationCategory } from './business-categories'

// Next free times for the Descoperă cards and the "Când" filter.
//
// The page shows a preview, not a booking: the booking form re-checks the exact
// time with lib/availability.ts before anything is saved. So this file trades the
// minute-exact daylight-saving handling of combineDateAndTime for speed: one UTC
// offset per calendar day, a handful of queries for ALL businesses together and
// an early stop as soon as a day has its first free time. That keeps the CPU per
// request tiny on Cloudflare Workers.

// Kept free of database imports so it can be tested on its own. These two
// mirror requiresPublicPractitioner (public-booking-rules) and venueServiceId (venue-services).
const requiresPublicPractitioner = (business: { category: string; teamSize: number }) =>
  business.teamSize > 1 && business.category !== 'FITNESS' && business.category !== 'EVENT_VENUE'
const venueServiceId = (resourceId: string) => `venue-service-${resourceId}`

export const DISCOVER_DAYS = 7
const PREVIEW_TIMES = 3

export type DiscoverBusinessInput = {
  id: string
  slug: string
  category: string
  teamSize: number
  slotIntervalMinutes: number | null
  minLeadTimeMinutes: number | null
  break1Start: string | null
  break1End: string | null
  break2Start: string | null
  break2End: string | null
  break3Start: string | null
  break3End: string | null
}
export type DiscoverRows = {
  businesses: DiscoverBusinessInput[]
  workingHours: { businessId: string; weekday: number; startTime: string; endTime: string }[]
  services: { id: string; businessId: string; durationMin: number | null; type: string }[]
  resources: { id: string; businessId: string }[]
  bookings: { businessId: string; startAt: Date; endAt: Date; resourceId: string | null; serviceId: string | null }[]
  blocked: { businessId: string; startAt: Date; endAt: Date }[]
}

export type DiscoverAvailability = {
  // First free times (ISO) on the first day that has any, for the card buttons.
  times: string[]
  // Service the times were computed for, so a click lands on the right offer.
  serviceId: string
  // Bucharest calendar days (YYYY-MM-DD) in the window with at least one free time.
  days: string[]
}

const dayFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function bucharestParts(instant: Date) {
  const parts = dayFormatter.formatToParts(instant)
  const value = (type: string) => Number(parts.find((item) => item.type === type)?.value)
  return { year: value('year'), month: value('month'), day: value('day'), hour: value('hour'), minute: value('minute') }
}

// Minutes Bucharest is ahead of UTC on a calendar day, measured at noon UTC.
function dayOffsetMinutes(dateKey: string, cache: Map<string, number>) {
  const cached = cache.get(dateKey)
  if (cached !== undefined) return cached
  const noon = new Date(`${dateKey}T12:00:00Z`)
  const local = bucharestParts(noon)
  const offset = (Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute) - noon.getTime()) / 60000
  cache.set(dateKey, offset)
  return offset
}

function localToUtc(dateKey: string, time: string, cache: Map<string, number>) {
  const [hour, minute] = time.split(':').map(Number)
  const [year, month, day] = dateKey.split('-').map(Number)
  return Date.UTC(year, month - 1, day, hour, minute) - dayOffsetMinutes(dateKey, cache) * 60000
}

function addDays(dateKey: string, days: number) {
  const date = new Date(`${dateKey}T00:00:00Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function bucharestTodayKey(now: Date) {
  const local = bucharestParts(now)
  return `${local.year}-${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`
}

export function discoverWindow(now: Date) {
  const today = bucharestTodayKey(now)
  return { today, start: new Date(`${today}T00:00:00Z`).getTime() - 4 * 3600000, end: new Date(`${addDays(today, DISCOVER_DAYS)}T00:00:00Z`).getTime() + 4 * 3600000 }
}

type Interval = { start: number; end: number }
const overlaps = (start: number, end: number, other: Interval) => start < other.end && other.start < end

function groupBy<T extends { businessId: string }>(rows: T[]) {
  const map = new Map<string, T[]>()
  for (const row of rows) {
    const list = map.get(row.businessId)
    if (list) list.push(row)
    else map.set(row.businessId, [row])
  }
  return map
}

export function computeDiscoverAvailability(rows: DiscoverRows, now: Date): Record<string, DiscoverAvailability> {
  const offsets = new Map<string, number>()
  const { today } = discoverWindow(now)
  const hoursBy = groupBy(rows.workingHours)
  const servicesBy = groupBy(rows.services)
  const resourcesBy = groupBy(rows.resources)
  const bookingsBy = groupBy(rows.bookings)
  const blockedBy = groupBy(rows.blocked)
  const result: Record<string, DiscoverAvailability> = {}

  for (const business of rows.businesses) {
    // Legacy hourly rows say nothing about overnight availability.
    if (isAccommodationCategory(business.category)) continue
    const venue = business.category === 'EVENT_VENUE'
    // Teams pick a person first, so one shared list of times would be wrong.
    if (!venue && requiresPublicPractitioner(business)) continue
    const hours = hoursBy.get(business.id) ?? []
    if (hours.length === 0) continue

    const services = (servicesBy.get(business.id) ?? []).filter((service) => service.type === (venue ? 'VENUE_RENTAL' : 'APPOINTMENT'))
    const resources = venue
      ? (resourcesBy.get(business.id) ?? []).filter((resource) => services.some((service) => service.id === venueServiceId(resource.id)))
      : []
    if (services.length === 0 || (venue && resources.length === 0)) continue

    // Appointment businesses: the shortest offer shows the most real openings.
    const durations = services.map((service) => service.durationMin).filter((value): value is number => typeof value === 'number' && value > 0)
    const shortest = venue ? null : services.reduce((best, service) => ((service.durationMin ?? 30) < (best.durationMin ?? 30) ? service : best))
    const duration = venue ? 60 : shortest?.durationMin ?? 30
    const automaticStep = Math.max(5, Math.min(durations.length ? Math.min(...durations) : 30, 180))
    const step = venue ? 60 : business.slotIntervalMinutes ?? automaticStep
    const earliest = now.getTime() + (business.minLeadTimeMinutes ?? 120) * 60000

    const bookings = (bookingsBy.get(business.id) ?? []).map((item) => ({ start: item.startAt.getTime(), end: item.endAt.getTime(), resourceId: item.resourceId, serviceId: item.serviceId }))
    const blocked = (blockedBy.get(business.id) ?? []).map((item) => ({ start: item.startAt.getTime(), end: item.endAt.getTime() }))
    const breakTimes = [[business.break1Start, business.break1End], [business.break2Start, business.break2End], [business.break3Start, business.break3End]]
      .filter((pair): pair is [string, string] => Boolean(pair[0] && pair[1]))

    // Returns the service that can take this hour, or null when nothing is free.
    // A venue is free when any of its rooms is free, so the room is part of the answer.
    const freeService = (start: number, end: number): string | null => {
      if (start < earliest || blocked.some((item) => overlaps(start, end, item))) return null
      if (!venue) return bookings.some((item) => overlaps(start, end, item)) ? null : shortest!.id
      const room = resources.find((resource) => !bookings.some((item) =>
        (item.resourceId === resource.id || (item.resourceId === null && item.serviceId === venueServiceId(resource.id))) && overlaps(start, end, item)))
      return room ? venueServiceId(room.id) : null
    }

    const days: string[] = []
    let times: string[] = []
    let serviceId = ''
    for (let index = 0; index < DISCOVER_DAYS; index++) {
      const dateKey = addDays(today, index)
      const weekday = new Date(`${dateKey}T00:00:00Z`).getUTCDay()
      const breaks = breakTimes.map(([from, to]) => ({ start: localToUtc(dateKey, from, offsets), end: localToUtc(dateKey, to, offsets) }))
      const wanted = times.length === 0 ? PREVIEW_TIMES : 1
      const found: { time: string; serviceId: string }[] = []
      for (const range of hours) {
        if (range.weekday !== weekday) continue
        const rangeEnd = localToUtc(dateKey, range.endTime, offsets)
        for (let cursor = localToUtc(dateKey, range.startTime, offsets); cursor + duration * 60000 <= rangeEnd && found.length < wanted; cursor += step * 60000) {
          const end = cursor + duration * 60000
          if (breaks.some((item) => overlaps(cursor, end, item))) continue
          const service = freeService(cursor, end)
          // Venue times must all belong to the same room, the one the link opens.
          if (service && (!venue || found.length === 0 || found[0].serviceId === service)) found.push({ time: new Date(cursor).toISOString(), serviceId: service })
        }
      }
      if (found.length === 0) continue
      days.push(dateKey)
      if (times.length === 0) {
        found.sort((left, right) => left.time.localeCompare(right.time))
        times = found.slice(0, PREVIEW_TIMES).map((item) => item.time)
        serviceId = found[0].serviceId
      }
    }

    if (days.length > 0) result[business.slug] = { times, days, serviceId }
  }
  return result
}
