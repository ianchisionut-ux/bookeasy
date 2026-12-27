import { redirectPublicAlias } from '@/lib/business-public-slug'
import { prisma } from '@/lib/prisma'
import { notFound } from 'next/navigation'
import { PublicHeader } from '@/components/ui/public-header'
import { BackLink } from '@/components/ui/back-link'
import BookingFlow from './booking-flow'
import { firstQueryValue, publicBookingServices } from '@/lib/public-booking-services'
import { CalendarCheck2, Check, Clock3, ShieldCheck } from 'lucide-react'
import { CATEGORY_LABEL, bookingTerminology, practitionerLabel } from '@/lib/business-categories'
import { auth } from '@/lib/auth'
import CustomerGoogleAccount from '@/components/customer-google-account'
import { canPreviewBusiness, businessSetupHref } from '@/lib/business-preview'
import BusinessPreviewNotice from '@/components/business-preview-notice'
import Image from 'next/image'
import { heroImageStyle } from '@/lib/hero-image-position'
import Link from 'next/link'
import type { Metadata } from 'next'
import { businessMetadata } from '@/lib/seo'
import { requiresPublicPractitioner, rescheduleSchema } from '@/lib/public-booking-rules'
import { hasPublicOffer, publicOfferSelect } from '@/lib/public-offers'
import { getCnasOptions } from '@/lib/cnas'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const business = await prisma.business.findUnique({
    where: { slug },
    select: { name: true, slug: true, category: true, city: true, heroImageUrl: true, heroImagePosition: true, publicListed: true, accountActive: true, ...publicOfferSelect },
  })
  if (!business || business.category === 'HOTEL' || business.category === 'PENSIUNE') return { robots: { index: false, follow: false } }
  return { ...businessMetadata(business, true, hasPublicOffer(business)), referrer: 'no-referrer' }
}

const WEEKDAY_SHORT = ['Dum', 'Lun', 'Mar', 'Mie', 'Joi', 'Vin', 'Sâm']

function summarizeOpenDays(workingHours: { weekday: number }[]) {
  const openDays = [...new Set(workingHours.map((h) => h.weekday))].sort((a, b) => a - b)
  if (openDays.length === 0) return null
  if (openDays.length === 7) return 'Deschis zilnic'
  const first = openDays[0]
  const last = openDays[openDays.length - 1]
  const isConsecutive = openDays.every((d, i) => i === 0 || d === openDays[i - 1] + 1)
  if (isConsecutive) return `Deschis ${WEEKDAY_SHORT[first]}–${WEEKDAY_SHORT[last]}`
  return `Deschis ${openDays.map((d) => WEEKDAY_SHORT[d]).join(', ')}`
}

