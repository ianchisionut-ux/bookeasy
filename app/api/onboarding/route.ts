import { setPublicSlug } from '@/lib/business-public-slug'
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/business-auth'
import { ensureVenueService, venueServiceId } from '@/lib/venue-services'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { onboardingHours } from '@/lib/onboarding-hours'
import { canonicalCity } from '@/lib/romanian-cities'
import { INVALID_PHONE, isPlausiblePhone } from '@/lib/contact-phone'
import { BUSINESS_CATEGORIES, isAppointmentCategory, isAccommodationCategory } from '@/lib/business-categories'
import { LaunchSignupError, activateLaunch, activateStandardSubscription, launchSignupData, lockLaunchBusiness } from '@/lib/launch-campaign'
import {hasOpenPromotion} from '@/lib/promotion-campaigns'

class OnboardingRepair extends LaunchSignupError {
  constructor(message: string, public repairStep: 1 | 2 | 3) { super(message) }
}

const stepSchemas = {
  1: z.object({
    name: z.string().min(2),
    category: z.enum(BUSINESS_CATEGORIES).optional(),
    contactPhone: z.string().trim().refine(isPlausiblePhone, INVALID_PHONE),
    city: z.string().min(1),
    address: z.string().optional(),
  }),
  2: z.object({
    workingHours: onboardingHours,
  }),
  3: z.object({
    showServicePrices: z.boolean().optional(),
    reactivateRoomIds: z.array(z.string().min(1)).optional(),
    services: z.array(
      z.object({
        name: z.string().trim().min(1, 'Completează denumirea.'),
        durationMin: z.number().int().nullable().optional(),
        price: z.number().nullable().optional(),
        capacity: z.number().int().nullable().optional(),
      })
    ),
  }),
  4: z.object({
    staff: z.array(z.object({ name: z.string() })).optional().default([]),
  }),
  5: z.object({ promoCode: z.string().trim().max(64).optional(), acceptLaunchTerms: z.boolean().optional(), launchOfferVersion: z.string().optional() }),
} as const

