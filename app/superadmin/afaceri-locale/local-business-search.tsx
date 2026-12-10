'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Building2, ClipboardCheck, ExternalLink, Megaphone, Search, Users } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { withoutDiacritics } from '@/lib/public-marketplace'

const categories = [
  { label: 'Coafură și frizerie', terms: ['salon', 'frizerie', 'barbershop', 'coafor'] },
  { label: 'Unghii și manichiură', terms: ['manichiură', 'salon unghii', 'pedichiură'] },
  { label: 'Cosmetică și masaj', terms: ['cosmetică', 'masaj', 'epilare', 'spa'] },
  { label: 'Cabinete și kinetoterapie', terms: ['kinetoterapie', 'cabinet stomatologic', 'logopedie', 'psihologie'] },
  { label: 'Fitness și cursuri', terms: ['sală fitness', 'antrenor personal', 'pilates', 'cursuri dans'] },
  { label: 'Îngrijire animale', terms: ['salon canin', 'grooming', 'cabinet veterinar'] },
  { label: 'Auto', terms: ['service auto', 'detailing auto', 'vulcanizare'] },
  { label: 'Restaurante', terms: ['restaurant', 'meniul zilei', 'pizzerie'] },
  { label: 'Construcții', terms: ['construcții', 'amenajări', 'termopane', 'mobilă la comandă'] },
  { label: 'Alte servicii', terms: ['contabilitate', 'curățenie', 'instalator'] },
  { label: 'Altă activitate', terms: [] },
]

type SearchLink = { query: string; href: string }

function normalizeInput(value: string) {
  return value.replace(/["“”\s]+/g, ' ').trim()
}

function variants(queries: string[]) {
  return [...new Set(queries.flatMap(query => [query, withoutDiacritics(query)]))]
}

function searchUrl(base: string, values: Record<string, string>) {
  const url = new URL(base)
  url.search = new URLSearchParams(values).toString()
  return url.href
}

function facebookPages(query: string) {
  return searchUrl('https://www.facebook.com/search/pages/', { q: query })
}

function facebookGroups(query: string) {
  return searchUrl('https://www.facebook.com/search/groups/', { q: query })
}

function googleSearch(query: string) {
  return searchUrl('https://www.google.com/search', { q: query })
}

function metaAds(query: string) {
  return searchUrl('https://www.facebook.com/ads/library/', {
    active_status: 'active',
    ad_type: 'all',
    country: 'RO',
    q: query,
    search_type: 'keyword_unordered',
    media_type: 'all',
  })
}

function buildLinks(queries: string[], href: (query: string) => string): SearchLink[] {
  return variants(queries).map(query => ({ query, href: href(query) }))
}

function ExternalSearchLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="flex min-h-11 items-center justify-between gap-3 rounded-xl border border-[var(--border-soft)] bg-white/80 px-3 py-2.5 text-sm font-medium text-[var(--foreground)] transition-colors hover:border-[var(--accent)] hover:text-[var(--accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
    >
      <span className="min-w-0 break-words">{children}</span>
      <ExternalLink size={16} aria-hidden="true" className="shrink-0 text-[var(--accent)]" />
    </a>
  )
}

