import Link from 'next/link'
import { prisma } from '@/lib/prisma'
import { hasPublicOffer, publicOfferSelect } from '@/lib/public-offers'
import MarketplaceClient from './marketplace-client'
import { PublicFooter } from '@/components/ui/public-footer'
import { PUBLIC_CITY_DIRECTORY_PATH, publicCities, publicCityPath, publicMarketplaceWhere } from '@/lib/public-marketplace'

export const dynamic = 'force-dynamic'

export default async function DiscoverPage() {
  const businesses = await prisma.business.findMany({
    where: publicMarketplaceWhere,
    select: {
      slug: true, name: true, category: true, city: true, address: true, rating: true, reviewCount: true, heroImageUrl: true, heroImagePosition: true,
      ...publicOfferSelect,
    },
    orderBy: { name: 'asc' },
  })
  const cities = publicCities(businesses)

  return (
    <>
      <MarketplaceClient businesses={businesses.map(({ services, resources, ...business }) => ({
        ...business,
        canBook: hasPublicOffer({ category: business.category, services, resources }),
        rating: business.rating === null ? null : Number(business.rating),
      }))} />
      <PublicFooter cityNavigation={(
        <nav id="orase" aria-label="Programări pe orașe" className="mx-auto mb-3 flex max-w-6xl flex-wrap items-center gap-x-4 border-b border-white/10">
          <h2 className="text-xs font-semibold text-[var(--brand-green)]">Programări pe orașe</h2>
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
