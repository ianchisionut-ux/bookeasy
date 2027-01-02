import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import { cache } from 'react'
import { ArrowRight, MapPin } from 'lucide-react'
import { PublicHeader } from '@/components/ui/public-header'
import { PublicFooter } from '@/components/ui/public-footer'
import { CATEGORY_LABEL, isAccommodationCategory } from '@/lib/business-categories'
import { prisma } from '@/lib/prisma'
import { marketplaceOfferSelect } from '@/lib/public-offers'
import { publicBookingServices } from '@/lib/public-booking-services'
import { LocalOffers } from '../local-offers'
import { PUBLIC_CITY_DIRECTORY_PATH, publicCityPath, publicCitySlug, publicMarketplaceWhere, romanianPublicCities, withoutDiacritics } from '@/lib/public-marketplace'
import { citySeo, jsonLd, onlineBookingAction, publicMetadata, SITE_URL } from '@/lib/seo'
import { listedMarketplaceCities } from '../listed-cities'
import { cityCategoryPath } from '@/lib/category-seo'

export const dynamic = 'force-dynamic'

type CityPageProps = { params: Promise<{ oras: string }> }

function requestedSlug(value: string) {
  try {
    return publicCitySlug(decodeURIComponent(value))
  } catch {
    return ''
  }
}

const loadCity = cache(async (slug: string) => {
  if (!slug) return null
  const listed = (await listedMarketplaceCities()).find((item) => item.slug === slug)
  const city = listed ?? romanianPublicCities.find((item) => item.slug === slug)
  if (!city) return null

  const rows = listed ? await prisma.business.findMany({
    where: { ...publicMarketplaceWhere, city: { in: [...listed.databaseNames] } },
    select: {
      name: true, slug: true, category: true, address: true,
      ...marketplaceOfferSelect,
    },
    orderBy: [{ name: 'asc' }, { id: 'asc' }],
  }) : []
  const businesses = rows.map(({ services, resources, showServicePrices, ...business }) => {
    const offers = publicBookingServices({ category: business.category, services, resources, showServicePrices })
    return { ...business, offers, canBook: isAccommodationCategory(business.category) || offers.length > 0, services: offers.slice(0, 3).map(({ name }) => name) }
  })
  const seo = businesses.length ? citySeo(city.name, businesses.map(({ category }) => category)) : {
    heading: `Servicii in ${city.name}`,
    description: `Momentan nu sunt afaceri cu programari online publicate in ${city.name}. Poti vedea serviciile disponibile in alte orase.`,
  }
  return { city, businesses, seo }
})

export async function generateMetadata({ params }: CityPageProps): Promise<Metadata> {
  const data = await loadCity(requestedSlug((await params).oras))
  if (!data) return { title: 'Oras indisponibil | BookEasy', robots: { index: false, follow: true } }
  const metadata = publicMetadata(`${data.seo.heading} | BookEasy`, data.seo.description, publicCityPath(data.city.slug))
  return data.businesses.length ? metadata : { ...metadata, robots: { index: false, follow: true } }
}

