import type { Metadata } from 'next'
import Link from 'next/link'
import { ArrowRight, Lightbulb } from 'lucide-react'
import { PublicHeader } from '@/components/ui/public-header'
import { PublicFooter } from '@/components/ui/public-footer'
import { PUBLIC_CATEGORY_GROUPS } from '@/lib/business-categories'
import { CATEGORY_SEO, curiositiesPath } from '@/lib/category-seo'
import { CURIOSITIES } from '@/lib/curiosities'
import { jsonLd, publicMetadata, SITE_URL } from '@/lib/seo'
import { curiosityHeadline } from './curiosity-card'

export const metadata: Metadata = publicMetadata(
  'Știai că? Curiozități din 28 de domenii | BookEasy',
  'Curiozități scurte și verificate despre păr, unghii, sport, animale, mașini, sănătate și altele, câte trei pe domeniu, de la BookEasy.',
  '/stiai-ca',
)

export default function CuriositiesIndex() {
  const byCategory = new Map(CURIOSITIES.map((item) => [item.category, item]))
  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Descoperă', item: `${SITE_URL}/descopera` },
      { '@type': 'ListItem', position: 2, name: 'Știai că?', item: `${SITE_URL}/stiai-ca` },
    ],
  }
  const list = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: 'Știai că? Curiozități BookEasy pe domenii',
    itemListElement: CURIOSITIES.map((item, index) => ({ '@type': 'ListItem', position: index + 1, url: `${SITE_URL}${curiositiesPath(item.category)}`, name: `Curiozități despre ${item.topic}` })),
  }

  return (
    <div className="themed-static-bg min-h-screen">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(list) }} />
      <PublicHeader />
      <main className="mx-auto max-w-6xl px-4 pb-12 pt-6 sm:px-6 sm:pt-10">
        <p className="flex items-center gap-2 text-sm font-semibold text-[var(--brand-teal-dark)]"><Lightbulb size={18} aria-hidden="true" />Știai că?</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Curiozități din 28 de domenii</h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-gray-700">Câte trei lucruri scurte despre fiecare tip de activitate cu programare de pe BookEasy: de la cât crește părul într-o lună până la de ce se tem câinii de artificii. Fiecare domeniu are pagina lui, cu legături către afacerile din orașul tău.</p>

        <div className="mt-8 space-y-10">
          {PUBLIC_CATEGORY_GROUPS.map((group) => {
            const items = group.categories.map((category) => byCategory.get(category)).filter((item): item is NonNullable<typeof item> => Boolean(item))
            if (!items.length) return null
            return (
              <section key={group.id} aria-labelledby={`grup-${group.id}`}>
                <h2 id={`grup-${group.id}`} className="text-xl font-semibold sm:text-2xl">{group.label}</h2>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item) => (
                    <li key={item.category}>
                      <Link href={curiositiesPath(item.category)} className="card group flex h-full flex-col p-5 hover:border-[var(--brand-teal-dark)]">
                        <span className="text-sm font-medium text-[var(--brand-teal-dark)]">{CATEGORY_SEO[item.category].plural}</span>
                        <span className="mt-1 text-lg font-semibold">Curiozități despre {item.topic}</span>
                        <span className="mt-2 text-sm text-gray-600">{curiosityHeadline(item.facts[0])}…</span>
                        <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-semibold text-[var(--brand-teal-dark)]">Citește <ArrowRight size={15} aria-hidden="true" /></span>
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
