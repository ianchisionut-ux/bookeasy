import { publicReviewName } from '@/lib/review-privacy'
import { dpaStatus } from '@/lib/dpa-status'
import { redirectPublicAlias } from '@/lib/business-public-slug'
import { prisma } from '@/lib/prisma'
import { notFound } from 'next/navigation'
import Image from 'next/image'
import { heroImageStyle } from '@/lib/hero-image-position'
import Link from 'next/link'
import NearbyBusinesses from '@/components/nearby-businesses'
import { MAX_GALLERY_PHOTOS } from '@/lib/photo-limits'
import BookingFlow from './rezerva/booking-flow'
import SelectServiceButton from '@/components/select-service-button'
import { firstQueryValue, publicBookingServices } from '@/lib/public-booking-services'
import { requiresPublicPractitioner } from '@/lib/public-booking-rules'
import BusinessDirections from '@/components/business-directions'
import ShareBookingLink from '@/components/share-booking-link'
import { BusinessPhotoGallery } from '@/components/business-photo-gallery'
import { PublicHeader } from '@/components/ui/public-header'
import { BackLink } from '@/components/ui/back-link'
import { ArrowRight, CalendarCheck2, CheckCircle2, Clock3, MapPin, Phone, ShieldCheck, Star } from 'lucide-react'
import { canonicalCategory, CATEGORY_LABEL, isAccommodationCategory, isAppointmentCategory, type PublicCategory } from '@/lib/business-categories'
import { auth } from '@/lib/auth'
import { canPreviewBusiness } from '@/lib/business-preview'
import BusinessPreviewNotice from '@/components/business-preview-notice'
import type { Metadata } from 'next'
import { businessMetadata, jsonLd, SITE_URL } from '@/lib/seo'
import { publicCity, publicCityPath, publicMarketplaceWhere } from '@/lib/public-marketplace'
import { CATEGORY_SEO, cityCategoryPath } from '@/lib/category-seo'
import { googleMapsPlaceUrl, googleReviewUrl } from '@/lib/google-place-links'
import { canonicalCity } from '@/lib/romanian-cities'
import { hasPublicOffer, publicOfferSelect, publicServices } from '@/lib/public-offers'
import { getCnasOptions } from '@/lib/cnas'

export const dynamic = 'force-dynamic'

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const business = await prisma.business.findUnique({
    where: { slug },
    select: { name: true, slug: true, category: true, city: true, heroImageUrl: true, publicListed: true, accountActive: true, ...publicOfferSelect },
  })
  if (!business?.publicListed || !business.accountActive) return { robots: { index: false, follow: false } }
  return businessMetadata(business, false, hasPublicOffer(business))
}

