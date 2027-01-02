import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/business-auth'
import { isAccommodationCategory } from '@/lib/business-categories'
import { z } from 'zod'

const schema = z.object({
  name: z.string().min(1),
  durationMin: z.number().int().min(5).max(1440),
  price: z.number().nullable(),
})

export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const businessId = (session as any).businessId
  const business = await prisma.business.findUnique({ where: { id: businessId }, select: { category: true } })
  if (!business || isAccommodationCategory(business.category)) {
    return NextResponse.json({ error: 'Pentru cazare, adaugă unitățile și tarifele pe noapte din Camere.' }, { status: 409 })
  }
  const body = await req.json()
  const parsed = schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const service = await prisma.service.create({
    data: { businessId, type: 'APPOINTMENT', ...parsed.data },
  })

  return NextResponse.json({ service })
}
