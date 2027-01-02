import { NextRequest, NextResponse } from 'next/server'
import { isAuthorizedCronRequest } from '@/lib/cron-auth'
import { canReconcilePlatformIpay } from '@/lib/billing-ipay'
import { reconcileIpayInvoicePayments } from '@/lib/billing-ipay-reconciliation'

export async function GET(req: NextRequest) {
  if (!isAuthorizedCronRequest(req)) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!canReconcilePlatformIpay()) return NextResponse.json({ checked: 0, confirmed: 0, declined: 0, disabled: true })
  return NextResponse.json(await reconcileIpayInvoicePayments(), { headers: { 'Cache-Control': 'no-store' } })
}
