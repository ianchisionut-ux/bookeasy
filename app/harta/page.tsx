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
    <main className="flex min-h-dvh flex-col bg-[var(--surface-muted)]">
      <PublicHeader />
      <div className="mx-auto w-full max-w-7xl px-4 pt-5 sm:px-6 sm:pt-8">
        <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Harta afacerilor cu rezervari online</h1>
        <p className="ui-muted mt-2 text-sm leading-relaxed">Gaseste servicii in apropiere si verifica orele disponibile.</p>
      </div>
      <MapClient />
      <section className="mx-auto w-full max-w-7xl px-4 pb-12 pt-4 sm:px-6" aria-labelledby="map-business-list">
        <h2 id="map-business-list" className="text-xl font-bold tracking-tight">Afaceri disponibile pe hartă</h2>
        {businesses.length > 0 ? (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {businesses.map((business) => (
              <li key={business.slug}>
                <Link href={`/${encodeURIComponent(business.slug)}`} className="flex min-h-12 items-center rounded-xl border border-[var(--border-soft)] bg-white px-4 py-2.5 text-sm font-semibold [overflow-wrap:anywhere] transition-colors hover:border-[var(--brand-teal)] hover:bg-[var(--brand-teal-soft)]">
                  {business.name}{business.city ? ` · ${business.city}` : ''}
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm ui-muted">Nu sunt încă afaceri cu locație confirmată pe hartă.</p>}
      </section>
    </main>
  )
}
