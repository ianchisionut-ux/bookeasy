import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import { cache } from 'react'
import { ArrowRight, Lightbulb, MapPin, Star } from 'lucide-react'
import { PublicHeader } from '@/components/ui/public-header'
import { PublicFooter } from '@/components/ui/public-footer'
import { bookingTerminology, categoryDatabaseValues, isAccommodationCategory, PUBLIC_CATEGORIES, type PublicCategory } from '@/lib/business-categories'
import { CATEGORY_SEO, categoryFromSlug, cityCategoryPath, curiositiesPath } from '@/lib/category-seo'
import { BOOKING_GUIDES } from '@/lib/booking-guides'
import { prisma } from '@/lib/prisma'
import { marketplaceOfferSelect } from '@/lib/public-offers'
import { publicBookingServices } from '@/lib/public-booking-services'
import { LocalOffers } from '../../local-offers'
import { PUBLIC_CITY_DIRECTORY_PATH, publicCityPath, publicCitySlug, publicMarketplaceWhere } from '@/lib/public-marketplace'
import { jsonLd, onlineBookingAction, publicMetadata, SITE_URL } from '@/lib/seo'
import { listedMarketplaceCities } from '../../listed-cities'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ oras: string; categorie: string }> }

function decoded(value: string) {
  try { return decodeURIComponent(value) } catch { return '' }
}

const formatLei = (value: number) => `${new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 2 }).format(value)} lei`