// GET — folosit de paginile de onboarding ca să știe categoria aleasă la pasul 1
// (necesar la pasul 3, unde formularul diferă radical între SALON și EVENT_VENUE)
export async function GET() {
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const businessId = (session as any).businessId
  const business = await prisma.business.findUnique({ where: { id: businessId } })
  if (!business) return NextResponse.json({ error: 'not found' }, { status: 404 })

  const [enrollment, campaign] = await Promise.all([
    prisma.launchEnrollment.findUnique({ where: { businessId }, select: { freeMonths: true, cancelledAt: true, freeUntilNotice: true } }),
    hasOpenPromotion(),
  ])
  return NextResponse.json({
    category: business.category,
    onboardingStep: business.onboardingStep,
    onboardingDone: business.onboardingDone,
    freeMonths: enrollment && !enrollment.cancelledAt ? enrollment.freeMonths : 0,
    freeUntilNotice: Boolean(enrollment && !enrollment.cancelledAt && enrollment.freeUntilNotice),
    billingAmount: business.billingAmount === null ? null : Number(business.billingAmount),
    billingStatus: business.billingStatus,
    startsTrial: business.professionalLimit != null && !business.onboardingDone &&
      business.billingStatus === 'NEPLATIT' && !business.billingDueAt && !business.subscriptionTrialEndsAt &&
      !business.billingInvoiceUrl && !business.billingPaidAt && Number(business.billingAmount) > 0 &&
      (business.planName === 'Standard' || business.planName === 'Pro') && (!enrollment || !!enrollment.cancelledAt),
    launchOpen: campaign,
  })
}

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) return NextResponse.json({ error: 'Origine invalidă. Reîncarcă pagina.' }, { status: 403 })
  const session = await auth()
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const envelope = z.object({ step: z.number().int().min(1).max(5), data: z.unknown().optional() }).safeParse(await req.json().catch(() => null))
  if (!envelope.success) return NextResponse.json({ error: 'Pas invalid.' }, { status: 400 })
  const { step, data } = envelope.data
  const schema = stepSchemas[step as keyof typeof stepSchemas]
  if (!schema) return NextResponse.json({ error: 'invalid step' }, { status: 400 })

  const parsed = schema.safeParse(data ?? {})
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Date invalide.' }, { status: 400 })

  const businessId = (session as any).businessId as string
  try {
    await prisma.$transaction(async tx => {
      // Serialize retries with activation. Data and progress must commit together.
      await lockLaunchBusiness(tx, businessId)
      const business = await tx.business.findUnique({
        where: { id: businessId },
        select: {
          categoryLocked: true, category: true, onboardingDone: true, city: true,
          workingHours: { select: { weekday: true, startTime: true, endTime: true } },
          resources: { select: { id: true } },
        },
      })
      if (!business) throw new LaunchSignupError('Afacerea nu a fost găsită.', 404)
      if (business.onboardingDone) {
        if (step === 5) return
        throw new LaunchSignupError('Configurarea este finalizată. Folosește pagina Setări.', 409)
      }

      if (step === 1) {
        const profile = parsed.data as z.infer<typeof stepSchemas[1]>
        const city = canonicalCity(profile.city)
        if (!city) throw new LaunchSignupError('Alege un oraș din listă.')
        const category = business.categoryLocked ? undefined : profile.category
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(21420261031::bigint)`
        const current = await tx.business.findUniqueOrThrow({ where: { id: businessId }, select: { slug: true } })
        if (/-[a-f0-9]{12}$/.test(current.slug)) await setPublicSlug(tx, businessId, profile.name, true)
        await tx.business.update({
          where: { id: businessId },
          data: { ...profile, city, ...(business.categoryLocked ? { category: undefined } : {}), ...(category === 'FITNESS' ? { teamSize: 1 } : {}) },
        })
      }

      if (step === 2) {
        const { workingHours } = parsed.data as z.infer<typeof stepSchemas[2]>
        await tx.workingHours.deleteMany({ where: { businessId } })
        await tx.workingHours.createMany({ data: workingHours.map(hour => ({ ...hour, businessId })) })
      }

      if (step === 3) {
        const { services, showServicePrices, reactivateRoomIds = [] } = parsed.data as z.infer<typeof stepSchemas[3]>
        if (isAccommodationCategory(business.category) && (services.length || reactivateRoomIds.length)) {
          throw new LaunchSignupError('Pentru cazare, gazda confirmă disponibilitatea direct cu oaspetele.')
        }
        if (isAppointmentCategory(business.category) && services.some(item => !item.durationMin || item.durationMin < 5 || item.durationMin > 1440)) {
          throw new LaunchSignupError('Completează durata fiecărui serviciu (între 5 și 1440 de minute) pentru calculul orelor disponibile.')
        }
        if (business.category === 'EVENT_VENUE' && !business.resources.length && !services.length) {
          throw new OnboardingRepair('Adaugă cel puțin o sală activă înainte de a continua.', 3)
        }
        if (reactivateRoomIds.length) {
          if (!['OWNER', 'SUPER_ADMIN'].includes((session as any).role)) {
            throw new LaunchSignupError('Numai administratorul poate reactiva o sală.', 403)
          }
          const roomIds = new Set(business.resources.map(room => room.id))
          if (business.category !== 'EVENT_VENUE' || reactivateRoomIds.some(id => !roomIds.has(id))) {
            throw new LaunchSignupError('Verifică sălile selectate pentru reactivare.')
          }
          await tx.service.updateMany({
            where: { businessId, type: 'VENUE_RENTAL', active: false, id: { in: reactivateRoomIds.map(venueServiceId) } },
            data: { active: true },
          })
        }
        if (showServicePrices !== undefined) {
          await tx.business.update({ where: { id: businessId }, data: { showServicePrices } })
        }
        await addNewServices(tx, businessId, business.category === 'EVENT_VENUE', services)
      }

      if (step === 4) {
        const { staff } = parsed.data as z.infer<typeof stepSchemas[4]>
        if (staff.length) await tx.staff.createMany({ data: staff.map(({ name }) => ({ businessId, name })) })
      }

      if (step === 5) {
        if (!business.city) throw new OnboardingRepair('Completează orașul înainte de activare.', 1)
        if (!onboardingHours.safeParse(business.workingHours).success) {
          throw new OnboardingRepair('Verifică programul la pasul 2. Alege cel puțin o zi deschisă și intervale valide, fără suprapuneri.', 2)
        }
        if (business.category === 'EVENT_VENUE') {
          await requireActiveRoom(tx, businessId, business.resources)
        }
        const finalData = parsed.data as z.infer<typeof stepSchemas[5]>
        if (finalData.promoCode) {
          if (await tx.launchEnrollment.findUnique({ where: { businessId }, select: { id: true } })) throw new LaunchSignupError('Această afacere are deja o ofertă asociată. Continuă fără un cod nou.', 409)
          const offer = await launchSignupData(finalData.promoCode, tx, finalData.launchOfferVersion ?? '')
          if (finalData.acceptLaunchTerms !== true) throw new LaunchSignupError('Acceptă condițiile codului promoțional.')
          await tx.business.update({ where: { id: businessId }, data: offer })
        }
      }

      await tx.business.updateMany({
        where: { id: businessId, onboardingDone: false },
        data: {
          onboardingStep: Math.min(step + 1, 5),
          onboardingDone: step === 5,
          ...(business.category === 'FITNESS' ? { teamSize: 1 } : {}),
          ...(step === 5 ? { publicListed: true } : {}),
        },
      })
      if (step === 5) {
        const now = new Date()
        await activateLaunch(tx, businessId, now)
        await activateStandardSubscription(tx, businessId, now)
      }
    })
  } catch (error) {
    if (error instanceof OnboardingRepair) return NextResponse.json({ error: error.message, repairStep: error.repairStep }, { status: 400 })
    if (error instanceof LaunchSignupError) return NextResponse.json({ error: error.message }, { status: error.status })
    throw error
  }

  return NextResponse.json({ nextStep: step + 1 })
}

async function requireActiveRoom(tx: Prisma.TransactionClient, businessId: string, rooms: { id: string }[]) {
  const active = rooms.length && await tx.service.findFirst({
    where: { businessId, type: 'VENUE_RENTAL', active: true, id: { in: rooms.map(room => venueServiceId(room.id)) } },
    select: { id: true },
  })
  if (!active) throw new OnboardingRepair('Ai nevoie de cel puțin o sală activă. Adaugă o sală sau reactivează una la pasul 3.', 3)
}

// Step 3 is additive. A repeated submission must not replace records referenced by existing bookings.
function itemKey(name: string, quantity: number | null | undefined, price: number | Prisma.Decimal | null | undefined) {
  return JSON.stringify([name.trim(), quantity ?? null, price == null ? null : Number(price)])
}

async function addNewServices(tx: Prisma.TransactionClient, businessId: string, venue: boolean, items: z.infer<typeof stepSchemas[3]>['services']) {
  if (venue) {
    const rooms = await tx.resource.findMany({ where: { businessId } })
    const seen = new Set(rooms.map(room => itemKey(room.name, room.capacity, room.basePrice)))
    for (const item of items) {
      const key = itemKey(item.name, item.capacity, item.price)
      if (seen.has(key)) continue
      seen.add(key)
      rooms.push(await tx.resource.create({ data: { businessId, name: item.name, capacity: item.capacity, basePrice: item.price } }))
    }
    const rentals = await tx.service.findMany({
      where: { businessId, id: { in: rooms.map(room => venueServiceId(room.id)) } },
      select: { id: true },
    })
    const linked = new Set(rentals.map(service => service.id))
    for (const room of rooms) {
      if (!linked.has(venueServiceId(room.id))) await ensureVenueService(room, tx)
    }
    await requireActiveRoom(tx, businessId, rooms)
    return
  }

  if (!items.length) return
  const existing = await tx.service.findMany({
    where: { businessId, active: true, type: 'APPOINTMENT' },
    select: { name: true, durationMin: true, price: true },
  })
  const seen = new Set(existing.map(service => itemKey(service.name, service.durationMin, service.price)))
  const data: Prisma.ServiceCreateManyInput[] = []
  for (const item of items) {
    const key = itemKey(item.name, item.durationMin, item.price)
    if (seen.has(key)) continue
    seen.add(key)
    data.push({ businessId, name: item.name, type: 'APPOINTMENT', durationMin: item.durationMin, price: item.price })
  }
  if (data.length) await tx.service.createMany({ data })
}
