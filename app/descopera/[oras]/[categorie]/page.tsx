import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import { cache } from 'react'
import { ArrowRight, Lightbulb, MapPin, Star } from 'lucide-react'
import { PublicHeader } from '@/components/ui/public-header'
import { PublicFooter } from '@/components/ui/public-footer'
import { bookingTerminology, categoryDatabaseValues, PUBLIC_CATEGORIES, type PublicCategory } from '@/lib/business-categories'
import { CATEGORY_SEO, categoryFromSlug, cityCategoryPath, curiositiesPath } from '@/lib/category-seo'
import { CURIOSITIES } from '@/lib/curiosities'
import { prisma } from '@/lib/prisma'
import { hasPublicOffer, publicOfferSelect, publicServices } from '@/lib/public-offers'
import { PUBLIC_CITY_DIRECTORY_PATH, publicCityPath, publicCitySlug, publicMarketplaceWhere } from '@/lib/public-marketplace'
import { jsonLd, onlineBookingAction, publicMetadata, SITE_URL } from '@/lib/seo'
import { listedMarketplaceCities } from '../../listed-cities'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ oras: string; categorie: string }> }

function decoded(value: string) {
  try { return decodeURIComponent(value) } catch { return '' }
}

const formatLei = (value: number) => `${new Intl.NumberFormat('ro-RO', { maximumFractionDigits: 0 }).format(value)} lei`