export default async function RezervaPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params
  const query = (await searchParams) ?? {}
  await redirectPublicAlias(slug, '/rezerva', query)
  const reschedule = query.rescheduleId !== undefined || query.rescheduleToken !== undefined
    ? rescheduleSchema.safeParse({ bookingId: query.rescheduleId, token: query.rescheduleToken })
    : undefined
  const business = await prisma.business.findUnique({
    where: { slug },
    include: {
      services: { where: { active: true }, orderBy: { name: 'asc' } },
      resources: { orderBy: { name: 'asc' } },
      workingHours: true,
    },
  })

  if (!business) notFound()
  const session = await auth()
  const preview = !business.publicListed || !business.accountActive
  if (preview && !canPreviewBusiness(business.id, session)) notFound()
  if (business.category === 'HOTEL' || business.category === 'PENSIUNE') notFound()

  // Only an active SMS link may require an explicit switch to a private visit.
  // Never send the old booking, patient details or review status to the client.
  const confirmPrivateTransfer = Boolean(!preview && business.category === 'CLINICA' && reschedule?.success &&
    await prisma.booking.findFirst({
      where: {
        id: reschedule.data.bookingId, businessId: business.id,
        confirmationRequestToken: reschedule.data.token, confirmationRequestSent: true, customerConfirmed: null,
        status: { in: ['PENDING', 'CONFIRMED'] }, startAt: { gt: new Date() },
        cnasRequest: { is: { businessId: business.id } },
      },
      select: { id: true },
    }))

  // Services are created when a resource is saved. Rendering a public page must
  // never create or update records, including on crawlers and link previews.
  const initials = business.name.split(' ').map((word) => word[0]).join('').slice(0, 2).toUpperCase()
  const openSummary = summarizeOpenDays(business.workingHours)
  const accent = business.brandColor || 'var(--accent)'
  const accentSoft = business.brandColor ? `${business.brandColor}1a` : 'var(--accent-soft)'
  const googleEmail = (session as any)?.role === 'CUSTOMER' ? session?.user?.email ?? null : null
  const googleAvailable = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
  const isVenue = business.category === 'EVENT_VENUE'
  const staff = practitionerLabel(business.category)
  const booking = bookingTerminology(business.category)
  const bookingNoun = business.category === 'FITNESS' ? 'ședinței' : business.category === 'CURSURI' ? 'înscrierii' : booking.singular === 'rezervare' ? 'rezervării' : 'programării'

  return (
    <div className="themed-static-bg min-h-screen">
      <PublicHeader />
      {preview && <div className="px-3 sm:px-6"><BusinessPreviewNotice onboardingDone={business.onboardingDone} onboardingStep={business.onboardingStep} accountActive={business.accountActive} /></div>}

      <div className="px-3 pt-3 sm:px-6 sm:pt-8">
        <div className="mx-auto max-w-6xl overflow-hidden rounded-[18px] px-4 py-3 shadow-lg sm:rounded-[26px] sm:px-8 sm:py-8" style={{ background: `linear-gradient(125deg, var(--brand-ink) 0%, ${accent} 150%)` }}>
          <div className="flex items-center gap-4">
            <div aria-hidden className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-2xl border border-white/20 bg-white/15 text-base font-semibold text-white shadow-inner backdrop-blur sm:h-16 sm:w-16 sm:text-xl">
              {business.heroImageUrl ? (
                <Image
                  src={business.heroImageUrl}
                  alt=""
                  fill
                  sizes="(min-width: 640px) 64px, 48px"
                  className="object-cover"
                  style={heroImageStyle(business.heroImagePosition)}
                  unoptimized={business.heroImageUrl.startsWith('/api/storage/public/') || /^https?:\/\//i.test(business.heroImageUrl)}
                />
              ) : initials}
            </div>
            <div className="min-w-0">
              <p className="mb-1 text-xs font-semibold uppercase tracking-[0.14em] text-white/60">{booking.heading} online</p>
              <h1 className="truncate text-xl font-semibold text-white sm:text-2xl">{business.name}</h1>
              <p className="mt-1 text-sm text-white/75">{CATEGORY_LABEL[business.category]}{openSummary ? ` · ${openSummary}` : ''}</p>
            </div>
          </div>
        </div>
      </div>

      <main className="mx-auto grid min-w-0 max-w-6xl gap-3 px-3 py-3 sm:gap-5 sm:px-6 sm:py-8 lg:grid-cols-[280px_minmax(0,1fr)] lg:items-start">
        <aside className="card order-2 min-w-0 overflow-hidden p-4 sm:p-5 lg:order-1 lg:sticky lg:top-6">
          <BackLink href={`/${slug}`} label={`Înapoi la ${business.name}`} />
          <div className="mt-5 border-t border-[var(--border-soft)] pt-5">
            <h2 className="font-semibold">Rezervă în câteva momente</h2>
            <p className="mt-1 text-xs leading-relaxed text-gray-500">{isVenue ? 'Alegi sala, durata și ora potrivită.' : requiresPublicPractitioner(business) ? `Alegi serviciul, ${staff.definite} și ora potrivită.` : 'Alegi serviciul și ora potrivită.'} După trimitere, verifică detaliile pe ecran.</p>
            <div className="mt-5 space-y-4">
              <div className="flex items-center gap-3 text-sm text-gray-700"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: accentSoft, color: accent }}><CalendarCheck2 size={15} /></span>{isVenue ? 'Alegi sala și durata' : business.teamSize > 1 ? `Alegi serviciul și ${staff.definite}` : 'Alegi serviciul'}</div>
              <div className="flex items-center gap-3 text-sm text-gray-700"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: accentSoft, color: accent }}><Clock3 size={15} /></span>Selectezi data și ora</div>
              <div className="flex items-center gap-3 text-sm text-gray-700"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: accentSoft, color: accent }}><Check size={15} /></span>Completezi datele și confirmi</div>
            </div>
            <div className="mt-6 flex items-start gap-2 rounded-2xl bg-gray-50 p-3 text-xs leading-relaxed text-gray-500"><ShieldCheck size={16} className="mt-0.5 shrink-0" style={{ color: accent }} />Datele tale sunt folosite numai pentru gestionarea {bookingNoun}.</div>
          </div>
        </aside>

        <section className="card order-1 min-w-0 overflow-hidden p-4 sm:p-7 lg:order-2 lg:p-8">
          {preview ? <div className="py-6">
            <h2 className="text-xl font-semibold">{booking.heading} nu sunt încă deschise</h2>
            <p className="mt-2 text-sm text-gray-500">Configurează ofertele și programul de lucru, apoi publică pagina afacerii. În această previzualizare nu se pot trimite {booking.plural}.</p>
            {business.accountActive && <Link href={businessSetupHref(business.onboardingDone, business.onboardingStep)} className="btn-primary mt-4 inline-flex">{business.onboardingDone ? 'Deschide setările' : 'Continuă configurarea'}</Link>}
          </div> : reschedule && !reschedule.success ? (
            <p role="alert">Linkul de reprogramare este incomplet sau invalid. Deschide din nou linkul primit prin SMS.</p>
          ) : <>
          <BookingFlow
            businessId={business.id}
            businessSlug={business.slug}
            reschedule={reschedule?.data}
            confirmPrivateTransfer={confirmPrivateTransfer}
            category={business.category}
            isMultiPractitioner={requiresPublicPractitioner(business)}
            accentColor={accent}
            accentSoftColor={accentSoft}
            services={publicBookingServices(business)}
            cnasOptions={business.category === 'CLINICA' ? await getCnasOptions(business.id, business.category) : null}
            initialServiceId={firstQueryValue(query.serviciu)}
            initialSlot={firstQueryValue(query.ora)}
          />
          {/* Google callbacks return to a clean URL and cannot carry the SMS credential. */}
          {!reschedule && hasPublicOffer(business) && <div className="mt-6 rounded-2xl border border-[var(--border-soft)] bg-gray-50 p-4">
            <p className="mb-3 text-sm text-gray-600">Opțional: conectează-te cu Google pentru a putea lăsa o recenzie verificată după vizită.</p>
            <CustomerGoogleAccount email={googleEmail} available={googleAvailable} returnTo={`/${slug}/rezerva`} />
          </div>}
          </>}
        </section>
      </main>
    </div>
  )
}
