import { isPublicCategory } from '@/lib/business-categories'
import MapClient from './map-client'
import { PublicHeader } from '@/components/ui/public-header'
import { prisma } from '@/lib/prisma'
import { publicMarketplaceWhere } from '@/lib/public-marketplace'

export const dynamic = 'force-dynamic'

export default async function HartaPage() {
  const businesses = await prisma.business.findMany({
    where: { ...publicMarketplaceWhere, mapLocationConfirmed: true, latitude: { not: null }, longitude: { not: null } },
    select: { name: true, slug: true, city: true, address: true, category: true, latitude: true, longitude: true, rating: true, reviewCount: true },
    orderBy: { name: 'asc' },
  })

  // One public snapshot for the pins, the accessible list and all filters.
  const pins = businesses.flatMap(({ latitude, longitude, category, rating, ...fields }) => {
    if (!isPublicCategory(category) || latitude == null || longitude == null ||
        !Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return []
    return [{ ...fields, latitude, longitude, category, rating: rating == null ? null : Number(rating) }]
  })

  return (
    <main className="flex min-h-dvh flex-col bg-[var(--surface-muted)]">
      <PublicHeader />
      <div className="mx-auto w-full max-w-7xl px-4 pt-5 sm:px-6 sm:pt-8">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Harta afacerilor cu rezervari online</h1>
        <p className="ui-muted mt-2 text-sm leading-relaxed">Gaseste servicii in apropiere si verifica orele disponibile.</p>
      </div>
      <MapClient pins={pins} />
    </main>
  )
}
