import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, Lightbulb } from 'lucide-react'
import { PublicHeader } from '@/components/ui/public-header'
import { PublicFooter } from '@/components/ui/public-footer'
import { SIGNUP_CATEGORY_GROUPS } from '@/lib/business-categories'
import { CATEGORY_SEO, curiositiesPath } from '@/lib/category-seo'
import { jsonLd, publicMetadata, SITE_URL } from '@/lib/seo'
import { BOOKING_GUIDES } from '@/lib/booking-guides'

export const metadata: Metadata = publicMetadata(
  'Ghiduri pentru programări, rezervări online și cazare | BookEasy',
  'Află ce să întrebi înainte de o programare sau un sejur. Alege domeniul, citește exemplele și pregătește mesajul pentru afacere sau gazdă.',
  '/stiai-ca',
)

export default function CuriositiesIndex() {
  const categories = SIGNUP_CATEGORY_GROUPS.flatMap((group) => group.categories)
  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Descoperă', item: `${SITE_URL}/descopera` },
      { '@type': 'ListItem', position: 2, name: 'Ghiduri de programare și cazare', item: `${SITE_URL}/stiai-ca` },
    ],
  }
  const list = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Ghiduri de programare și cazare BookEasy',
    itemListElement: categories.map((category, index) => ({ '@type': 'ListItem', position: index + 1, url: `${SITE_URL}${curiositiesPath(category)}`, name: BOOKING_GUIDES[category].title })),
  }

  return (
    <div className="min-h-dvh bg-[var(--surface-muted)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(list) }} />
      <PublicHeader />
      <main className="mx-auto max-w-6xl px-4 pb-12 pt-6 sm:px-6 sm:pt-10">
        <p className="flex items-center gap-2 text-sm font-semibold text-[var(--brand-teal-dark)]"><Lightbulb size={18} aria-hidden="true" />Ghiduri de programare și cazare</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Ce să verifici înainte de rezervare</h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed ui-muted">Alege domeniul, citește exemplul practic și bifează întrebările care te interesează. Le poți copia într-un singur mesaj pentru afacere.</p>

        <div className="mt-8 space-y-10">
          {SIGNUP_CATEGORY_GROUPS.map((group) => {
            return (
              <section key={group.id} aria-labelledby={`grup-${group.id}`}>
                <h2 id={`grup-${group.id}`} className="text-xl font-bold tracking-tight sm:text-2xl">{group.label}</h2>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {group.categories.map((category) => (
                    <li key={category}>
                      <Link href={curiositiesPath(category)} className="card card-interactive group flex h-full flex-col p-5 hover:border-[var(--brand-teal)]">
                        <span className="self-start rounded-lg bg-[var(--brand-teal-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--brand-teal-dark)]">{CATEGORY_SEO[category].plural}</span>
                        <span className="mt-3 text-lg font-bold tracking-tight">{BOOKING_GUIDES[category].title}</span>
                        <span className="mt-2 text-sm ui-muted">{BOOKING_GUIDES[category].questions[0]}</span>
                        <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-semibold text-[var(--brand-teal-dark)]">Deschide ghidul <ArrowRight size={15} aria-hidden="true" /></span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
        </div>
      </main>
      <PublicFooter />
    </div>
  )
}
