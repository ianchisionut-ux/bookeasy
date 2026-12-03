import Link from 'next/link'
import MapClient from './map-client'
import { PublicHeader } from '@/components/ui/public-header'
import { prisma } from '@/lib/prisma'
import { publicMarketplaceWhere } from '@/lib/public-marketplace'

export const dynamic = 'force-dynamic'

export default async function HartaPage() {
  const businesses = await prisma.business.findMany({
    where: { ...publicMarketplaceWhere, mapLocationConfirmed: true, latitude: { not: null }, longitude: { not: null } },
    select: { name: true, slug: true, city: true },
    orderBy: { name: 'asc' },
    take: 24,
  })

  return (
    <main className="min-h-screen flex flex-col">
      <PublicHeader />
      <div className="px-6 py-4 border-b border-[var(--border-soft)] bg-white">
        <h1 className="text-xl font-semibold">Harta afacerilor cu rezervari online</h1>
        <p className="text-sm text-gray-500">Gaseste servicii in apropiere si verifica orele disponibile.</p>
      </div>
      <MapClient />
      <section className="mx-auto w-full max-w-7xl px-6 pb-12 pt-4" aria-labelledby="map-business-list">
        <h2 id="map-business-list" className="text-lg font-semibold">Afaceri disponibile pe hartă</h2>
        {businesses.length > 0 ? (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {businesses.map((business) => (
              <li key={business.slug}>
                <Link href={`/${encodeURIComponent(business.slug)}`} className="flex min-h-11 items-center rounded-xl border border-[var(--border-soft)] bg-white px-4 py-2 text-sm text-[var(--brand-teal-dark)] hover:underline">
                  {business.name}{business.city ? ` · ${business.city}` : ''}
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm text-gray-500">Nu sunt încă afaceri cu locație confirmată pe hartă.</p>}
      </section>
    </main>
  )
}
