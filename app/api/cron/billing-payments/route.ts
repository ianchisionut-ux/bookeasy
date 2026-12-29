import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'

export async function GET(req: NextRequest) {
  if (!isAuthorizedCronRequest(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  // Retain the authenticated endpoint as a safe no-op for outdated schedules.
  // The actual payment-return reconciliation is intentionally unchanged.
  return NextResponse.json({ checked: 0, confirmed: 0, declined: 0, disabled: true })
}
