import { createHash, timingSafeEqual } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { signalTag } from '@/lib/signal-campaign'

export const dynamic = 'force-dynamic'

// Only the digest of a random, BookEasy-specific 256-bit bearer is deployed.
const digest = '00c97d85919594dcb49b5bb479b4b87299d980216253439d38dafd3bcf28004e'
const response = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })

function authorized(header: string | null) {
  const token = /^Bearer ([0-9a-f]{64})$/.exec(header || '')?.[1]
  if (!token || !/^[0-9a-f]{64}$/.test(digest)) return false
  return timingSafeEqual(createHash('sha256').update(token).digest(), Buffer.from(digest, 'hex'))
}

function instant(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/.test(value)) return NaN
  const ms = Date.parse(value)
  return Number.isFinite(ms) && new Date(ms).toISOString() === value.replace(/(\d{2}:\d{2}:\d{2})Z$/, '$1.000Z') ? ms : NaN
}

type Row = { tag: string | null; confirmed: number; pending: number }

export async function GET(req: Request) {
  if (!authorized(req.headers.get('authorization'))) return response({ error: 'Unauthorized' }, 401)
  const query = new URL(req.url).searchParams
  const from = query.get('from') ?? ''
  const until = query.get('until') ?? ''
  const duration = instant(until) - instant(from)
  if (query.size !== 2 || !(duration > 0 && duration <= 367 * 86400000)) return response({ error: 'Invalid interval' }, 400)
  try {
    // Platform-level WEB activity only. No client, booking or merchant identifiers leave BookEasy.
    // Read the current status so a cancellation or a reschedule cannot count twice.
    const groups = await prisma.$queryRaw<Row[]>`
      SELECT b."signalCampaign" AS tag,
             (COUNT(*) FILTER (WHERE b.status IN ('CONFIRMED', 'COMPLETED')))::int AS confirmed,
             (COUNT(*) FILTER (WHERE b.status = 'PENDING'))::int AS pending
      FROM "Booking" b
      JOIN "Business" shop ON shop.id = b."businessId"
      WHERE b."createdAt" >= (${from}::timestamptz AT TIME ZONE 'UTC')
        AND b."createdAt" < (${until}::timestamptz AT TIME ZONE 'UTC')
        AND b.channel = 'WEB' AND b.status IN ('CONFIRMED', 'COMPLETED', 'PENDING')
        AND b.notes IS DISTINCT FROM 'DEMO_SEED'
        AND shop.slug !~* '(^|[-_])(demo|test)([-_]|$)'
      GROUP BY b."signalCampaign" ORDER BY b."signalCampaign"
    `
    const totals = new Map<string | null, Row>()
    for (const group of groups) {
      const tag = signalTag(group.tag)
      const row = totals.get(tag) ?? { tag, confirmed: 0, pending: 0 }
      row.confirmed += group.confirmed
      row.pending += group.pending
      totals.set(tag, row)
    }
    return response({ version: 1, source: 'bookeasy', from, until, rows: [...totals.values()] })
  } catch {
    return response({ error: 'Report unavailable' }, 503)
  }
}
