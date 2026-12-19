import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowRight, Lightbulb, MapPin } from 'lucide-react'
import { PublicHeader } from '@/components/ui/public-header'
import { PublicFooter } from '@/components/ui/public-footer'
import { categoryDatabaseValues } from '@/lib/business-categories'
import { CATEGORY_SEO, categoryFromSlug, cityCategoryPath, curiositiesPath } from '@/lib/category-seo'
import { CURIOSITIES } from '@/lib/curiosities'
import { prisma } from '@/lib/prisma'
import { publicCities, publicMarketplaceWhere } from '@/lib/public-marketplace'
import { jsonLd, publicMetadata, SITE_URL } from '@/lib/seo'
import { CuriosityCard, curiosityHeadline, curiosityText } from '../curiosity-card'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ categorie: string }> }

const PUBLISHED = '2026-12-19'

function load(slug: string) {
  const category = categoryFromSlug(slug)
  const entry = category ? CURIOSITIES.find((item) => item.category === category) : null
  return category && entry ? { category, entry } : null
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const data = load((await params).categorie)
  if (!data) return { title: 'Pagină indisponibilă | BookEasy', robots: { index: false, follow: true } }
  const { category, entry } = data
  const image = entry.facts.find((fact) => fact.image)?.image
  return publicMetadata(
    `3 lucruri pe care nu le știai despre ${entry.topic} | BookEasy`,
    `${entry.facts.map(curiosityHeadline).join('. ')}. Curiozități scurte despre ${CATEGORY_SEO[category].plural.toLocaleLowerCase('ro-RO')}.`,
    curiositiesPath(category),
    image ? { url: `${SITE_URL}${image.src}`, width: image.width, height: image.height, alt: image.alt } : undefined,
  )
}

export default async function CategoryCuriosities({ params }: Props) {
  const { categorie } = await params
  const data = load(categorie)
  if (!data) notFound()
  const { category, entry } = data
  const seo = CATEGORY_SEO[category]
  const path = curiositiesPath(category)
  const rows = await prisma.business.groupBy({
    by: ['city'],
    where: { ...publicMarketplaceWhere, city: { not: null }, category: { in: categoryDatabaseValues(category) } },
    _count: { _all: true },
  })
  const counts = new Map(rows.map((row) => [row.city, row._count._all]))
  const cities = publicCities(rows)
    .map((city) => ({ ...city, count: [...city.databaseNames].reduce((sum, name) => sum + (counts.get(name) ?? 0), 0) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ro'))
    .slice(0, 12)
  const index = CURIOSITIES.findIndex((item) => item.category === category)
  const next = CURIOSITIES[(index + 1) % CURIOSITIES.length]
  const image = entry.facts.find((fact) => fact.image)?.image

  const article = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: `3 lucruri pe care nu le știai despre ${entry.topic}`,
    description: entry.facts.map(curiosityText).join(' '),
    inLanguage: 'ro-RO',
    datePublished: PUBLISHED,
    dateModified: PUBLISHED,
    mainEntityOfPage: `${SITE_URL}${path}`,
    author: { '@type': 'Organization', name: 'BookEasy', url: SITE_URL },
    publisher: { '@id': `${SITE_URL}/#organization` },
    ...(image ? { image: `${SITE_URL}${image.src}` } : {}),
  }
  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Știai că?', item: `${SITE_URL}/stiai-ca` },
      { '@type': 'ListItem', position: 2, name: seo.plural, item: `${SITE_URL}${path}` },
    ],
  }

  return (
    <div className="themed-static-bg min-h-screen">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(article) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs) }} />
      <PublicHeader />
      <main className="mx-auto max-w-6xl px-4 pb-12 pt-6 sm:px-6 sm:pt-10">
        <nav aria-label="Locația paginii" className="flex flex-wrap items-center gap-2 text-sm">
          <Link href="/stiai-ca" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-[var(--brand-teal-dark)] hover:underline"><Lightbulb size={16} aria-hidden="true" />Știai că?</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{seo.plural}</span>
        </nav>
        <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">3 lucruri pe care (poate) nu le știai despre {entry.topic}</h1>
        <p className="mt-3 max-w-3xl text-base leading-relaxed text-gray-700">Pe scurt: {entry.facts.map((fact) => curiosityHeadline(fact).replace(/\.$/, '')).join('; ')}. Mai jos găsești explicația fiecăreia.</p>

        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          {entry.facts.map((fact, i) => <CuriosityCard key={i} fact={fact} index={i} />)}
        </div>

        <section aria-labelledby="unde-programezi" className="mt-10 rounded-3xl bg-[var(--brand-teal-dark)] p-5 text-white sm:p-8">
          <h2 id="unde-programezi" className="text-xl font-semibold sm:text-2xl">{seo.plural} cu programare online</h2>
          {cities.length ? <>
            <p className="mt-2 max-w-2xl text-sm text-white/80">Vezi orele libere și programează-te online în orașul tău:</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {cities.map((city) => <li key={city.slug}><Link href={cityCategoryPath(city.slug, category)} className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 text-sm font-semibold text-[var(--brand-teal-dark)]"><MapPin size={15} aria-hidden="true" />{city.name}</Link></li>)}
            </ul>
          </> : <>
            <p className="mt-2 max-w-2xl text-sm text-white/80">Încă nu sunt afaceri publicate în această categorie. Vezi celelalte servicii disponibile.</p>
            <Link href="/descopera" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-[var(--brand-teal-dark)]">Descoperă servicii <ArrowRight size={16} aria-hidden="true" /></Link>
          </>}
        </section>

        <nav aria-label="Următoarele curiozități" className="mt-8 flex flex-wrap gap-3">
          <Link href={curiositiesPath(next.category)} className="btn-secondary inline-flex min-h-11 items-center gap-2 px-4 text-sm">Următoarele: curiozități despre {next.topic} <ArrowRight size={16} aria-hidden="true" /></Link>
          <Link href="/stiai-ca" className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-[var(--brand-teal-dark)] hover:underline">Toate domeniile</Link>
        </nav>
      </main>
      <PublicFooter />
    </div>
  )
}
