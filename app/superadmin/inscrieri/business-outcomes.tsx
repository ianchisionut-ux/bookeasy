import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { CATEGORY_LABEL, type BusinessCategory } from '@/lib/business-categories'
import { prisma } from '@/lib/prisma'

type BusinessOutcome = {
  id: string
  name: string
  category: BusinessCategory
  createdAt: Date
  accountActive: boolean
  onboardingDone: boolean
  published: boolean
  hasBooking: boolean
  total: number
  configured: number
  publicCount: number
  withBooking: number
}

const date = new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest', day: '2-digit', month: 'short', year: 'numeric' })

export default async function BusinessOutcomes({ from, to }: { from: string; to: string }) {
  // Prisma stores UTC timestamps without a zone. Convert both local midnights
  // independently for DST and leave createdAt unwrapped for the index.
  const businesses = await prisma.$queryRaw<BusinessOutcome[]>`
    WITH cohort AS (
      SELECT b.id, b.name, b.category::text AS category, b."createdAt", b."accountActive", b."onboardingDone",
             b."publicListed" AND b."accountActive" AS published,
             EXISTS (
               SELECT 1 FROM "Booking" r
               WHERE r."businessId" = b.id AND r.status <> 'CANCELLED'
             ) AS "hasBooking"
      FROM "Business" b
      WHERE b."createdAt" >= (${from}::date::timestamp AT TIME ZONE 'Europe/Bucharest' AT TIME ZONE 'UTC')
        AND b."createdAt" < ((${to}::date + 1)::timestamp AT TIME ZONE 'Europe/Bucharest' AT TIME ZONE 'UTC')
    )
    SELECT cohort.*,
           (COUNT(*) OVER ())::int AS total,
           (COUNT(*) FILTER (WHERE "onboardingDone") OVER ())::int AS configured,
           (COUNT(*) FILTER (WHERE published) OVER ())::int AS "publicCount",
           (COUNT(*) FILTER (WHERE "hasBooking") OVER ())::int AS "withBooking"
    FROM cohort
    ORDER BY "createdAt" DESC, id DESC
    LIMIT 8
  `
  const summary = businesses[0]
  const counts = [
    ['Înscrise', summary?.total],
    ['Configurare finalizată', summary?.configured],
    ['Profil public', summary?.publicCount],
    ['Cu programări', summary?.withBooking],
  ] as const

  return (
    <section className="card min-w-0 p-4 sm:p-6" aria-labelledby="outcomes-title">
      <h2 id="outcomes-title" className="text-lg font-bold tracking-tight">Afaceri înscrise în perioada aleasă</h2>
      <p className="ui-muted mt-1 text-sm leading-relaxed">Starea actuală a afacerilor existente, din toate canalele de înscriere. „Cu programări” include afacerile cu cel puțin o programare neanulată, indiferent de data ei.</p>
      <dl className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {counts.map(([label, count]) => (
          <div key={label} className="flex flex-col justify-between rounded-xl bg-[var(--surface-muted)] p-3">
            <dt className="ui-muted text-xs font-medium">{label}</dt>
            <dd className="mt-1 text-2xl font-bold tabular-nums text-[var(--brand-ink)]">{(count ?? 0).toLocaleString('ro-RO')}</dd>
          </div>
        ))}
      </dl>
      {summary ? <>
        <h3 className="mt-5 text-sm font-semibold">Cele mai recente înscrieri</h3>
        <ul className="mt-1 divide-y divide-[var(--border-soft)]">
          {businesses.map(business => {
            const stage = !business.accountActive ? 'Suspendată' : !business.onboardingDone ? 'În configurare' : business.published ? 'Publicată' : 'Nepublicată'
            return (
              <li key={business.id}>
                <Link prefetch={false} href={`/superadmin/afaceri/${business.id}`} className="grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg py-3 hover:bg-[var(--surface-muted)] sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:px-2">
                  <div className="min-w-0">
                    <p translate="no" className="text-sm font-semibold [overflow-wrap:anywhere]">{business.name}</p>
                    <p className="ui-muted mt-0.5 text-xs">{CATEGORY_LABEL[business.category]} · <time dateTime={business.createdAt.toISOString()}>{date.format(business.createdAt)}</time></p>
                  </div>
                  <div className="col-start-1 row-start-2 text-xs sm:col-start-2 sm:row-start-1 sm:text-right">
                    <span className="font-semibold">{stage}</span>
                    {business.hasBooking && <span className="ml-2 text-[var(--accent-hover)] sm:ml-0 sm:mt-0.5 sm:block">Cu programări</span>}
                  </div>
                  <ChevronRight className="ui-muted col-start-2 row-span-2 row-start-1 sm:col-start-3 sm:row-span-1" size={17} aria-hidden />
                </Link>
              </li>
            )
          })}
        </ul>
      </> : <p className="ui-muted mt-4 text-sm">Nu există afaceri înscrise în perioada aleasă.</p>}
    </section>
  )
}
