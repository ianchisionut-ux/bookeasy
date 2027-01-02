import Link from 'next/link'
import { jsonLd } from '@/lib/seo'
import { prisma } from '@/lib/prisma'
import { marketplaceOfferSelect } from '@/lib/public-offers'
import { publicBookingServices } from '@/lib/public-booking-services'
import MarketplaceClient from './marketplace-client'
import { PublicFooter } from '@/components/ui/public-footer'
import { PUBLIC_CITY_DIRECTORY_PATH, publicCities, publicCityPath, publicMarketplaceWhere } from '@/lib/public-marketplace'

export const dynamic = 'force-dynamic'

// Shown on the page and mirrored exactly in FAQPage structured data.
const FAQ = [
  { q: 'Cât costă să mă programez prin BookEasy?', a: 'Nimic. Programarea online e gratuită pentru clienți. Plătești doar serviciul, direct la afacere.' },
  { q: 'Trebuie să îmi fac cont?', a: 'Nu. Pentru o programare ajung numele și numărul de telefon. Contul e opțional.' },
  { q: 'Cum anulez sau mut o programare?', a: 'Din linkul de confirmare primit de la afacere poți confirma, cere reprogramarea sau anula. Poți și suna direct afacerea, telefonul e pe pagina ei.' },
  { q: 'În ce orașe pot face programări?', a: 'În orașele unde afacerile și-au publicat pagina pe BookEasy. Lista completă e în pagina Orașe, iar în fiecare oraș găsești afacerile grupate pe categorii.' },
  { q: 'Am o afacere. Cum apar pe BookEasy?', a: 'Din pagina Pentru afaceri îți creezi contul și pagina de programări, apoi o publici în Descoperă ca să te găsească clienții din orașul tău.' },
]
const faqSchema = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map((item) => ({ '@type': 'Question', name: item.q, acceptedAnswer: { '@type': 'Answer', text: item.a } })),
}

export default async function DiscoverPage() {
  const businesses = await prisma.business.findMany({
    where: publicMarketplaceWhere,
    select: {
      slug: true, name: true, category: true, city: true, address: true, rating: true, reviewCount: true, heroImageUrl: true, heroImagePosition: true,
      ...marketplaceOfferSelect,
    },
    orderBy: { name: 'asc' },
  })
  const cities = publicCities(businesses)

  return (
    <>
      <MarketplaceClient businesses={businesses.map(({ services, resources, showServicePrices, ...business }) => ({
        ...business,
        offers: publicBookingServices({ category: business.category, services, resources, showServicePrices })
          .map(({ id, name, durationMin, price }) => ({ id, name, durationMin, price })),
        rating: business.rating === null ? null : Number(business.rating),
      }))} />
      <section aria-labelledby="intrebari-frecvente" className="marketplace-container pb-12 pt-8">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(faqSchema) }} />
        <h2 id="intrebari-frecvente" className="text-2xl font-bold sm:text-3xl">Întrebări frecvente</h2>
        <div className="mt-5 grid items-start gap-3 md:grid-cols-2">
          {FAQ.map((item) => (
            <details key={item.q} className="card group p-4 sm:p-5">
              <summary className="cursor-pointer flex list-none items-center justify-between gap-5 font-semibold marker:hidden after:text-xl after:text-[var(--accent)] after:content-['＋'] group-open:after:content-['−']">{item.q}</summary>
              <p className="mt-2 text-sm leading-relaxed text-gray-600">{item.a}</p>
            </details>
          ))}
        </div>
        <p className="mt-4 text-sm text-gray-600">Ce merită să întrebi înainte de rezervare? <Link href="/stiai-ca" className="font-semibold text-[var(--brand-teal-dark)] hover:underline">Vezi ghidurile de programare</Link></p>
      </section>
      <PublicFooter cityNavigation={(
        <nav id="orase" aria-label="Programări pe orașe" className="mx-auto mb-3 flex max-w-[var(--container-max)] flex-wrap items-center gap-x-4 border-b border-white/10">
          <h2 className="text-xs font-semibold text-[#58DEE0]">Programări pe orașe</h2>
          <ul className="flex flex-wrap gap-x-3 text-xs text-white/80">
            {cities.slice(0, 12).map((city, index) => (
              <li key={city.slug} className={index >= 4 ? 'hidden sm:block' : undefined}>
                <Link href={publicCityPath(city.slug)} className="inline-flex min-h-11 items-center hover:underline">
                  {city.name}
                </Link>
              </li>
            ))}
            <li>
              <Link href={PUBLIC_CITY_DIRECTORY_PATH} className="inline-flex min-h-11 items-center font-semibold hover:underline">
                Toate orașele
              </Link>
            </li>
          </ul>
        </nav>
      )} />
    </>
  )
}
