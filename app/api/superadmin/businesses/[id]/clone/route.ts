import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { sendPasswordSetupEmail } from '@/lib/password-tokens'
import crypto from 'crypto'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { ensureVenueService } from '@/lib/venue-services'

const schema = z.object({
  newSlug: z.string().regex(/^[a-z0-9-]+$/, 'Slug-ul poate conține doar litere mici, cifre și cratime.'),
  newName: z.string().min(2),
  newEmail: z.string().email(),
})

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session || !(session as any).isSuperAdmin) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 })
  }

  const { id: sourceBusinessId } = await params
  const body = await req.json()
  const parsed = schema.safeParse(body)
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 })

  const { newSlug, newName, newEmail } = parsed.data

  const source = await prisma.business.findUnique({
    where: { id: sourceBusinessId },
    include: { services: true, resources: true, staff: true, workingHours: true },
  })
  if (!source) return NextResponse.json({ error: 'Business-ul sursă nu există.' }, { status: 404 })

  const [slugTaken, emailTaken] = await Promise.all([
    prisma.business.findFirst({ where: { OR: [{ slug: newSlug }, { slugAliases: { some: { slug: newSlug } } }] } }),
    prisma.user.findUnique({ where: { email_accountKind: { email: newEmail, accountKind: 'BUSINESS' } } }),
  ])
  if (slugTaken) return NextResponse.json({ error: 'Slug-ul există deja.' }, { status: 409 })
  if (emailTaken) return NextResponse.json({ error: 'Există deja un cont cu acest email.' }, { status: 409 })

  // notă: canalele (WhatsApp/Instagram/Facebook/Google) NU se clonează — fiecare business
  // are propriile conturi conectate, nu are sens să moștenească conexiunile sursei
  // parolă temporară, aleatorie, imposibil de folosit — clientul o setează singur prin
  // link-ul trimis pe email
  const unusablePassword = await bcrypt.hash(crypto.randomBytes(32).toString('hex'), 10)
  const token = crypto.randomBytes(32).toString('hex')
  const newBusiness = await prisma.$transaction(async (tx) => {
    const business = await tx.business.create({
      data: {
        slug: newSlug,
        name: newName,
        category: source.category,
        contactPhone: source.contactPhone,
        city: source.city,
        publicListed: false,
        onboardingDone: true,
        onboardingStep: 5,
        smsGatewayEnabled: true,
      },
    })
    const user = await tx.user.create({
      data: { email: newEmail, password: unusablePassword, role: 'OWNER', businessId: business.id },
    })
    await tx.passwordResetToken.create({
      data: { userId: user.id, token, expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000) },
    })
    await tx.workingHours.createMany({
      data: source.workingHours.map((wh) => ({
        businessId: business.id,
        weekday: wh.weekday,
        startTime: wh.startTime,
        endTime: wh.endTime,
      })),
    })
    await tx.service.createMany({
      data: source.services.filter((s) => source.category !== 'EVENT_VENUE' || s.type !== 'VENUE_RENTAL').map((s) => ({
        businessId: business.id,
        name: s.name,
        type: s.type,
        durationMin: s.durationMin,
        price: s.price,
        active: s.active,
      })),
    })
    for (const sourceResource of source.resources) {
      const resource = await tx.resource.create({ data: {
        businessId: business.id,
        name: sourceResource.name,
        capacity: sourceResource.capacity,
        basePrice: sourceResource.basePrice,
      } })
      if (source.category === 'EVENT_VENUE') await ensureVenueService(resource, tx)
    }
    await tx.staff.createMany({
      data: source.staff.map((s) => ({ businessId: business.id, name: s.name, active: s.active })),
    })
    return business
  })

  let emailSent = Boolean(process.env.RESEND_API_KEY)
  try {
    await sendPasswordSetupEmail(newEmail, newName, token)
  } catch (error) {
    emailSent = false
    console.error('Eroare trimitere email configurare cont (clonare):', error)
  }

  return NextResponse.json({
    business: newBusiness,
    emailSent,
    emailWarning: emailSent ? null : 'Contul a fost creat, dar emailul nu a fost trimis. Retrimite linkul de parolă din panoul afacerii.',
    clonedServices: source.services.filter((s) => source.category !== 'EVENT_VENUE' || s.type !== 'VENUE_RENTAL').length + (source.category === 'EVENT_VENUE' ? source.resources.length : 0),
    clonedResources: source.resources.length,
    clonedStaff: source.staff.length,
    clonedWorkingHours: source.workingHours.length,
  })
}