function SearchCard({
  title,
  description,
  icon: Icon,
  links,
}: {
  title: string
  description: string
  icon: LucideIcon
  links: SearchLink[]
}) {
  return (
    <Card className="min-w-0">
      <div className="flex items-start gap-3">
        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent-hover)]">
          <Icon size={20} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="font-semibold">{title}</h2>
          <p className="mt-1 text-sm leading-5 text-gray-600">{description}</p>
        </div>
      </div>
      {links.length > 0 ? (
        <ul className="mt-4 space-y-2">
          {links.map(({ query, href }) => (
            <li key={query}>
              <ExternalSearchLink href={href}>{query}</ExternalSearchLink>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-gray-600">Completează activitatea pentru a genera căutări.</p>
      )}
    </Card>
  )
}

export default function LocalBusinessSearch() {
  const [city, setCity] = useState('Zalău')
  const [county, setCounty] = useState('')
  const [categoryIndex, setCategoryIndex] = useState(0)
  const [activity, setActivity] = useState(categories[0].terms[0])
  const [businessName, setBusinessName] = useState('')

  const category = categories[categoryIndex]
  const cityName = normalizeInput(city)
  const countyName = normalizeInput(county)
  const activityName = normalizeInput(activity)
  const firmName = normalizeInput(businessName)
  const places = [...new Set([cityName, countyName].filter(Boolean))]
  const localPlace = cityName || countyName
  const areaPlace = countyName || cityName
  const activityQueries = activityName ? places.map(place => `${activityName} ${place}`) : []

  function selectCategory(index: number) {
    setCategoryIndex(index)
    setActivity(categories[index].terms[0] ?? '')
  }

  return (
    <>
      <Card className="space-y-4">
        <h2 className="font-semibold">Domeniu și localitate</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="min-w-0 space-y-1.5">
            <span className="block text-sm font-medium">Domeniu</span>
            <select
              className="input-field w-full"
              value={categoryIndex}
              onChange={event => selectCategory(Number(event.target.value))}
            >
              {categories.map(({ label }, index) => <option key={label} value={index}>{label}</option>)}
            </select>
          </label>
          <label className="min-w-0 space-y-1.5">
            <span className="block text-sm font-medium">Activitate</span>
            <Input placeholder="Ex. coafor sau mobilă" value={activity} onChange={event => setActivity(event.target.value)} maxLength={70} />
          </label>
          <label className="min-w-0 space-y-1.5">
            <span className="block text-sm font-medium">Localitate</span>
            <Input placeholder="Ex. Zalău" value={city} onChange={event => setCity(event.target.value)} maxLength={70} />
          </label>
          <label className="min-w-0 space-y-1.5">
            <span className="block text-sm font-medium">Județ <span className="font-normal text-gray-500">(opțional)</span></span>
            <Input placeholder="Ex. Sălaj" value={county} onChange={event => setCounty(event.target.value)} maxLength={70} />
          </label>
        </div>
        {category.terms.length > 0 && (
          <div className="flex flex-wrap gap-2" role="group" aria-label="Activități sugerate">
            {category.terms.map(term => (
              <button
                key={term}
                type="button"
                aria-pressed={term === activity}
                className="min-h-11 rounded-full border border-[var(--border-soft)] bg-white px-3 py-1.5 text-sm text-gray-700 hover:border-[var(--accent)] aria-pressed:border-[var(--accent)] aria-pressed:bg-[var(--accent-soft)] aria-pressed:font-semibold aria-pressed:text-[var(--accent-hover)]"
                onClick={() => setActivity(term)}
              >
                {term}
              </button>
            ))}
          </div>
        )}
        <details className="border-t border-[var(--border-soft)] pt-3">
          <summary className="min-h-11 cursor-pointer py-2.5 text-sm font-semibold text-[var(--accent-hover)]">
            Caută o firmă după nume
          </summary>
          <label className="mb-3 block max-w-lg space-y-1.5">
            <span className="block text-sm font-medium">Numele firmei</span>
            <Input placeholder="Ex. Salon Exemplu" value={businessName} onChange={event => setBusinessName(event.target.value)} maxLength={100} />
          </label>
          {!!firmName && !!localPlace && (
            <div className="grid gap-2 sm:grid-cols-3">
              <ExternalSearchLink href={facebookPages(firmName + ' ' + localPlace)}>Pagina firmei pe Facebook</ExternalSearchLink>
              <ExternalSearchLink href={googleSearch('site:facebook.com "' + firmName + '" "' + localPlace + '"')}>Pagina firmei prin Google</ExternalSearchLink>
              <ExternalSearchLink href={metaAds(firmName)}>Reclamele active ale firmei</ExternalSearchLink>
            </div>
          )}
        </details>
      </Card>

      {places.length > 0 ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <SearchCard
            title="Pagini Facebook"
            description="Deschide rezultatele pe Pagini. Dacă apare filtrul de localitate, alege localitatea ta."
            icon={Building2}
            links={buildLinks(activityQueries, facebookPages)}
          />
          <SearchCard
            title="Google în paginile Facebook"
            description="Caută expresiile exacte în paginile Facebook indexate de Google."
            icon={Search}
            links={buildLinks(activityName ? places.map(place => 'site:facebook.com "' + place + '" "' + activityName + '"') : [], googleSearch)}
          />
          <SearchCard
            title="Grupuri locale"
            description="În postările accesibile caută «oferim servicii», «programări», «ne-am deschis» sau «recomand»."
            icon={Users}
            links={buildLinks([
              'afaceri ' + localPlace,
              'servicii ' + areaPlace,
              'recomandări ' + localPlace,
              'antreprenori ' + areaPlace,
              'anunțuri ' + localPlace,
            ], facebookGroups)}
          />
          <SearchCard
            title="Biblioteca de reclame Meta"
            description="Caută în reclamele active difuzate în România. Verifică separat sediul firmei."
            icon={Megaphone}
            links={buildLinks([...activityQueries, ...places], metaAds)}
          />
        </div>
      ) : (
        <p className="rounded-xl bg-[var(--accent-soft)] p-4 text-sm">Completează o localitate sau un județ pentru a genera căutări.</p>
      )}

      <Card>
        <div className="flex items-start gap-3">
          <ClipboardCheck size={22} aria-hidden="true" className="mt-0.5 shrink-0 text-[var(--accent-hover)]" />
          <div>
            <h2 className="font-semibold">Verifică firma înainte de invitație</h2>
            <ul className="my-3 list-disc space-y-1 pl-5 text-sm text-gray-700">
              <li>Adresa publică este în zona căutată.</li>
              <li>Serviciile se pretează la programări sau rezervări.</li>
              <li>Verifică data ultimei postări și datele profesionale de contact.</li>
              <li>Primește programări prin telefon, mesaje sau printr-un link de rezervare.</li>
            </ul>
            <Link href="/superadmin/invitatii" className="btn-secondary min-h-11">
              Deschide invitațiile pentru afaceri
            </Link>
          </div>
        </div>
      </Card>
    </>
  )
}
