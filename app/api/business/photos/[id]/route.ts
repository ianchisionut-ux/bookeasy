import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/business-auth'
import { deleteR2File } from '@/lib/r2-storage'
import { normalizeHeroImagePosition, serializeHeroImagePosition } from '@/lib/hero-image-position'

// Saves how the cover photo is framed (focal point + zoom). Only `hero` is supported.
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const businessId = (session as any).businessId
  const { id } = await params
  if (!businessId || id !== 'hero') return NextResponse.json({ error: 'not found' }, { status: 404 })

  const body = await req.json().catch(() => null) as { x?: unknown; y?: unknown; zoom?: unknown } | null
  if (!body || [body.x, body.y, body.zoom].some((value) => typeof value !== 'number' || !Number.isFinite(value))) {
    return NextResponse.json({ error: 'Poziție invalidă.' }, { status: 400 })
  }

  const business = await prisma.business.findUnique({ where: { id: businessId }, select: { heroImageUrl: true } })
  if (!business?.heroImageUrl) return NextResponse.json({ error: 'Nu există poză de copertă.' }, { status: 404 })

  const heroImagePosition = serializeHeroImagePosition(normalizeHeroImagePosition({ x: body.x as number, y: body.y as number, zoom: body.zoom as number }))
  await prisma.business.update({ where: { id: businessId }, data: { heroImagePosition } })
  return NextResponse.json({ success: true, heroImagePosition })
}

export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const businessId = (session as any).businessId
  const { id } = await params

  if (id === 'hero') {
    const business = await prisma.business.findUnique({ where: { id: businessId } })
    if (business?.heroImageUrl) {
      try {
        await deleteR2File(business.heroImageUrl)
      } catch {
        return NextResponse.json({ error: 'Fotografia nu a putut fi ștearsă. Încearcă din nou.' }, { status: 503 })
      }
      await prisma.business.update({ where: { id: businessId }, data: { heroImageUrl: null, heroImagePosition: null } })
    }
    return NextResponse.json({ success: true })
  }

  const photo = await prisma.businessPhoto.findUnique({ where: { id } })
  if (!photo || photo.businessId !== businessId) {
    return NextResponse.json({ error: 'not found' }, { status: 404 })
  }

  try {
    await deleteR2File(photo.url)
  } catch {
    return NextResponse.json({ error: 'Fotografia nu a putut fi ștearsă. Încearcă din nou.' }, { status: 503 })
  }
  await prisma.businessPhoto.delete({ where: { id } })

  return NextResponse.json({ success: true })
}