const loadPage = cache(async (citySlug: string, categorySlug: string) => {
  const category = categoryFromSlug(categorySlug)
  if (!citySlug || !category) return null
  const cities = await listedMarketplaceCities()
  const city = cities.find((item) => item.slug === citySlug)
  if (!city) return null

  const rows = await prisma.business.findMany({
    where: { ...publicMarketplaceWhere, city: { in: [...city.databaseNames] }, category: { in: categoryDatabaseValues(category) } },
    select: {
      name: true, slug: true, category: true, address: true, rating: true, reviewCount: true, showServicePrices: true,
      ...publicOfferSelect,
      services: {
        ...publicOfferSelect.services,
        select: { ...publicOfferSelect.services.select, name: true, price: true, durationMin: true },
        orderBy: { name: 'asc' },
      },
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  })
  const businesses = rows.map((business) => {
    const services = publicServices(business)
    const prices = business.showServicePrices
      ? services.map((service) => (service.price === null ? null : Number(service.price))).filter((price): price is number => price !== null && price > 0)
      : []
    return {
      name: business.name, slug: business.slug, category: business.category, address: business.address,
      rating: business.rating === null ? null : Number(business.rating),
      reviewCount: business.reviewCount ?? 0,
      canBook: hasPublicOffer(business),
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

function texts(cityName: string, category: PublicCategory, businesses: Array<{ priceFrom: number | null; services: string[]; rating: number | null; reviewCount: number }>) {
  const seo = CATEGORY_SEO[category]
  const count = businesses.length
  const prices = businesses.map((business) => business.priceFrom).filter((price): price is number => price !== null)
  const rated = businesses.filter((business) => business.rating && business.reviewCount > 0)
  const action = bookingTerminology(category).singular === 'rezervare' ? 'rezervi online' : 'te programezi online'
  const heading = `${seo.plural} în ${cityName}`
  const answer = `În ${cityName} găsești ${count} ${count === 1 ? 'afacere' : 'afaceri'} din categoria ${seo.plural.toLocaleLowerCase('ro-RO')} cu programare online pe BookEasy. Vezi orele libere și ${action} direct din pagina afacerii, fără telefoane.`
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
  return publicMetadata(`${heading} | Programări online | BookEasy`, answer, cityCategoryPath(data.city.slug, data.category))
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
  const curiosities = CURIOSITIES.find((item) => item.category === category)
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
    <div className="themed-static-bg min-h-screen">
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
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-gray-700">{answer}</p>
        {facts && <p className="mt-2 max-w-3xl text-sm leading-relaxed text-gray-600">{facts}</p>}

        <section aria-labelledby="lista-afaceri" className="mt-8">
          <h2 id="lista-afaceri" className="text-xl font-semibold sm:text-2xl">{businesses.length === 1 ? 'Afacerea' : `Cele ${businesses.length} afaceri`} din {city.name}</h2>
          <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {businesses.map((business) => {
              const businessPath = `/${encodeURIComponent(business.slug)}`
              return (
                <li key={business.slug} className="card flex min-w-0 flex-col p-4 sm:p-5">
                  <h3 className="break-words text-lg font-semibold"><Link href={businessPath} className="hover:underline">{business.name}</Link></h3>
                  <p className="mt-2 flex items-start gap-2 text-sm text-gray-600"><MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{business.address || city.name}</p>
                  {business.rating && business.reviewCount > 0 && <p className="mt-1 flex items-center gap-1.5 text-sm text-gray-600"><Star size={15} fill="#facc15" color="#facc15" aria-hidden="true" />{business.rating.toLocaleString('ro-RO', { maximumFractionDigits: 1 })} · {business.reviewCount} recenzii</p>}
                  {business.services.length > 0 && <p className="mt-2 break-words text-sm text-gray-600">{business.services.join(' · ')}</p>}
                  {business.priceFrom !== null && <p className="mt-1 text-sm font-medium text-gray-800">De la {formatLei(business.priceFrom)}</p>}
                  <div className="mt-auto pt-4">
                    <Link href={business.canBook ? `${businessPath}/rezerva` : businessPath} className="btn-primary inline-flex min-h-11 items-center gap-2 px-4 text-sm">
                      {business.canBook ? onlineBookingAction(business.category) : 'Vezi profilul'} <ArrowRight size={16} aria-hidden="true" />
                    </Link>
                  </div>
                </li>
              )
            })}
          </ul>
        </section>

        <section aria-labelledby="intrebari" className="mt-10 border-t border-[var(--border-soft)] pt-8">
          <h2 id="intrebari" className="text-xl font-semibold sm:text-2xl">Întrebări despre {seo.short} în {city.name}</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <div className="card p-4 sm:p-5">
              <h3 className="font-semibold">Cum mă programez online?</h3>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">Alegi afacerea, serviciul și una dintre orele libere afișate, apoi lași numele și telefonul. Programarea ajunge direct la afacere, iar plata serviciului se face la locație.</p>
            </div>
            {serviceNames.length > 0 && <div className="card p-4 sm:p-5">
              <h3 className="font-semibold">Ce servicii găsesc?</h3>
              <p className="mt-2 break-words text-sm leading-relaxed text-gray-600">Printre serviciile publicate în {city.name} se numără: {serviceNames.join(', ')}.</p>
            </div>}
            <div className="card p-4 sm:p-5">
              <h3 className="font-semibold">Pot anula sau muta programarea?</h3>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">Da. Din linkul de confirmare primit de la afacere poți confirma, cere reprogramarea sau anula. Poți și suna direct afacerea, telefonul e pe pagina ei.</p>
            </div>
          </div>
        </section>

        {curiosities && <section aria-labelledby="stiai-ca" className="mt-10 rounded-3xl bg-[var(--brand-teal-dark)] p-5 text-white sm:p-8">
          <h2 id="stiai-ca" className="flex items-center gap-2 text-xl font-semibold sm:text-2xl"><Lightbulb size={22} aria-hidden="true" />Știai că? Curiozități despre {curiosities.topic}</h2>
          <p className="mt-2 max-w-2xl text-sm text-white/80">Trei lucruri scurte și verificate, pe care le poți afla în 30 de secunde.</p>
          <Link href={curiositiesPath(category)} className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-[var(--brand-teal-dark)]">Citește curiozitățile <ArrowRight size={16} aria-hidden="true" /></Link>
        </section>}

        {otherCategories.length > 0 && <nav aria-labelledby="alte-categorii" className="mt-10">
          <h2 id="alte-categorii" className="text-lg font-semibold">Alte categorii în {city.name}</h2>
          <ul className="mt-3 flex flex-wrap gap-2">
            {otherCategories.map((item) => <li key={item}><Link href={cityCategoryPath(city.slug, item)} className="inline-flex min-h-11 items-center rounded-full border border-[var(--border-soft)] bg-white px-4 text-sm font-medium hover:border-[var(--brand-teal-dark)]">{CATEGORY_SEO[item].plural}</Link></li>)}
          </ul>
        </nav>}
      </main>
      <PublicFooter />
    </div>
  )
}
