import { createHash } from 'crypto'
import { isIP } from 'node:net'
import { prisma } from './prisma'

// Atomic counters shared across serverless instances; hashed keys contain no PII.
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<{ allowed: boolean; remaining: number }> {
  const bucketKey = createHash('sha256').update(key).digest('hex')
  try {
    const rows = await prisma.$queryRaw<{ count: number }[]>`
      INSERT INTO "RateLimitBucket" ("key", "count", "resetAt")
      VALUES (${bucketKey}, 1, clock_timestamp() + ${windowMs} * interval '1 millisecond')
      ON CONFLICT ("key") DO UPDATE SET
        "count" = CASE WHEN "RateLimitBucket"."resetAt" <= clock_timestamp() THEN 1 ELSE LEAST("RateLimitBucket"."count" + 1, ${limit + 1}) END,
        "resetAt" = CASE WHEN "RateLimitBucket"."resetAt" <= clock_timestamp() THEN clock_timestamp() + ${windowMs} * interval '1 millisecond' ELSE "RateLimitBucket"."resetAt" END
      RETURNING "count"
    `
    const count = rows[0]?.count ?? limit + 1
    return { allowed: count <= limit, remaining: Math.max(0, limit - count) }
  } catch {
    console.error('[rate-limit] Shared counter unavailable')
    return { allowed: false, remaining: 0 }
  }
}

// Keep the table bounded without deleting a bucket that could still be used by
// an in-flight request. The account-cleanup cron runs this in small batches.
export async function cleanupExpiredRateLimitBuckets(batchSize = 500, maxBatches = 20): Promise<number> {
  let deleted = 0
  for (let batch = 0; batch < maxBatches; batch++) {
    const count = await prisma.$executeRaw`
      DELETE FROM "RateLimitBucket"
      WHERE "resetAt" < clock_timestamp() - interval '1 day'
        AND "key" IN (
          SELECT "key" FROM "RateLimitBucket"
          WHERE "resetAt" < clock_timestamp() - interval '1 day'
          ORDER BY "resetAt"
          LIMIT ${batchSize}
        )
    `
    deleted += count
    if (count < batchSize) break
  }
  if (deleted === batchSize * maxBatches) console.warn('[rate-limit] Cleanup reached batch limit; more expired buckets may remain')
  return deleted
}

export function getClientIp(req: Request): string {
  // Cloudflare sets this at the edge for direct visitor requests. A client may
  // supply X-Forwarded-For, so it must not take precedence in production.
  const edgeIp = req.headers.get('cf-connecting-ip')?.trim()
  if (edgeIp && isIP(edgeIp)) return edgeIp.toLowerCase()

  if (process.env.NODE_ENV === 'development' || process.env.NODE_ENV === 'test') {
    // Next.js development and local tests are not behind Cloudflare.
    const localIp = [req.headers.get('x-real-ip'), req.headers.get('x-forwarded-for')?.split(',')[0]]
      .map(value => value?.trim())
      .find(value => value && isIP(value))
    if (localIp) return localIp.toLowerCase()
    return '127.0.0.1'
  }

  console.error('[rate-limit] Trusted Cloudflare client IP missing')
  throw new Error('Trusted client IP unavailable')
}
