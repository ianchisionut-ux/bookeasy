import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import bcrypt from 'bcryptjs'
import { z } from 'zod'
import { getClientIp, rateLimit } from '@/lib/rate-limit'
import { randomBytes } from 'node:crypto'
import { LaunchSignupError, launchSignupData } from '@/lib/launch-campaign'
import { recordSignupFunnel } from '@/lib/signup-funnel'
import { BUSINESS_CATEGORIES } from '@/lib/business-categories'
import { canonicalCity } from '@/lib/romanian-cities'
import { SIGNUP_TERMS_VERSION } from '@/lib/signup-agreement'
import { saveSignupAcceptance, signupSelection } from '@/lib/signup-acceptance'

const schema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8, 'Parola trebuie să aibă minim 8 caractere').max(72).refine(value => Buffer.byteLength(value, 'utf8') <= 72, 'Parola este prea lungă.'),
  acceptLaunchTerms: z.boolean().optional(),
  launchOfferVersion: z.string().max(200).optional(),
  termsVersion: z.string().max(30).optional(),
  acceptSpecialClauses: z.boolean().optional(),
  locale: z.enum(['ro', 'en']).default('ro'),
  promoCode: z.string().trim().max(64).optional(),
  utmCampaign: z.string().trim().max(64).optional(),
  acceptSubscriptionTerms: z.boolean().optional(),
  plan: z.enum(['STANDARD', 'PRO']).default('STANDARD'),
  planPriceVersion:z.string().max(500).optional(),
  campaignProfile: z.object({
    name: z.string().trim().min(2).max(120).refine(name => !/\p{Cc}/u.test(name)),
    category: z.enum(BUSINESS_CATEGORIES),
    city: z.string().trim().min(1).max(100).transform(canonicalCity).refine(city => city !== null),
  }).strict().optional(),
})

function provisionalSlug() { return 'afacere-' + randomBytes(6).toString('hex') }

export async function POST(req: NextRequest) {
  if (req.headers.get('origin') !== req.nextUrl.origin) return NextResponse.json({ error: 'Reîncarcă pagina și încearcă din nou.' }, { status: 403 })
  const ip = getClientIp(req)
  if (!(await rateLimit(`business-register:${ip}`, 5, 15 * 60_000)).allowed) return NextResponse.json({ error: 'Prea multe încercări. Revino în câteva minute.' }, { status: 429 })
  const body = await req.json().catch(() => null)
  const parsed = schema.safeParse(body)
  if (!parsed.success) {
    if (parsed.error.issues[0]?.path[0] === 'campaignProfile') {
      return NextResponse.json({ error: 'Verifică numele afacerii, orașul și categoria la pasul anterior.' }, { status: 400 })
    }
    return NextResponse.json({ error: parsed.error.issues[0]?.message ?? 'Date invalide.' }, { status: 400 })
  }
  const { email, password, campaignProfile } = parsed.data

  const existing = await prisma.user.findUnique({ where: { email_accountKind: { email, accountKind: 'BUSINESS' } } })
  if (existing) {
    return NextResponse.json({ error: 'Există deja un cont cu acest email.' }, { status: 409 })
  }

  try {
  if (parsed.data.acceptSubscriptionTerms !== true) return NextResponse.json({ error: 'Acceptă termenii de utilizare și oferta afișată. Dacă pagina este mai veche, reîncarc-o.' }, { status: 400 })
  if (parsed.data.termsVersion !== SIGNUP_TERMS_VERSION) return NextResponse.json({ error: 'Termenii s-au actualizat. Reîncarcă pagina și verifică oferta.' }, { status: 409 })
  if (!parsed.data.acceptSpecialClauses) return NextResponse.json({ error: 'Confirmă separat clauzele privind suspendarea, răspunderea și legea aplicabilă.' }, { status: 400 })
  const hashedPassword = await bcrypt.hash(password, 12)
  const { promoCode, launchOfferVersion, planPriceVersion, plan, locale, acceptLaunchTerms } = parsed.data
  await prisma.$transaction(async tx => {
    const campaignData = await launchSignupData(promoCode, tx, launchOfferVersion ?? '', planPriceVersion ?? '', plan)
    const campaign = campaignData.launchEnrollment?.create
    if (campaign && !acceptLaunchTerms) throw new LaunchSignupError('Confirmă condițiile ofertei de lansare.')
    if (!campaign && acceptLaunchTerms) throw new LaunchSignupError('Oferta gratuită se aplică numai cu un cod promoțional valid. Reîncarcă pagina.', 409)
    const business = await tx.business.create({
      select: signupSelection,
      data: {
        name: campaignProfile?.name ?? 'Afacerea mea',
        slug: provisionalSlug(),
        category: campaignProfile?.category ?? 'SALON',
        city: campaignProfile?.city,
        publicListed: false,
        onboardingStep: 1,
        onboardingDone: false,
        ...campaignData,
        smsGatewayEnabled: true,
        users: { create: { email, password: hashedPassword, role: 'OWNER', emailVerificationRequired: false } },
      },
    })
    await saveSignupAcceptance(tx, business, 'DIRECT', {
      locale, plan: campaign ? 'CAMPAIGN' : plan, campaign, promoCode,
      monthlyMinor: Math.round(campaignData.billingAmount * 100),
      priceVersion: (campaign ? launchOfferVersion : planPriceVersion) ?? '',
    }, { ip, userAgent: req.headers.get('user-agent') ?? '' })
  }, { timeout: 20000 })

  // Measurement must never turn a successfully created account into an error.
  try { await recordSignupFunnel('created', parsed.data.promoCode, parsed.data.utmCampaign) }
  catch { console.error('[signup-funnel] Created counter unavailable') }

  return NextResponse.json({ success: true, requiresEmailVerification: false })
  } catch (error) {
    if (error instanceof LaunchSignupError) return NextResponse.json({ error: error.message }, { status: error.status })
    if ((error as { code?: string }).code === 'P2002') return NextResponse.json({ error: 'Există deja un cont cu acest email.' }, { status: 409 })
    console.error('[business-register] Registration failed')
    return NextResponse.json({ error: 'Contul nu a putut fi creat. Încearcă din nou.' }, { status: 503 })
  }
}
