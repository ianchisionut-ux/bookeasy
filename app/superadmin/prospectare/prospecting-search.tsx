'use client'

import { useEffect, useState } from 'react'
import { ExternalLink, Search } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { Textarea } from '@/components/ui/input'

const sourceNames = {
  facebook: 'Facebook Pagini',
  google: 'Google · pagini Facebook',
  ads: 'Biblioteca de reclame Meta',
} as const
type SearchSource = keyof typeof sourceNames
type BusinessSearch = { key: string; url: string; source: SearchSource; query: string }

const sourceOptions = Object.keys(sourceNames) as SearchSource[]
const openedStorageKey = 'bookeasy:prospectare:opened'
const searchBatchLimit = 1000
const displayedSearches = 30

function uniqueTerms(text: string, limit: number) {
  const terms = new Map<string, string>()
  for (const line of text.split('\n')) {
    const term = line.normalize('NFC').trim().replace(/\s+/g, ' ').slice(0, 120)
    const key = term.toLowerCase()
    if (term && !terms.has(key)) terms.set(key, term)
    if (terms.size === limit) break
  }
  return [...terms.values()]
}

function searchUrl(source: SearchSource, query: string) {
  if (source === 'facebook') return 'https://www.facebook.com/search/pages/?' + new URLSearchParams({ q: query })
  if (source === 'google') return 'https://www.google.com/search?' + new URLSearchParams({ q: 'site:facebook.com ' + query })
  return 'https://www.facebook.com/ads/library/?' + new URLSearchParams({
    active_status: 'active', ad_type: 'all', country: 'RO', q: query, search_type: 'keyword_unordered',
  })
}

export function buildProspectSearches(citiesText: string, categoriesText: string, sources: SearchSource[], variants: boolean) {
  const cities = uniqueTerms(citiesText, 10)
  const categories = uniqueTerms(categoriesText, 50)
  const result = new Map<string, BusinessSearch>()
  for (const city of cities) {
    for (const category of categories) {
      const query = category + ' ' + city
      const plain = query.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      const spellings = variants && plain !== query ? [query, plain] : [query]
      for (const spelling of spellings) {
        for (const source of sources) {
          const key = source + ':' + spelling.toLowerCase()
          if (!result.has(key)) result.set(key, { key, source, query: spelling, url: searchUrl(source, spelling) })
          if (result.size === searchBatchLimit) return [...result.values()]
        }
      }
    }
  }
  return [...result.values()]
}

export default function ProspectingSearch() {
  const [cities, setCities] = useState('Zalău')
  const [categories, setCategories] = useState('salon\nmanichiură\nmasaj\nkinetoterapie\nservice auto')
  const [sources, setSources] = useState<SearchSource[]>(sourceOptions)
  const [variants, setVariants] = useState(true)
  const [searches, setSearches] = useState<BusinessSearch[]>([])
  const [visibleCount, setVisibleCount] = useState(displayedSearches)
  const [opened, setOpened] = useState<string[]>([])
  const [generated, setGenerated] = useState(false)

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(openedStorageKey) ?? '[]')
      if (Array.isArray(saved)) setOpened(saved.filter((key: unknown) => typeof key === 'string'))
    } catch {}
  }, [])

  const openedKeys = new Set(opened)
  function trackOpened(key: string) {
    if (openedKeys.has(key)) return
    const updated = [...opened, key]
    setOpened(updated)
    try { localStorage.setItem(openedStorageKey, JSON.stringify(updated)) } catch {}
  }

  return (
    <Card>
      <h2 className="ui-section-title">Caută firme locale</h2>
      <form className="mt-4 space-y-3" onSubmit={event => {
        event.preventDefault()
        setSearches(buildProspectSearches(cities, categories, sources, variants))
        setGenerated(true)
        setVisibleCount(displayedSearches)
      }}>
        <div className="ui-form-grid">
          <label className="ui-form-field ui-form-label">Localități
            <Textarea value={cities} onChange={event => setCities(event.target.value)} rows={3} className="resize-y" required />
            <span className="ui-form-hint">Câte una pe rând, maximum 10.</span>
          </label>
          <label className="ui-form-field ui-form-label">Categorii
            <Textarea value={categories} onChange={event => setCategories(event.target.value)} rows={3} className="resize-y" required />
            <span className="ui-form-hint">Câte una pe rând, maximum 50.</span>
          </label>
        </div>
        <fieldset className="flex flex-wrap gap-x-4">
          <legend className="text-sm font-medium">Surse</legend>
          {sourceOptions.map(source => (
            <label key={source} className="flex min-h-11 items-center gap-2 text-sm">
              <input type="checkbox" className="accent-[var(--accent)]" checked={sources.includes(source)} onChange={event => {
                setSources(event.target.checked ? [...sources, source] : sources.filter(item => item !== source))
              }} />
              {sourceNames[source]}
            </label>
          ))}
        </fieldset>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" className="accent-[var(--accent)]" checked={variants} onChange={event => setVariants(event.target.checked)} />
          Include și varianta fără diacritice
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="btn-primary min-h-11 gap-2" disabled={!sources.length}>
            <Search size={16} aria-hidden /> Generează căutările
          </button>
          {generated && <p className="text-sm text-gray-600" role="status">
            {searches.length ? `${searches.length} căutări · ${searches.filter(search => openedKeys.has(search.key)).length} deschise` : 'Completează localitățile și categoriile pentru căutare.'}
            {searches.length === searchBatchLimit && ' · Limită atinsă'}
          </p>}
        </div>
      </form>

      {searches.length > 0 && <>
        <p className="mt-4 text-xs text-gray-600">Pe Meta, România indică unde se difuzează reclamele. Verifică localitatea firmei din profilul public.</p>
        <ul className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
          {searches.slice(0, visibleCount).map(search => (
            <li key={search.key} className="min-w-0">
              <a href={search.url} target="_blank" rel="noopener noreferrer" onClick={() => trackOpened(search.key)} onAuxClick={event => {
                if (event.button === 1) trackOpened(search.key)
              }} className="flex min-h-11 min-w-0 items-center justify-between gap-2 rounded-xl border border-[var(--border-soft)] px-3 py-2 hover:bg-[var(--accent-soft)]">
                <span className="min-w-0">
                  <span className="block break-words text-sm font-medium">{search.query}</span>
                  <span className="block text-xs text-gray-600">{sourceNames[search.source]}{openedKeys.has(search.key) && ' · Deschisă'}</span>
                </span>
                <ExternalLink size={16} className="shrink-0 text-[var(--accent-hover)]" aria-hidden />
              </a>
            </li>
          ))}
        </ul>
        {visibleCount < searches.length && <button type="button" className="btn-secondary mt-3 min-h-11 text-sm" onClick={() => setVisibleCount(visibleCount + displayedSearches)}>Arată mai multe căutări</button>}
      </>}
    </Card>
  )
}