const loadPage = cache(async (citySlug: string, categorySlug: string) => {
  const category = categoryFromSlug(categorySlug)
  if (!citySlug || !category) return null
  const cities = await listedMarketplaceCities()
  const city = cities.find((item) => item.slug === citySlug)
  if (!city) return null

  const rows = await prisma.business.findMany({
    where: { ...publicMarketplaceWhere, city: { in: [...city.databaseNames] }, category: { in: categoryDatabaseValues(category) } },
    select: {
      name: true, slug: true, category: true, address: true, rating: true, reviewCount: true,
      ...marketplaceOfferSelect,
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  })
  const businesses = rows.map((business) => {
    const services = publicBookingServices(business)
    const prices = services.flatMap(item => item.price && item.price > 0 ? [item.price] : [])
    return {
      name: business.name, slug: business.slug, category: business.category, address: business.address,
      rating: business.rating === null ? null : Number(business.rating),
      reviewCount: business.reviewCount ?? 0,
      offers: services,
      canBook: isAccommodationCategory(business.category) || services.length > 0,
      services: services.slice(0, 3).map(({ name }) => name.trim()).filter(Boolean),
      priceFrom: prices.length ? Math.min(...prices) : null,
    }
  })
  if (!businesses.length) return null

  // Other categories with businesses in the same city, for internal links.
  const others = await prisma.business.groupBy({
    by: ['category'],
    where: { ...publicMarketplaceWhere, city: { in: [...city.databaseNames] } },
  })
  const otherCategories = [...new Set(others.map(({ category: value }) => PUBLIC_CATEGORIES.find((item) => categoryDatabaseValues(item).includes(value as never))).filter((value): value is PublicCategory => Boolean(value) && value !== category))]
  return { city, category, businesses, otherCategories }
})

function texts(cityName: string, category: PublicCategory, businesses: Array<{ priceFrom: number | null; canBook: boolean; rating: number | null; reviewCount: number }>) {
  const seo = CATEGORY_SEO[category]
  const count = businesses.length
  const prices = businesses.map((business) => business.priceFrom).filter((price): price is number => price !== null)
  const rated = businesses.filter((business) => business.rating && business.reviewCount > 0)
  const action = bookingTerminology(category).singular === 'rezervare' ? 'rezervi online' : 'te programezi online'
  const heading = `${seo.plural} în ${cityName}`
  if (isAccommodationCategory(category)) {
    const answer = `Cauți cazare în ${cityName}? Alege o proprietate, perioada și numărul de persoane. Gazda îți confirmă direct disponibilitatea și prețul.`
    return { heading, answer, facts: '', description: answer }
  }
  const bookable = businesses.filter(item => item.canBook).length
  const answer = `În ${cityName} găsești ${count} ${count === 1 ? 'afacere' : 'afaceri'} din categoria ${seo.plural.toLocaleLowerCase('ro-RO')}. ` +
    (bookable ? `Alege un serviciu pentru a vedea orele libere. Poți să ${action} ${bookable === count ? 'direct pe BookEasy' : 'la ' + bookable + ' dintre ele'}.` : 'Deschide profilul pentru datele de contact.')
  const facts = [
    prices.length ? `Prețurile publicate pornesc de la ${formatLei(Math.min(...prices))}.` : null,
    rated.length ? `${rated.length} ${rated.length === 1 ? 'afacere are' : 'afaceri au'} recenzii publice.` : null,
  ].filter(Boolean).join(' ')
  return { heading, answer, facts, description: `${answer} ${facts}`.trim() }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { oras, categorie } = await params
  const data = await loadPage(publicCitySlug(decoded(oras)), decoded(categorie))
  if (!data) return { title: 'Pagină indisponibilă | BookEasy', robots: { index: false, follow: true } }
  const { heading, answer } = texts(data.city.name, data.category, data.businesses)
  const topic = isAccommodationCategory(data.category) ? 'Cazare' : 'Programări online'
  return publicMetadata(`${heading} | ${topic} | BookEasy`, answer, cityCategoryPath(data.city.slug, data.category))
}

export default async function CityCategoryPage({ params }: Props) {
  const { oras, categorie } = await params
  const data = await loadPage(publicCitySlug(decoded(oras)), decoded(categorie))
  if (!data) notFound()
  const { city, category, businesses, otherCategories } = data
  const path = cityCategoryPath(city.slug, category)
  if (`/descopera/${oras}/${categorie}` !== path) permanentRedirect(path)
  const seo = CATEGORY_SEO[category]
  const { heading, answer, facts } = texts(city.name, category, businesses)
  const accommodation = isAccommodationCategory(category)
  const guide = BOOKING_GUIDES[category]
  const serviceNames = [...new Set(businesses.flatMap((business) => business.services))].slice(0, 10)

  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Orașe din România', item: `${SITE_URL}${PUBLIC_CITY_DIRECTORY_PATH}` },
      { '@type': 'ListItem', position: 2, name: city.name, item: `${SITE_URL}${publicCityPath(city.slug)}` },
      { '@type': 'ListItem', position: 3, name: seo.plural, item: `${SITE_URL}${path}` },
    ],
  }
  const list = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    '@id': `${SITE_URL}${path}#afaceri`,
    name: heading,
    numberOfItems: businesses.length,
    itemListElement: businesses.slice(0, 50).map((business, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: { '@id': `${SITE_URL}/${encodeURIComponent(business.slug)}#business`, name: business.name, url: `${SITE_URL}/${encodeURIComponent(business.slug)}` },
    })),
  }

  return (
    <div className="min-h-dvh bg-[var(--surface-muted)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(list) }} />
      <PublicHeader />
      <main className="mx-auto max-w-6xl px-4 pb-12 pt-6 sm:px-6 sm:pt-10">
        <nav aria-label="Locația paginii" className="flex flex-wrap items-center gap-2 text-sm">
          <Link href={PUBLIC_CITY_DIRECTORY_PATH} className="inline-flex min-h-11 items-center font-semibold text-[var(--brand-teal-dark)] hover:underline">Toate orașele</Link>
          <span aria-hidden="true">/</span>
          <Link href={publicCityPath(city.slug)} className="inline-flex min-h-11 items-center font-semibold text-[var(--brand-teal-dark)] hover:underline">{city.name}</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{seo.plural}</span>
        </nav>
        <h1 className="mt-2 break-words text-3xl font-bold tracking-tight sm:text-4xl">{heading}</h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-[var(--brand-ink)]">{answer}</p>
        {facts && <p className="mt-2 max-w-3xl text-sm leading-relaxed ui-muted">{facts}</p>}

        <section aria-labelledby="lista-afaceri" className="mt-8">
          <h2 id="lista-afaceri" className="text-xl font-bold tracking-tight sm:text-2xl">{accommodation ? 'Cazare' : businesses.length === 1 ? 'Afacerea' : `Cele ${businesses.length} afaceri`} {accommodation ? 'în' : 'din'} {city.name}</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {businesses.map((business) => {
              const businessPath = `/${encodeURIComponent(business.slug)}`
              return (
                <li key={business.slug} className="card flex min-w-0 flex-col p-4 sm:p-5">
                  <h3 className="break-words text-lg font-semibold"><Link href={businessPath} className="hover:underline">{business.name}</Link></h3>
                  <p className="mt-2 flex items-start gap-2 text-sm ui-muted"><MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{business.address || city.name}</p>
                  {business.rating && business.reviewCount > 0 && <p className="mt-1 flex items-center gap-1.5 text-sm ui-muted"><Star size={15} fill="#facc15" color="#facc15" aria-hidden="true" />{business.rating.toLocaleString('ro-RO', { maximumFractionDigits: 1 })} · {business.reviewCount} recenzii</p>}
                  {!accommodation && <LocalOffers slug={business.slug} offers={business.offers} />}
                  <div className="mt-auto pt-4">
                    <Link href={business.canBook ? `${businessPath}/rezerva` : businessPath} className="btn-primary inline-flex min-h-11 w-full items-center gap-2 whitespace-normal px-4 text-sm sm:w-auto">
                      {business.canBook ? onlineBookingAction(business.category) : 'Vezi profilul'} <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        <section aria-labelledby="intrebari" className="mt-10 border-t border-[var(--border-soft)] pt-8">
          <h2 id="intrebari" className="text-xl font-bold tracking-tight sm:text-2xl">Întrebări despre {seo.short} în {city.name}</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <div className="card p-4 sm:p-5">
              <h3 className="font-semibold">{accommodation ? 'Cum cer disponibilitatea?' : 'Cum mă programez online?'}</h3>
              <p className="mt-2 text-sm leading-relaxed ui-muted">
                {accommodation
                  ? 'Deschide profilul, apasă „Cere disponibilitatea” și completează sosirea, plecarea și numărul de persoane. Trimite mesajul pregătit de pe telefon.'
                  : 'Alegi afacerea, serviciul și una dintre orele libere afișate, apoi lași numele și telefonul. Programarea ajunge direct la afacere, iar plata serviciului se face la locație.'}
              </p>
            </div>
            {!accommodation && serviceNames.length > 0 && <div className="card p-4 sm:p-5">
              <h3 className="font-semibold">Ce servicii găsesc?</h3>
              <p className="mt-2 break-words text-sm leading-relaxed ui-muted">Printre serviciile publicate în {city.name} se numără: {serviceNames.join(', ')}.</p>
            </div>}
            <div className="card p-4 sm:p-5">
              <h3 className="font-semibold">{accommodation ? 'Când am rezervarea confirmată?' : 'Pot anula sau muta programarea?'}</h3>
              <p className="mt-2 text-sm leading-relaxed ui-muted">
                {accommodation
                  ? 'Cererea nu blochează o cameră. Așteaptă răspunsul gazdei și confirmă cu ea perioada, prețul total și condițiile de anulare.'
                  : 'Da. Din linkul de confirmare primit de la afacere poți confirma, cere reprogramarea sau anula. Poți și suna direct afacerea, telefonul e pe pagina ei.'}
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="stiai-ca" className="mt-10 rounded-[20px] bg-[var(--brand-ink)] p-5 text-white sm:p-8">
          <h2 id="stiai-ca" className="flex items-center gap-2 text-xl font-bold tracking-tight sm:text-2xl"><Lightbulb size={22} aria-hidden="true" />{guide.title}</h2>
          <p className="mt-2 max-w-2xl text-sm text-white/80">{guide.intro}</p>
          <Link href={curiositiesPath(category)} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-5 text-sm font-semibold text-[var(--brand-ink)] hover:bg-[var(--brand-teal-soft)]">Deschide ghidul <ArrowRight size={16} aria-hidden="true" /></Link>
        </section>

        {otherCategories.length > 0 && <nav aria-labelledby="alte-categorii" className="mt-10">
          <h2 id="alte-categorii" className="text-lg font-semibold">Alte categorii în {city.name}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {otherCategories.map((item) => <li key={item}><Link href={cityCategoryPath(city.slug, item)} className="inline-flex min-h-11 items-center rounded-lg border border-[var(--border-soft)] bg-white px-4 text-sm font-medium hover:border-[var(--brand-teal-dark)]">{CATEGORY_SEO[item].plural}</Link></li>)}
          </ul>
        </nav>}
      </main>
      <PublicFooter />
    </div>
  )
}
