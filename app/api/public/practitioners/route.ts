import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(req: NextRequest) {
  const businessId = req.nextUrl.searchParams.get('businessId')
  const serviceId = req.nextUrl.searchParams.get('serviceId')
  if (!businessId || !serviceId) return NextResponse.json({ error: 'Parametri lipsă' }, { status: 400 })

  const business = await prisma.business.findFirst({ where: { id: businessId, publicListed: true, accountActive: true }, select: { id: true } })
  if (!business) return NextResponse.json({ error: 'not found' }, { status: 404 })

  const service = await prisma.service.findFirst({
    where: { id: serviceId, businessId, active: true, type: 'APPOINTMENT' },
    select: { _count: { select: { practitioners: true } } },
  })
  if (!service) return NextResponse.json({ error: 'not found' }, { status: 404 })

  // An assignment to an inactive person still restricts the service.
  const practitioners = await prisma.practitioner.findMany({
    where: {
      businessId,
      active: true,
      ...(service._count.practitioners > 0 ? { services: { some: { serviceId } } } : {}),
    },
    select: { id: true, name: true, specialization: true },
  })
  return NextResponse.json({ practitioners })
}
