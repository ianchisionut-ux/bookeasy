import type { MetadataRoute } from 'next'
import { prisma } from '@/lib/prisma'
import { PUBLIC_CITY_DIRECTORY_PATH, publicCities, publicCity, publicCityPath, publicMarketplaceWhere } from '@/lib/public-marketplace'
import { cityCategoryPath, curiositiesPath } from '@/lib/category-seo'
import { CURIOSITIES } from '@/lib/curiosities'
import { GUIDE_UPDATED } from '@/lib/booking-guides'
import { SITE_URL as origin } from '@/lib/seo'
import { hasPublicOffer, publicOfferSelect } from '@/lib/public-offers'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const businesses = await prisma.business.findMany({
    where: publicMarketplaceWhere,
    select: { slug: true, city: true, category: true, ...publicOfferSelect },
    orderBy: { slug: 'asc' },
    // At most two URLs per business, with room for the city directory.
    take: 24_800,
  })

  const bookable = businesses.filter(hasPublicOffer)
  const pages: MetadataRoute.Sitemap = [
    { url: `${origin}/descopera`, changeFrequency: 'daily', priority: 1 },
    { url: `${origin}${PUBLIC_CITY_DIRECTORY_PATH}`, changeFrequency: 'daily' },
    { url: `${origin}/harta`, changeFrequency: 'daily', priority: 0.7 },
    { url: `${origin}/pentru-afaceri`, changeFrequency: 'monthly', priority: 0.7 },
    { url: `${origin}/contact`, changeFrequency: 'monthly', priority: 0.5 },
    { url: `${origin}/stiai-ca`, lastModified: GUIDE_UPDATED, changeFrequency: 'monthly', priority: 0.6 },
    ...CURIOSITIES.map(({ category }) => ({ url: `${origin}${curiositiesPath(category)}`, lastModified: GUIDE_UPDATED, changeFrequency: 'monthly' as const, priority: 0.6 })),
  ]
  // One page per city and category that has at least one published business.
  const cityCategories = new Map<string, string>()
  for (const business of businesses) {
    const city = publicCity(business.city)
    if (!city) continue
    const path = cityCategoryPath(city.slug, business.category)
    if (path !== publicCityPath(city.slug)) cityCategories.set(path, path)
  }
  return [
    ...pages,
    ...publicCities(businesses).slice(0, 50_000 - pages.length - cityCategories.size - businesses.length - bookable.length).map(({ slug }) => ({
      url: `${origin}${publicCityPath(slug)}`,
      changeFrequency: 'daily' as const,
    })),
    ...[...cityCategories.values()].map((path) => ({
      url: `${origin}${path}`,
      changeFrequency: 'daily' as const,
      priority: 0.9,
    })),
    ...businesses.map(({ slug }) => ({
      url: `${origin}/${encodeURIComponent(slug)}`,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    ...bookable.map(({ slug }) => ({
      url: `${origin}/${encodeURIComponent(slug)}/rezerva`,
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
  ]
}
