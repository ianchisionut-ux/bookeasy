import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'
import { cleanupDeletedAccountFiles } from '@/lib/account-deletion'
import { cleanupExpiredRateLimitBuckets } from '@/lib/rate-limit'
export const maxDuration = 60
export async function GET(req: NextRequest) {
  if (!isAuthorizedCronRequest(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  const [files, rateLimitBuckets] = await Promise.all([
    cleanupDeletedAccountFiles(),
    cleanupExpiredRateLimitBuckets(),
  ])
  return NextResponse.json({ ...files, rateLimitBuckets })
}
