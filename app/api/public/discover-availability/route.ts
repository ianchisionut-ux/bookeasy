import { getDpaStates } from '@/lib/dpa-status'
import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { publicMarketplaceWhere } from '@/lib/public-marketplace'
import { computeDiscoverAvailability, discoverWindow, type DiscoverAvailability } from '@/lib/discover-availability'

export const dynamic = 'force-dynamic'

// Free times change slowly compared to page views. One computation serves every
// visitor for two minutes: first from this isolate's memory, then from the
// Cloudflare edge cache, and only then from the database.
const TTL_SECONDS = 120
const CACHE_KEY = 'https://www.bookeasy.ro/__cache/discover-availability-v4'
let memory: { at: number; body: string } | null = null

type EdgeCache = { match(key: string): Promise<Response | undefined>; put(key: string, response: Response): Promise<void> }
function edgeCache(): EdgeCache | null {
  const store = (globalThis as { caches?: { default?: EdgeCache } }).caches
  return store?.default ?? null
}

function respond(body: string) {
  return new NextResponse(body, {
    headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=60, s-maxage=${TTL_SECONDS}` },
  })
}

async function compute(): Promise<{ businesses: Record<string, DiscoverAvailability>; bookable: string[] }> {
  const now = new Date()
  const window = discoverWindow(now)
  const listed = await prisma.business.findMany({
    where: publicMarketplaceWhere,
    select: {
      id: true, slug: true, category: true, teamSize: true, slotIntervalMinutes: true, minLeadTimeMinutes: true,
      break1Start: true, break1End: true, break2Start: true, break2End: true, break3Start: true, break3End: true,
    },
  })
  const agreements = await getDpaStates(listed.map(b => b.id))
  const businesses = listed.filter(b => agreements.get(b.id)?.bookingAllowed)
  if (businesses.length === 0) return { businesses: {}, bookable: [] }
  const businessId = { in: businesses.map((business) => business.id) }
  const range = { startAt: { lt: new Date(window.end) }, endAt: { gt: new Date(window.start) } }
  const [workingHours, services, resources, bookings, blocked] = await Promise.all([
    prisma.workingHours.findMany({ where: { businessId }, select: { businessId: true, weekday: true, startTime: true, endTime: true } }),
    prisma.service.findMany({ where: { businessId, active: true }, select: { id: true, businessId: true, durationMin: true, type: true } }),
    prisma.resource.findMany({ where: { businessId }, select: { id: true, businessId: true } }),
    prisma.booking.findMany({
      where: { businessId, status: { in: ['CONFIRMED', 'PENDING'] }, ...range },
      select: { businessId: true, startAt: true, endAt: true, resourceId: true, serviceId: true },
    }),
    prisma.blockedSlot.findMany({ where: { businessId, ...range }, select: { businessId: true, startAt: true, endAt: true } }),
  ])
  return {
    businesses: computeDiscoverAvailability({ businesses, workingHours, services, resources, bookings, blocked }, now),
    bookable: businesses.map(b => b.slug),
  }
}

export async function GET() {
  const now = Date.now()
  if (memory && now - memory.at < TTL_SECONDS * 1000) return respond(memory.body)

  const cache = edgeCache()
  const cached = await cache?.match(CACHE_KEY).catch(() => undefined)
  if (cached) {
    const body = await cached.text()
    memory = { at: now, body }
    return respond(body)
  }

  try {
    const body = JSON.stringify({ generatedAt: new Date(now).toISOString(), ...await compute() })
    memory = { at: now, body }
    await cache?.put(CACHE_KEY, new Response(body, { headers: { 'Content-Type': 'application/json', 'Cache-Control': `public, max-age=${TTL_SECONDS}` } })).catch(() => undefined)
    return respond(body)
  } catch (error) {
    console.error('discover availability failed', error)
    return NextResponse.json({ businesses: {} }, { status: 503, headers: { 'Cache-Control': 'no-store' } })
  }
}
