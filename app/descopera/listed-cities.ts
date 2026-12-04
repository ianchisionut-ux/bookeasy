import { cache } from 'react'
import { prisma } from '@/lib/prisma'
import { publicCities, publicMarketplaceWhere } from '@/lib/public-marketplace'

export const listedMarketplaceCities = cache(async () => {
  const cities = await prisma.business.groupBy({
    by: ['city'],
    where: { ...publicMarketplaceWhere, city: { not: null } },
  })
  return publicCities(cities)
})
