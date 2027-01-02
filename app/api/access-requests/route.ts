import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { sendAccessRequestNotification } from '@/lib/email'
import { withEmailTimeout } from '@/lib/password-tokens'
import { rateLimit, getClientIp } from '@/lib/rate-limit'
import { z } from 'zod'
import { canonicalCity } from '@/lib/romanian-cities'
import { BUSINESS_CATEGORIES } from '@/lib/business-categories'

const schema = z.object({
  name: z.string().trim().min(1).max(120),
  businessName: z.string().trim().min(1).max(180),
  email: z.string().trim().email().max(254),
  phone: z.string().trim().min(6).max(30),
  category: z.enum(BUSINESS_CATEGORIES).optional(),
  message: z.string().max(1000).optional(),
  city: z.string().max(100).transform(canonicalCity).optional(),
  utmCampaign: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/).optional(),
})

export async function POST(req: NextRequest) {
  const ip = getClientIp(req)
  const { allowed } = await rateLimit(`access-request:${ip}`, 3, 60 * 60 * 1000) // 3/oră/IP
  if (!allowed) {
    return NextResponse.json({ error: 'Prea multe încercări. Așteaptă puțin.' }, { status: 429 })
  }

  const body = await req.json().catch(() => null)
  const parsed = schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: 'Completează toate câmpurile obligatorii.' }, { status: 400 })

  const { city, utmCampaign, ...details } = parsed.data
  const message = city && utmCampaign
    ? ['BookEasy · ' + city + ' · UTM ' + utmCampaign.toUpperCase(), details.message].filter(Boolean).join('\n')
    : details.message
  const request = await prisma.accessRequest.create({ data: { ...details, message } })

  await withEmailTimeout(
    sendAccessRequestNotification({
      name: parsed.data.name,
      businessName: parsed.data.businessName,
      email: parsed.data.email,
      phone: parsed.data.phone,
      category: parsed.data.category ?? null,
      message: message ?? null,
    })
  )

  return NextResponse.json({ success: true, id: request.id })
}