export default async function PublicBusinessPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams?: Promise<Record<string, string | string[] | undefined>> }) {
  const { slug } = await params
  const query = (await searchParams) ?? {}
  await redirectPublicAlias(slug, '', query)
  const business = await prisma.business.findUnique({
    where: { slug },
    include: {
      services: { where: { active: true }, orderBy: { name: 'asc' } },
      resources: { orderBy: { name: 'asc' } },
      photos: { orderBy: { createdAt: 'desc' }, take: MAX_GALLERY_PHOTOS },
      reviews: { orderBy: { createdAt: 'desc' }, take: 20 },
    },
  })

  if (!business) notFound()
  const preview = !business.publicListed || !business.accountActive
  if (preview && !canPreviewBusiness(business.id, await auth())) notFound()
  const isStay = isAccommodationCategory(business.category)
  const city = !preview && publicMarketplaceWhere.category.in.some((category) => category === business.category)
    ? publicCity(business.city)
    : undefined

  const accent = business.brandColor || 'var(--accent)'
  const accentSoft = business.brandColor ? `${business.brandColor}1a` : 'var(--accent-soft)'
  const initials = business.name.split(' ').map((word) => word[0]).join('').slice(0, 2).toUpperCase()
  const bookingLabel = isStay ? 'Cere disponibilitatea' : isAppointmentCategory(business.category) ? 'Programează-te acum' : 'Rezervă acum'
  const services = publicServices(business)
  const paused = !preview && !isStay && !(await dpaStatus(business.id))?.bookingAllowed
  const canBook = services.length > 0 && !paused
  const cnasOptions = canBook && !preview && business.category === 'CLINICA'
    ? await getCnasOptions(business.id, business.category)
    : null
  const hasCoordinates = business.mapLocationConfirmed && business.latitude !== null && business.longitude !== null
    && Number.isFinite(business.latitude) && Number.isFinite(business.longitude)
    && Math.abs(business.latitude) <= 90 && Math.abs(business.longitude) <= 180
  const mapsUrl = googleMapsPlaceUrl(business.googlePlaceId)
  const reviewOnGoogle = googleReviewUrl(business.googlePlaceId)
  const businessJsonLd = !preview ? {
    '@context': 'https://schema.org',
    '@type': isStay ? 'LodgingBusiness' : 'LocalBusiness',
    '@id': `${SITE_URL}/${encodeURIComponent(business.slug)}#business`,
    name: business.name.trim(),
    url: `${SITE_URL}/${encodeURIComponent(business.slug)}`,
    ...(business.heroImageUrl ? { image: business.heroImageUrl.startsWith('http') ? business.heroImageUrl : `${SITE_URL}${business.heroImageUrl}` } : {}),
    ...(business.contactPhone ? { telephone: business.contactPhone } : {}),
    ...(business.address || business.city ? { address: { '@type': 'PostalAddress', ...(business.address ? { streetAddress: business.address } : {}), ...(business.city ? { addressLocality: (business.city && canonicalCity(business.city)) ?? business.city } : {}), addressCountry: 'RO' } } : {}),
    ...(mapsUrl ? { hasMap: mapsUrl, sameAs: [mapsUrl] } : {}),
    ...(hasCoordinates ? { geo: { '@type': 'GeoCoordinates', latitude: business.latitude, longitude: business.longitude } } : {}),
    ...(business.rating && business.reviewCount && business.reviewCount > 0 ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: Number(business.rating), reviewCount: business.reviewCount } } : {}),
  } : null

  return (
    <div className="min-h-dvh bg-[var(--surface-muted)]">
      {businessJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(businessJsonLd) }} />}
      <PublicHeader />
      {preview && <div className="px-3 sm:px-6"><BusinessPreviewNotice onboardingDone={business.onboardingDone} onboardingStep={business.onboardingStep} accountActive={business.accountActive} /></div>}

      <div className="mx-auto max-w-[1200px] px-3 pt-3 sm:px-6 sm:pt-7">
        <section className="relative isolate overflow-hidden rounded-xl bg-[var(--brand-ink)] shadow-[var(--shadow-card)] sm:rounded-[20px]">
          {business.heroImageUrl && (
            <Image src={business.heroImageUrl} unoptimized={business.heroImageUrl.startsWith('/api/storage/public/')} alt={business.name} fill sizes="(min-width: 1200px) 1152px, 100vw" className="object-cover" style={heroImageStyle(business.heroImagePosition)} priority quality={95} />
          )}
          {business.heroImageUrl
            ? <div aria-hidden className="absolute inset-0 bg-[linear-gradient(0deg,#081827C9_0%,#08182791_38%,#08182747_61%,transparent_88%)] sm:bg-[radial-gradient(ellipse_72%_119%_at_0%_85%,#081827D4_0%,#08182799_39%,#08182740_69%,transparent_100%)]" />
            : <div aria-hidden className="absolute -right-20 -top-20 size-80 rotate-45 rounded-[40%] border-[52px] opacity-30 shadow-[0_0_0_24px_#0f2942,0_0_0_58px_#ffffff20] sm:-top-36 sm:size-[530px] sm:border-[78px]" style={{ borderColor: business.brandColor || 'var(--brand-teal)' }} />}
          <div className={`relative flex max-w-2xl flex-col justify-end p-4 text-white sm:p-8 lg:p-10 ${business.heroImageUrl ? 'min-h-[280px] sm:min-h-[360px]' : 'min-h-[210px] sm:min-h-[250px]'}`}>
            <div className="flex items-center gap-3">
              {!business.heroImageUrl && <span aria-hidden className="grid size-11 shrink-0 place-items-center rounded-xl border border-white/20 bg-white/10 text-lg font-bold">{initials}</span>}
              <p className="rounded-full border border-white/20 bg-[#0F2942]/55 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">{CATEGORY_LABEL[business.category]}</p>
            </div>
            <h1 translate="no" className="mt-3 text-balance text-3xl font-bold leading-tight tracking-tight [text-shadow:0_1px_6px_#0009] [overflow-wrap:anywhere] sm:text-4xl lg:text-5xl">{business.name}</h1>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-2 text-sm text-white [text-shadow:0_1px_4px_#000c]">
              {(business.address || business.city) && <span className="flex min-w-0 items-center gap-1.5 [overflow-wrap:anywhere]"><MapPin size={16} className="shrink-0" />{business.address ?? business.city}</span>}
              {business.rating && <span className="flex items-center gap-1.5"><Star size={15} fill="#facc15" color="#facc15" />{business.rating.toString()} · {business.reviewCount ?? 0} recenzii</span>}
            </div>
            <div className="mt-5 flex flex-wrap items-center gap-2 [&>span]:min-w-0 [&>span]:flex-wrap [&>span>button]:rounded-lg [&>span>button]:px-3 [&>span>button]:text-xs [&>span>button]:sm:text-sm">
              {(canBook || isStay) && <a href={isStay ? `/${slug}/rezerva` : '#rezervare'} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-white px-5 py-3 text-sm font-bold text-[var(--brand-ink)] transition-colors hover:bg-[var(--accent-soft)] sm:w-auto">
                <CalendarCheck2 size={17} /> {bookingLabel} <ArrowRight size={16} />
              </a>}
              {business.contactPhone && <a href={`tel:${business.contactPhone}`} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-white/30 bg-black/35 px-3 py-2.5 text-xs font-medium text-white backdrop-blur transition hover:bg-black/50 sm:text-sm"><Phone size={15} /> Sună acum</a>}
              {!preview && canBook && <ShareBookingLink businessName={business.name} url={`${SITE_URL}/${encodeURIComponent(business.slug)}/rezerva`} />}
            </div>
          </div>
        </section>
      </div>

      <main className="mx-auto grid min-w-0 max-w-[1200px] grid-cols-1 gap-4 px-3 py-4 sm:gap-6 sm:px-6 sm:py-6 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">
        <div className="min-w-0 space-y-5">
          {!isStay && <section className={'card min-w-0 overflow-hidden p-4 sm:p-7' + (canBook && !preview ? ' hidden lg:block' : '')}>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{canBook ? 'Servicii disponibile' : 'Servicii'}</h2>
              {canBook && <span className="shrink-0 rounded-full px-3 py-1 text-xs font-semibold" style={{ background: accentSoft }}>{services.length} {services.length === 1 ? 'serviciu' : 'servicii'}</span>}
            </div>
            {paused && services.length ? <ul className="divide-y divide-slate-100">{services.map(service => <li key={service.id} className="flex items-center justify-between gap-3 py-3 text-sm"><span>{service.name}</span><span>{service.durationMin ? service.durationMin + ' min' : ''}</span></li>)}</ul> : !canBook ? (
              <p className="text-sm text-gray-500">Momentan nu sunt servicii publicate.</p>
            ) : (
              <div className="grid min-w-0 gap-2 sm:grid-cols-2">
                {services.map((service) => (
                  <SelectServiceButton key={service.id} serviceId={service.id} className="group flex min-w-0 flex-col rounded-xl border border-[var(--border-soft)] bg-white p-4 text-left transition hover:border-[var(--brand-teal)] hover:bg-[var(--surface-muted)]">
                    <div className="flex w-full min-w-0 flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 translate="no" className="font-semibold [overflow-wrap:anywhere]">{service.name}</h3>
                        <p className="mt-1 flex items-center gap-1.5 text-xs text-gray-500"><Clock3 size={13} />{service.durationMin ? `${service.durationMin} minute` : 'Durată flexibilă'}</p>
                      </div>
                      {business.showServicePrices && service.price !== null && <span className="shrink-0 text-right text-sm font-semibold">{service.price.toString()} lei{cnasOptions?.serviceIds.includes(service.id) && <span className="block text-xs font-normal text-gray-500">tarif privat</span>}</span>}
                    </div>
                    {cnasOptions?.serviceIds.includes(service.id) && <p className="mt-1 text-xs font-medium text-teal-800">CNAS la cerere</p>}
                    <p className="mt-auto flex items-center gap-1 pt-4 text-xs font-semibold text-[var(--accent-hover)] group-hover:underline">Alege serviciul <ArrowRight size={13} /></p>
                  </SelectServiceButton>
                ))}
              </div>
            )}
          </section>}

          {business.photos.length > 0 && (
            <section className="card min-w-0 overflow-hidden p-4 sm:p-7">
              <h2 className="mb-4 text-xl font-bold tracking-tight">Galerie</h2>
              <BusinessPhotoGallery photos={business.photos.map(({ id, url }) => ({ id, url }))} businessName={business.name} />
            </section>
          )}

          <section className="card min-w-0 overflow-hidden p-4 sm:p-7">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <h2 className="text-xl font-bold tracking-tight">Recenzii {business.reviewCount ? `(${business.reviewCount})` : ''}</h2>
              {!preview && <div className="flex min-w-0 flex-wrap items-center gap-x-4 text-[var(--accent-hover)]">
                <Link href={`/${slug}/recenzie`} className="inline-flex min-h-11 items-center text-sm font-semibold hover:underline">Lasă o recenzie</Link>
                {reviewOnGoogle && <a href={reviewOnGoogle} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-sm font-semibold hover:underline">Recenzie pe Google</a>}
              </div>}
            </div>
            {business.reviews.length === 0 ? (
              <p className="text-sm text-gray-500">Nicio recenzie încă — fii primul!</p>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {business.reviews.map((review) => (
                  <article key={review.id} className="min-w-0 rounded-2xl border border-[var(--border-soft)] bg-white p-4">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="min-w-0 truncate font-medium">{review.source === 'bookeasy' ? publicReviewName(review.authorName) : review.authorName}</p>
                      <p className="flex shrink-0 gap-0.5">{Array.from({ length: 5 }).map((_, index) => <Star key={index} size={13} fill={index < review.rating ? '#eab308' : 'none'} color={index < review.rating ? '#eab308' : '#d1d5db'} />)}</p>
                    </div>
                    {review.comment && <p translate="no" className="break-words text-sm leading-relaxed text-gray-600">{review.comment}</p>}
                    {review.verifiedByGoogle && <p className="mt-2 flex items-center gap-1 text-xs font-medium text-teal-700"><CheckCircle2 size={13} /> Recenzie verificată prin rezervare</p>}
                    <p className="mt-2 text-xs text-gray-400">{review.createdAt.toLocaleDateString('ro-RO', { dateStyle: 'medium', timeZone: 'Europe/Bucharest' })}</p>
                    {review.reply && <div className="mt-3 rounded-xl p-3" style={{ background: accentSoft }}><p className="mb-1 text-xs font-medium" style={{ color: accent }}>Răspunsul afacerii</p><p className="break-words text-sm text-gray-600">{review.reply}</p></div>}
                  </article>
                ))}
              </div>
            )}
          </section>

          <NearbyBusinesses businessId={business.id} />
        </div>

        <div className="order-first min-w-0 space-y-4 lg:order-last">
          {canBook && !preview && (
            <section id="rezervare" aria-label={bookingLabel} className="card min-w-0 scroll-mt-24 overflow-hidden p-4 sm:p-6">
              <BookingFlow
                businessId={business.id}
                businessSlug={business.slug}
                category={business.category}
                isMultiPractitioner={requiresPublicPractitioner(business)}
                accentColor={accent}
                accentSoftColor={accentSoft}
                services={publicBookingServices(business)}
                cnasOptions={cnasOptions}
                initialServiceId={firstQueryValue(query.serviciu)}
                initialSlot={firstQueryValue(query.ora)}
                variant="panel"
              />
            </section>
          )}
          <aside className="card min-w-0 overflow-hidden p-4 sm:p-5">
            <BackLink href="/harta" label="Înapoi la hartă" />
            <div className="mt-5 border-t border-[var(--border-soft)] pt-5">
              {canBook && preview && <>
              <h2 className="font-semibold">Programare simplă și rapidă</h2>
              <p className="mt-1 text-sm leading-relaxed text-gray-500">Alege serviciul și ora potrivită, apoi confirmă cu numărul tău de telefon.</p>
              <Link href={`/${business.slug}/rezerva`} className="btn-primary mt-5 flex w-full items-center justify-center gap-2">{bookingLabel} <ArrowRight size={15} /></Link>
              </>}
              {isStay && <>
                <h2 className="text-lg font-bold tracking-tight">Planifică sejurul</h2>
                <p className="ui-muted mt-1 text-sm leading-relaxed">Alege perioada și numărul de oaspeți. Unitatea de cazare îți confirmă direct disponibilitatea și prețul.</p>
                <Link href={`/${slug}/rezerva`} className="btn-primary mt-4 flex w-full items-center justify-center gap-2">{bookingLabel} <ArrowRight size={16} aria-hidden /></Link>
              </>}
              {!isStay && !canBook && <p className="text-sm text-gray-600">Rezervările online sunt momentan indisponibile.{business.contactPhone ? ' Sună pentru detalii.' : ''}</p>}
              {canBook && !preview && <p className="flex items-center gap-2 text-sm text-gray-600"><ShieldCheck size={16} style={{ color: accent }} /> Datele tale rămân protejate</p>}
              {business.contactPhone && <a href={`tel:${business.contactPhone}`} className="btn-secondary mt-3 flex w-full items-center justify-center gap-2"><Phone size={15} /> {business.contactPhone}</a>}
            </div>
            {hasCoordinates && <BusinessDirections name={business.name} address={business.address ?? business.city} latitude={business.latitude!} longitude={business.longitude!} />}
            {city && <Link href={cityCategoryPath(city.slug, business.category)} className="mt-4 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--brand-teal-dark)] hover:underline">{CATEGORY_SEO[canonicalCategory(business.category) as PublicCategory]?.plural ?? 'Alte servicii'} în {city.name} <ArrowRight size={16} aria-hidden="true" /></Link>}
            {city && <Link href={publicCityPath(city.slug)} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--brand-teal-dark)] hover:underline">Alte servicii in {city.name} <ArrowRight size={16} aria-hidden="true" /></Link>}
          </aside>
        </div>
      </main>

    </div>
  )
}
