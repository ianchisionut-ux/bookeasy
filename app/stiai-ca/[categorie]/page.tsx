import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowRight, Lightbulb, MapPin } from 'lucide-react'
import { PublicHeader } from '@/components/ui/public-header'
import { PublicFooter } from '@/components/ui/public-footer'
import { categoryDatabaseValues, isAccommodationCategory, SIGNUP_CATEGORY_GROUPS } from '@/lib/business-categories'
import { CATEGORY_SEO, categoryFromSlug, cityCategoryPath, curiositiesPath } from '@/lib/category-seo'
import { CURIOSITIES } from '@/lib/curiosities'
import { prisma } from '@/lib/prisma'
import { publicCities, publicMarketplaceWhere } from '@/lib/public-marketplace'
import { jsonLd, publicMetadata, SITE_URL } from '@/lib/seo'
import { CuriosityCard } from '../curiosity-card'
import { BOOKING_GUIDES, guideDates } from '@/lib/booking-guides'
import { GuideQuestions } from '../guide-questions'

export const dynamic = 'force-dynamic'

type Props = { params: Promise<{ categorie: string }> }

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
    `${BOOKING_GUIDES[category].title} | BookEasy`,
    BOOKING_GUIDES[category].intro,
    curiositiesPath(category),
    image ? { url: `${SITE_URL}${image.src}`, width: image.width, height: image.height, alt: image.alt } : undefined,
  )
}

export default async function CategoryCuriosities({ params }: Props) {
  const { categorie } = await params
  const data = load(categorie)
  if (!data) notFound()
  const { category, entry } = data
  const guide = BOOKING_GUIDES[category]
  const isStay = isAccommodationCategory(category)
  const { published, updated } = guideDates(category)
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
  const categories = SIGNUP_CATEGORY_GROUPS.flatMap((group) => group.categories)
  const index = categories.findIndex((item) => item === category)
  const next = categories[(index + 1) % categories.length]
  const image = entry.facts.find((fact) => fact.image)?.image

  const article = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: guide.title,
    description: guide.intro,
    inLanguage: 'ro-RO',
    datePublished: published,
    dateModified: updated,
    mainEntityOfPage: `${SITE_URL}${path}`,
    author: { '@type': 'Organization', name: 'BookEasy', url: SITE_URL },
    publisher: { '@id': `${SITE_URL}/#organization` },
    ...(image ? { image: `${SITE_URL}${image.src}` } : {}),
  }
  const breadcrumbs = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Ghiduri de programare și cazare', item: `${SITE_URL}/stiai-ca` },
      { '@type': 'ListItem', position: 2, name: seo.plural, item: `${SITE_URL}${path}` },
    ],
  }

  return (
    <div className="min-h-dvh bg-[var(--surface-muted)]">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(article) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(breadcrumbs) }} />
      <PublicHeader />
      <main className="mx-auto max-w-6xl px-4 pb-12 pt-6 sm:px-6 sm:pt-10">
        <nav aria-label="Locația paginii" className="flex flex-wrap items-center gap-2 text-sm">
          <Link href="/stiai-ca" className="inline-flex min-h-11 items-center gap-1.5 font-semibold text-[var(--brand-teal-dark)] hover:underline"><Lightbulb size={16} aria-hidden="true" />Ghiduri de programare și cazare</Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page">{seo.plural}</span>
        </nav>
        <h1 className="mt-2 max-w-4xl text-3xl font-bold tracking-tight sm:text-4xl">{guide.title}</h1>
        <p className="mt-3 text-sm ui-muted">Echipa BookEasy · Actualizat la <time dateTime={updated}>{updated.split('-').reverse().join('.')}</time></p>
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-2">
          <div className="space-y-5 leading-7 text-[var(--brand-ink)]">
            <p>{guide.intro}</p>
            <div className="rounded-xl bg-[var(--brand-teal-soft)] p-5">
              <h2 className="mb-2 text-lg font-semibold text-[var(--brand-teal-dark)]">Exemplu practic</h2>
              <p>{guide.example}</p>
            </div>
          </div>
          <div className="card p-5 sm:p-6">
            <GuideQuestions key={category} questions={guide.questions} />
          </div>
        </div>

        <h2 className="mt-10 text-xl font-bold tracking-tight sm:text-2xl">Știai că? Curiozități despre {entry.topic}</h2>
        <div className="mt-4 grid gap-4 lg:grid-cols-3">
          {entry.facts.map((fact, i) => <CuriosityCard key={i} fact={fact} index={i} />)}
        </div>

        <section aria-labelledby="unde-programezi" className="mt-10 rounded-[20px] bg-[var(--brand-ink)] p-5 text-white sm:p-8">
          <h2 id="unde-programezi" className="text-xl font-bold tracking-tight sm:text-2xl">{cities.length ? seo.plural + ' pe BookEasy' : 'Alte servicii pe BookEasy'}</h2>
          {cities.length ? <>
            <p className="mt-2 max-w-2xl text-sm text-white/80">{isStay ? 'Alege localitatea, deschide profilul proprietății și cere disponibilitatea pentru perioada dorită.' : 'Alege localitatea pentru a vedea afacerile și serviciile publicate.'}</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {cities.map((city) => <li key={city.slug}><Link href={cityCategoryPath(city.slug, category)} className="inline-flex min-h-11 items-center gap-1.5 rounded-lg bg-white px-4 text-sm font-semibold text-[var(--brand-ink)] hover:bg-[var(--brand-teal-soft)]"><MapPin size={15} aria-hidden="true" />{city.name}</Link></li>)}
            </ul>
          </> : <>
            <p className="mt-2 max-w-2xl text-sm text-white/80">Încă nu sunt afaceri publicate în această categorie. Vezi celelalte servicii disponibile.</p>
            <Link href="/descopera" className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-lg bg-white px-5 text-sm font-semibold text-[var(--brand-ink)] hover:bg-[var(--brand-teal-soft)]">Descoperă servicii <ArrowRight size={16} aria-hidden="true" /></Link>
          </>}
        </section>

        <nav aria-label="Alte ghiduri" className="mt-8 flex flex-wrap gap-3">
          <Link href={curiositiesPath(next)} className="btn-secondary inline-flex min-h-11 max-w-full items-center gap-2 whitespace-normal px-4 text-sm">{BOOKING_GUIDES[next].title} <ArrowRight size={16} aria-hidden="true" /></Link>
          <Link href="/stiai-ca" className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-[var(--brand-teal-dark)] hover:underline">Toate domeniile</Link>
        </nav>
      </main>
      <PublicFooter />
    </div>
  )
}
