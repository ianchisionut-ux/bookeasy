import { type NextRequest, NextResponse } from 'next/server'
import { validGoogleAnalyticsId } from '@/lib/google-analytics'

export const dynamic = 'force-dynamic'

export function GET(request: NextRequest) {
  const value = process.env.CLOUDFLARE_WEB_ANALYTICS_TOKEN ?? ''
  const token = /^[a-f0-9]{32,64}$/i.test(value) ? value : null
  const hostname = request.nextUrl.hostname
  const measurementId = hostname === 'bookeasy.ro' || hostname === 'www.bookeasy.ro'
    ? validGoogleAnalyticsId(process.env.GOOGLE_ANALYTICS_MEASUREMENT_ID)
    : null
  return NextResponse.json({ token, measurementId }, { headers: { 'Cache-Control': 'no-store' } })
}
