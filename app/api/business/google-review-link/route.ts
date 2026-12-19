import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/business-auth'
import { googleReviewUrl, validPlaceId } from '@/lib/google-place-links'

// Accepts a Google Place ID, or a Google link that contains one
// (?placeid=..., place_id:..., !1s...), and saves it on the business.
function placeIdFrom(input: string): string | null {
  const value = input.trim()
  if (!value) return null
  const direct = validPlaceId(value)
  if (direct) return direct
  try {
    const url = new URL(value)
    const param = url.searchParams.get('placeid') ?? url.searchParams.get('place_id')
    if (param) return validPlaceId(param)
    const query = url.searchParams.get('q') ?? ''
    const fromQuery = /place_id:([A-Za-z0-9_-]+)/.exec(query)?.[1]
    if (fromQuery) return validPlaceId(fromQuery)
  } catch {
    return null
  }
  return null
}

export async function PATCH(req: NextRequest) {
  const session = await auth()
  const actor = session as any
  const businessId = actor?.businessId
  if (!businessId) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  if (!actor.isSuperAdmin && actor.role !== 'OWNER') return NextResponse.json({ error: 'Doar proprietarul poate schimba linkul de recenzii.' }, { status: 403 })
  if (req.headers.get('origin') !== req.nextUrl.origin) return NextResponse.json({ error: 'invalid origin' }, { status: 403 })

  const body = await req.json().catch(() => null) as { value?: unknown } | null
  const raw = typeof body?.value === 'string' ? body.value.slice(0, 600) : ''
  if (!raw.trim()) {
    await prisma.business.update({ where: { id: businessId }, data: { googlePlaceId: null } })
    return NextResponse.json({ success: true, reviewUrl: null })
  }
  const placeId = placeIdFrom(raw)
  if (!placeId) return NextResponse.json({ error: 'Nu am găsit un Place ID în textul introdus. Lipește Place ID-ul sau linkul „Cere recenzii” din Google Business Profile.' }, { status: 400 })
  await prisma.business.update({ where: { id: businessId }, data: { googlePlaceId: placeId } })
  return NextResponse.json({ success: true, reviewUrl: googleReviewUrl(placeId) })
}
