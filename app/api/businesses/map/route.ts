import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { canonicalCategory, categoryDatabaseValues, PUBLIC_CATEGORIES, PUBLIC_CATEGORY_DATABASE_VALUES } from '@/lib/business-categories'

// Rută publică — nu necesită autentificare, doar date publice necesare hărții
export async function GET(req: NextRequest) {
  const requestedCategory = req.nextUrl.searchParams.get('category')
  const category = requestedCategory
    ? PUBLIC_CATEGORIES.find((item) => item === canonicalCategory(requestedCategory))
    : undefined
  const city = req.nextUrl.searchParams.get('city')

  const businesses = await prisma.business.findMany({
    where: {
      publicListed: true,
      accountActive: true,
      mapLocationConfirmed: true,
      latitude: { not: null },
      longitude: { not: null },
      // Hotel/Pensiune există în sistem (pot fi create din superadmin), dar nu apar
      // încă public — partea aia de produs nu e gata
      category: { in: category ? categoryDatabaseValues(category) : [...PUBLIC_CATEGORY_DATABASE_VALUES] },
      ...(city ? { city: { equals: city, mode: 'insensitive' } } : {}),
    },
    select: {
      id: true,
      name: true,
      slug: true,
      category: true,
      city: true,
      address: true,
      latitude: true,
      longitude: true,
      rating: true,
      reviewCount: true,
    },
  })

  return NextResponse.json({ businesses })
}
