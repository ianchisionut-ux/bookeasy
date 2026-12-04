import { NextRequest, NextResponse } from 'next/server'
import { adminAction } from '@/lib/admin-action'
import { syncSentBusinessInvitations } from '@/lib/business-invitation-history'

export async function POST(req: NextRequest) {
  const denied = await adminAction(req, true)
  if (denied) return denied

  try {
    const result = await syncSentBusinessInvitations()
    return NextResponse.json({ ok: true, result }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (error) {
    console.error('[email] Sincronizarea invitațiilor a eșuat:', error)
    return NextResponse.json({ error: 'Sincronizarea invitațiilor a eșuat. Reîncearcă mai târziu.' }, { status: 503 })
  }
}
