import { redirectPublicAlias } from '@/lib/business-public-slug'
import { prisma } from '@/lib/prisma'
import { notFound } from 'next/navigation'
import { PublicHeader } from '@/components/ui/public-header'
import { BackLink } from '@/components/ui/back-link'
import BookingFlow from './booking-flow'
import StayInquiry from './stay-inquiry'
import { publicStayRooms } from '@/lib/stay-rooms'
import { bucharestDateKey } from '@/lib/public-booking-dates'
import { firstQueryValue, publicBookingServices } from '@/lib/public-booking-services'
import { CalendarCheck2, Check, Clock3, ShieldCheck } from 'lucide-react'
import { CATEGORY_LABEL, bookingTerminology, isAccommodationCategory, practitionerLabel } from '@/lib/business-categories'
import { auth } from '@/lib/auth'
import CustomerGoogleAccount from '@/components/customer-google-account'
import { dpaStatus } from '@/lib/dpa-status'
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
  if (!business?.publicListed || !business.accountActive) return { robots: { index: false, follow: false }, referrer: 'no-referrer' }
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
  const isStay = isAccommodationCategory(business.category)

  if (!preview && !isStay && !reschedule && !(await dpaStatus(business.id))?.bookingAllowed) {
    return <><PublicHeader /><main className="mx-auto max-w-xl px-4 py-10"><div className="card p-6">
      <BackLink href={'/' + slug} label={business.name} />
      <h1 className="mt-5 text-2xl font-bold">Programările noi sunt momentan indisponibile</h1>
      <p className="mt-2 text-sm">Programările deja înregistrate rămân valabile. Pentru detalii, contactează afacerea.</p>
      {business.contactPhone && <a className="btn-primary mt-5 inline-flex px-4 py-3" href={'tel:' + business.contactPhone.replace(/[^+0-9]/g, '')}>Sună la {business.contactPhone}</a>}
    </div></main></>
  }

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
  const openSummary = isStay ? business.city : summarizeOpenDays(business.workingHours)
  const accent = business.brandColor || 'var(--accent)'
  const accentSoft = business.brandColor ? `${business.brandColor}1a` : 'var(--accent-soft)'
  const googleEmail = (session as any)?.role === 'CUSTOMER' ? session?.user?.email ?? null : null
  const googleAvailable = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
  const isVenue = business.category === 'EVENT_VENUE'
  const staff = practitionerLabel(business.category)
  const booking = bookingTerminology(business.category)
  const bookingNoun = business.category === 'FITNESS' ? 'ședinței' : business.category === 'CURSURI' ? 'înscrierii' : booking.singular === 'rezervare' ? 'rezervării' : 'programării'

  return (
    <div className="min-h-dvh bg-[var(--surface-muted)]">
      <PublicHeader />
      {preview && <div className="px-3 sm:px-6"><BusinessPreviewNotice onboardingDone={business.onboardingDone} onboardingStep={business.onboardingStep} accountActive={business.accountActive} /></div>}

      <div className="mx-auto max-w-[1200px] px-3 pt-3 sm:px-6 sm:pt-7">
        <div className="relative isolate overflow-hidden rounded-xl bg-[var(--brand-ink)] p-4 text-white shadow-[var(--shadow-card)] sm:rounded-[20px] sm:px-8 sm:py-7">
          <div aria-hidden className="absolute -right-10 -top-32 -z-10 hidden size-80 rotate-45 rounded-[40%] border-[44px] opacity-40 shadow-[0_0_0_16px_#0f2942,0_0_0_36px_#ffffff20] sm:block" style={{ borderColor: business.brandColor || 'var(--brand-teal)' }} />
          <div className="flex items-center gap-3 sm:gap-5 sm:pr-36">
            <div aria-hidden className="relative grid size-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-white/30 bg-white/10 text-lg font-bold sm:size-20 sm:text-2xl">
              {business.heroImageUrl ? (
                <Image
                  src={business.heroImageUrl}
                  alt=""
                  fill
                  sizes="(min-width: 640px) 80px, 56px"
                  className="object-cover"
                  style={heroImageStyle(business.heroImagePosition)}
                  unoptimized={business.heroImageUrl.startsWith('/api/storage/public/') || /^https?:\/\//i.test(business.heroImageUrl)}
                />
              ) : initials}
            </div>
            <div className="min-w-0">
              <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[#7FE7EA] sm:text-xs">{isStay ? 'Cerere de cazare' : `${booking.heading} online`}</p>
              <h1 translate="no" className="text-xl font-bold leading-tight tracking-tight [overflow-wrap:anywhere] sm:text-3xl">{business.name}</h1>
              <p className="mt-1 text-xs leading-relaxed text-white/90 sm:text-sm">{CATEGORY_LABEL[business.category]}{openSummary ? ` · ${openSummary}` : ''}</p>
            </div>
          </div>
        </div>
      </div>

      {isStay ? (
        <main className="mx-auto min-w-0 max-w-[1200px] px-3 pb-6 sm:px-6">
          <div className="py-2 [overflow-wrap:anywhere] sm:py-3">
            <BackLink href={`/${slug}`} label={`Înapoi la ${business.name}`} />
          </div>
          {preview ? (
            <div className="card p-5 sm:p-7">
              <h2 className="text-xl font-semibold">Cereri de cazare</h2>
              <p className="ui-muted mt-2 text-sm">Cererile devin disponibile după publicarea profilului. Verifică numărul de telefon la care te pot contacta oaspeții.</p>
              {business.accountActive && <Link href={businessSetupHref(business.onboardingDone, business.onboardingStep)} className="btn-primary mt-4 inline-flex">{business.onboardingDone ? 'Deschide setările' : 'Continuă configurarea'}</Link>}
            </div>
          ) : reschedule ? (
            <p role="alert" className="card p-5">Pentru modificarea unui sejur, contactează direct unitatea de cazare.</p>
          ) : (
            <StayInquiry
              name={business.name}
              phone={business.contactPhone}
              today={bucharestDateKey()}
              rooms={publicStayRooms(business.resources, business.showServicePrices)}
            />
          )}
        </main>
      ) : (
      <main className="mx-auto grid min-w-0 max-w-[1200px] grid-cols-1 gap-3 px-3 py-3 sm:gap-6 sm:px-6 sm:py-6 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
        <aside className="card order-2 min-w-0 overflow-hidden p-4 [overflow-wrap:anywhere] sm:p-6 lg:sticky lg:top-24 lg:order-1">
          <BackLink href={`/${slug}`} label={`Înapoi la ${business.name}`} />
          <div className="mt-5 border-t border-[var(--border-soft)] pt-5">
            <h2 className="text-lg font-bold tracking-tight">Cum rezervi</h2>
            <div className="mt-5 space-y-4">
              <div className="flex items-center gap-3 text-sm font-medium"><span className="grid size-9 shrink-0 place-items-center rounded-lg" style={{ background: accentSoft }}><CalendarCheck2 size={17} /></span>{isVenue ? 'Alegi sala și durata' : requiresPublicPractitioner(business) ? `Alegi serviciul și ${staff.definite}` : 'Alegi serviciul'}</div>
              <div className="flex items-center gap-3 text-sm font-medium"><span className="grid size-9 shrink-0 place-items-center rounded-lg" style={{ background: accentSoft }}><Clock3 size={17} /></span>Selectezi data și ora</div>
              <div className="flex items-center gap-3 text-sm font-medium"><span className="grid size-9 shrink-0 place-items-center rounded-lg" style={{ background: accentSoft }}><Check size={17} /></span>Completezi datele și confirmi</div>
            </div>
            <div className="ui-muted mt-6 flex items-start gap-2 rounded-xl bg-[var(--surface-muted)] p-3 text-xs leading-relaxed"><ShieldCheck size={16} className="mt-0.5 shrink-0" />Datele tale sunt folosite numai pentru gestionarea {bookingNoun}.</div>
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
          {!reschedule && hasPublicOffer(business) && <div className="mt-6 rounded-xl border border-[var(--border-soft)] bg-[var(--surface-muted)] p-4">
            <p className="ui-muted mb-3 text-sm">Dacă vrei să lași o recenzie verificată după vizită, te poți conecta cu Google.</p>
            <CustomerGoogleAccount email={googleEmail} available={googleAvailable} returnTo={`/${slug}/rezerva`} />
          </div>}
          </>}
        </section>
      </main>
      )}
    </div>
  )
}