export default async function CityPage({ params }: CityPageProps) {
  const { oras } = await params
  const data = await loadCity(requestedSlug(oras))
  if (!data) notFound()
  const { city, businesses, seo } = data
  const path = publicCityPath(city.slug)
  if (oras !== city.slug) permanentRedirect(path)
  const categories = [...new Set(businesses.map((business) => withoutDiacritics(CATEGORY_LABEL[business.category])))]
  const serviceNames = [...new Set(businesses.flatMap((business) => business.services.map((name) => name.trim()).filter(Boolean)))].slice(0, 8)
  const hasStays = businesses.some((business) => isAccommodationCategory(business.category))
  const hasOtherServices = businesses.some((business) => !isAccommodationCategory(business.category))
  const businessesByCategory = [...new Set(businesses.map((business) => business.category))].map((category) => ({
    category,
    label: withoutDiacritics(CATEGORY_LABEL[category]),
    businesses: businesses.filter((business) => business.category === category),
  }))

  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Orase din Romania', item: `${SITE_URL}${PUBLIC_CITY_DIRECTORY_PATH}` },
      { '@type': 'ListItem', position: 2, name: city.name, item: `${SITE_URL}${path}` },
    ],
  }
  const businessList = businesses.length ? {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    '@id': `${SITE_URL}${path}#afaceri`,
    name: `Afaceri publicate in ${city.name}`,
    itemListElement: businesses.slice(0, 30).map((business, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: { '@id': `${SITE_URL}/${encodeURIComponent(business.slug)}#business`, name: business.name, url: `${SITE_URL}/${encodeURIComponent(business.slug)}` },
    })),
  } : null

  return (
    <div className="min-h-dvh bg-[var(--surface-muted)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs) }} />
      {businessList && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(businessList) }} />}
      <PublicHeader />
      <main className="mx-auto max-w-6xl px-4 pb-12 pt-6 sm:px-6 sm:pt-10">
        <nav aria-label="Locatia paginii" className="flex flex-wrap items-center gap-2 text-sm">
          <Link href={PUBLIC_CITY_DIRECTORY_PATH} className="inline-flex min-h-11 items-center font-semibold text-[var(--brand-teal-dark)] hover:underline">Toate orasele</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{city.name}</span>
        </nav>
        <h1 className="mt-2 break-words text-3xl font-bold tracking-tight sm:text-4xl">{seo.heading}</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed ui-muted sm:text-base">{seo.description}</p>

        {businesses.length ? <section aria-labelledby="city-businesses-heading" className="mt-8">
          <h2 id="city-businesses-heading" className="text-xl font-bold tracking-tight sm:text-2xl">Afaceri in {city.name}</h2>
          <div className="mt-5 space-y-8">
            {businessesByCategory.map(({ category, label, businesses: categoryBusinesses }) => <section key={category} aria-labelledby={`category-${category}`}>
              <h3 id={`category-${category}`} className="text-lg font-semibold"><Link href={cityCategoryPath(city.slug, category)} className="hover:underline">{label} in {city.name}</Link></h3>
              <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {categoryBusinesses.map((business) => {
                  const businessPath = `/${encodeURIComponent(business.slug)}`
                  return (
                    <li key={business.slug} className="card flex min-w-0 flex-col p-4 sm:p-5">
                      <p className="self-start rounded-lg bg-[var(--brand-teal-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)]">{withoutDiacritics(CATEGORY_LABEL[business.category])}</p>
                      <h4 className="mt-3 break-words text-lg font-bold tracking-tight"><Link href={businessPath} className="hover:underline">{business.name}</Link></h4>
                      <p className="mt-2 flex items-start gap-2 text-sm ui-muted"><MapPin size={16} className="mt-0.5 shrink-0" aria-hidden="true" />{business.address || city.name}</p>
                      {!isAccommodationCategory(business.category) && <LocalOffers slug={business.slug} offers={business.offers} />}
                      <div className="mt-auto pt-4">
                        <Link href={business.canBook ? `${businessPath}/rezerva` : businessPath} className="btn-primary inline-flex min-h-11 w-full items-center gap-2 whitespace-normal px-4 text-sm sm:w-auto">
                          {business.canBook ? onlineBookingAction(business.category) : 'Vezi profilul'} <ArrowRight size={16} aria-hidden="true" />
                        </Link>
                      </div>
                    </li>
                  )
                })}
              </ul>
            </section>)}
          </div>
        </section> : (
          <div className="mt-7 flex flex-wrap gap-3">
            <Link href={`${PUBLIC_CITY_DIRECTORY_PATH}#disponibile`} className="btn-primary inline-flex min-h-11 w-full items-center gap-2 whitespace-normal px-4 text-sm sm:w-auto">Vezi orasele cu rezervari <ArrowRight size={16} aria-hidden="true" /></Link>
            <Link href="/pentru-afaceri#creare-cont" className="btn-secondary inline-flex min-h-11 items-center px-4 text-sm">Adauga o afacere in {city.name}</Link>
          </div>
        )}
        {businesses.length > 0 && <section aria-labelledby="city-answers-heading" className="mt-10 border-t border-[var(--border-soft)] pt-8">
          <h2 id="city-answers-heading" className="text-xl font-bold tracking-tight sm:text-2xl">{hasStays ? 'Informatii utile pentru' : 'Despre programarile online in'} {city.name}</h2>
          <div className="mt-4 grid gap-3 md:grid-cols-2">
            <div className="card p-4 sm:p-5">
              <h3 className="font-semibold">Ce afaceri gasesc in {city.name}?</h3>
              <p className="mt-2 text-sm leading-relaxed ui-muted">Aici sunt {businesses.length} {businesses.length === 1 ? 'afacere publicata' : 'afaceri publicate'} in {city.name}. Categorii disponibile: {categories.map((name, i) => <span key={name}>{i ? ', ' : ''}{name}</span>)}. Deschide profilul unei afaceri pentru adresa, servicii si detalii.</p>
            </div>
            {serviceNames.length > 0 && <div className="card p-4 sm:p-5">
              <h3 className="font-semibold">Ce servicii pot alege?</h3>
              <p className="mt-2 break-words text-sm leading-relaxed ui-muted">Printre serviciile publicate in {city.name} se numara {serviceNames.join(', ')}. Oferta si intervalele se verifica pe pagina fiecarei afaceri.</p>
            </div>}
            {hasStays && <div className="card p-4 sm:p-5">
              <h3 className="font-semibold">Cum verific disponibilitatea unei cazari?</h3>
              <p className="ui-muted mt-2 text-sm leading-relaxed">Alege proprietatea, completeaza perioada si numarul de persoane, apoi trimite cererea de pe telefon. Gazda confirma direct disponibilitatea si pretul sejurului.</p>
            </div>}
            {hasOtherServices && <div className="card p-4 sm:p-5">
              <h3 className="font-semibold">Cum fac o rezervare online?</h3>
              <p className="mt-2 text-sm leading-relaxed ui-muted">Alege afacerea si apasa butonul de programare. Vezi serviciile si orele disponibile, apoi trimite solicitarea direct din pagina ei BookEasy.</p>
            </div>}
          </div>
        </section>}
      </main>
      <PublicFooter />
    </div>
  )
}
