'use client'

import { useInterfaceLanguage } from '@/lib/interface-language'
import { getClientLocation } from '@/lib/client-geolocation'
import { loadOsmMap, addOsmTiles } from '@/lib/osm-map'

import Link from 'next/link'
import { filterPins, groupFor, mapGroups, type GroupId } from './map-filters'
import { useEffect, useMemo, useRef, useState } from 'react'
import { CATEGORY_LABEL, SIGNUP_CATEGORY_GROUPS, type BusinessCategory, type PublicCategory } from '@/lib/business-categories'

type Business = {
  name: string
  slug: string
  category: BusinessCategory
  city: string | null
  address: string | null
  latitude: number
  longitude: number
  rating: number | null
  reviewCount: number | null
}


const MARKER_THEMES = {
  auto: { color: '#976116', icon: '<path d="M3 16v-4l2-1 2-6h10l2 6 2 1v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM5 11h14M6 15h1m10 0h1M6 18v2m12-2v2"/>' },
  legacy: { color: '#52677A', icon: '<circle cx="12" cy="12" r="7"/>' },
  accommodation: { color: '#0F2942', icon: '<path d="M3 19V5M21 19v-7a3 3 0 0 0-3-3h-6v6M3 15h18"/><circle cx="7.5" cy="10" r="2"/>' },
  beauty: { color: '#a44f87', icon: '<circle cx="6" cy="6" r="2"/><circle cx="6" cy="18" r="2"/><path d="M8 8l12 12M8 16L20 4"/>' },
  education: { color: '#bf7845', icon: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 1 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8z"/>' },
  health: { color: '#0d929c', icon: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>' },
  sport: { color: '#386dae', icon: '<path d="M6 7v10M3 9v6M9 5v14M18 7v10M21 9v6M15 5v14M9 12h6"/>' },
  services: { color: '#6d55a5', icon: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4M17 3v4M3 10h18M8 15h8"/>' },
} as const

function markerIcon(L: any, category: BusinessCategory) {
  const { color, icon } = MARKER_THEMES[groupFor(category)]
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="58" viewBox="0 0 56 68"><path d="M28 2C13 2 2 13 2 28c0 21 26 38 26 38s26-17 26-38C54 13 43 2 28 2Z" fill="${color}" stroke="white" stroke-width="3"/><g transform="translate(16 16)" fill="none" stroke="white" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${icon}</g></svg>`
  return L.divIcon({ className: '', html: svg, iconSize: [48,58], iconAnchor: [24,56], popupAnchor: [0,-55] })
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}

export default function MapClient({ pins }: { pins: Business[] }) {
  const { t, english } = useInterfaceLanguage()
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<HTMLDivElement>(null)
  const mapInstance = useRef<any>(null)
  const libraryRef = useRef<any>(null)
  const markersRef = useRef<any[]>([])
  const userMarkerRef = useRef<any>(null)
  const userPositionRef = useRef<{ lat: number; lng: number } | null>(null)
  const [category, setCategory] = useState<'ALL' | PublicCategory>('ALL')
  const [hidden, setHidden] = useState<GroupId[]>([])
  const groups = useMemo(() => mapGroups(pins), [pins])
  const businesses = useMemo(() => filterPins(pins, hidden, category), [pins, hidden, category])
  function toggleGroup(id: GroupId) {
    setHidden(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])
    if (category !== 'ALL' && groupFor(category) === id) setCategory('ALL')
  }
  function selectCategory(next: 'ALL' | PublicCategory) {
    setCategory(next)
    setHidden(current => next === 'ALL' ? [] : current.filter(item => item !== groupFor(next)))
  }
  const [loaded, setLoaded] = useState(false)
  const [loadError, setLoadError] = useState(false)
  const [shouldLoad, setShouldLoad] = useState(false)
  const [locationStatus, setLocationStatus] = useState<'idle' | 'locating' | 'found' | 'unavailable'>('idle')

  function centerOnUser(position: { lat: number; lng: number }) {
    const L = libraryRef.current
    if (!mapInstance.current || !L) return
    mapInstance.current.setView([position.lat, position.lng], 12)
    userMarkerRef.current?.remove()
    userMarkerRef.current = L.circleMarker([position.lat,position.lng], {radius:9,color:'#fff',weight:3,fillColor:'#006E75',fillOpacity:1}).addTo(mapInstance.current).bindTooltip(t('Locația ta'))
  }

  async function requestLocation(userInitiated = false) {
    setLocationStatus('locating')
    const coords = await getClientLocation(userInitiated)
    if (!coords) { setLocationStatus('unavailable'); return }
    const position = { lat: coords.latitude, lng: coords.longitude }
    userPositionRef.current = position
    setLocationStatus('found')
    centerOnUser(position)
  }

  useEffect(() => {
    const element = containerRef.current
    if (!element) return
    if (!('IntersectionObserver' in window)) { setShouldLoad(true); return }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        setShouldLoad(true)
        observer.disconnect()
      },
      { rootMargin: '300px' },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!shouldLoad) return
    let cancelled = false
    let resize: ResizeObserver | undefined
    loadOsmMap().then(L => {
      if (cancelled || !mapRef.current) return
      libraryRef.current = L
      mapInstance.current = L.map(mapRef.current).setView([45.9432,24.9668],6)
      addOsmTiles(L,mapInstance.current)
      resize = new ResizeObserver(() => mapInstance.current?.invalidateSize())
      resize.observe(mapRef.current)
      setLoaded(true)
      // Only a deliberate tap on "My location" changes the view to the visitor.
      if (userPositionRef.current) centerOnUser(userPositionRef.current)
      else if (pins.length) mapInstance.current.fitBounds(pins.map(b => [b.latitude,b.longitude]), { padding: [40,40], maxZoom: 14 })
    }).catch(() => { if (!cancelled) setLoadError(true) })
    return () => { cancelled = true; resize?.disconnect(); mapInstance.current?.remove(); mapInstance.current = null; markersRef.current = []; userMarkerRef.current = null }
  }, [shouldLoad, pins])

  // Filters redraw pins without jumping away from the visitor’s chosen view.
  useEffect(() => {
    if (!loaded || !mapInstance.current) return

    markersRef.current.forEach((m) => m.remove())
    markersRef.current = []

    const L = libraryRef.current
    if (!L) return

    businesses.forEach((b) => {
      const marker = L.marker([b.latitude,b.longitude], {title:b.name,icon:markerIcon(L,b.category)}).addTo(mapInstance.current)
      marker.bindPopup(`
          <div style="font-family:var(--font-sans); color:var(--brand-ink); overflow-wrap:anywhere; padding:4px;">
            <p style="font-weight:700; font-size:15px; margin:0 0 5px;">${escapeHtml(b.name)}</p>
            <p style="font-size:12px; color:var(--accent); font-weight:600; margin:0 0 4px;">${escapeHtml(t(CATEGORY_LABEL[b.category]))}</p>
            <p style="font-size:13px; color:var(--foreground-muted); margin:0 0 4px;">${escapeHtml(b.address ?? b.city ?? '')}</p>
            ${b.rating ? `<p style="font-size:12px; margin:0 0 6px;">★ ${b.rating} (${b.reviewCount ?? 0} ${escapeHtml(t('recenzii'))})</p>` : ''}
            <a href="/${encodeURIComponent(b.slug)}" style="display:inline-flex; align-items:center; min-height:44px; font-size:14px; font-weight:600; color:var(--brand-ink);">${escapeHtml(t('Vezi profil →'))}</a>
          </div>
        `)


      markersRef.current.push(marker)
    })

  }, [businesses, loaded, t])

  return (
    <div ref={containerRef} className="mx-auto flex w-full max-w-7xl flex-col px-4 py-5 sm:px-6">
      <div className="flex flex-wrap items-center gap-2 rounded-t-xl border border-[var(--border-soft)] bg-white p-3 sm:gap-3 sm:rounded-t-[20px] sm:px-5 sm:py-4">
        <label htmlFor="map-category" className="text-sm font-semibold">Categorie</label>
        <select id="map-category" value={category} onChange={(event) => selectCategory(event.target.value as 'ALL' | PublicCategory)} className="input-field w-full min-w-0 sm:max-w-xs">
          <option value="ALL">Toate categoriile</option>
          {SIGNUP_CATEGORY_GROUPS.map((group) => <optgroup key={group.id} label={group.label}>
            {group.categories.map((item) => <option key={item} value={item}>{CATEGORY_LABEL[item]}</option>)}
          </optgroup>)}
        </select>
        <button type="button" onClick={() => void requestLocation(true)} disabled={locationStatus === 'locating'} className="btn-secondary min-h-11 text-sm disabled:opacity-50">
          {locationStatus === 'locating' ? 'Se caută locația...' : 'Locația mea'}
        </button>
        <span translate="no" aria-live="polite" aria-atomic="true" className="ml-auto self-center rounded-lg bg-[var(--brand-teal-soft)] px-2.5 py-1 text-xs font-semibold text-[var(--accent)] sm:text-sm">{businesses.length} {english ? (businesses.length === 1 ? 'business' : 'businesses') : (businesses.length === 1 ? 'afacere' : 'afaceri')}</span>
      </div>

      <div className="relative isolate z-0 overflow-hidden rounded-b-xl border border-t-0 border-[var(--border-soft)] shadow-[var(--shadow-card)] sm:rounded-b-[20px]">
        <div className="relative h-[330px] sm:h-[450px] lg:h-[500px]">
          {!loaded && (
            <div className="absolute inset-0 z-[1000] flex items-center justify-center bg-white px-6 text-center text-sm ui-muted">
              {loadError ? 'Harta nu poate fi afișată momentan. Reîncarcă pagina sau deschide profilul unei afaceri.' : 'Se încarcă harta...'}
            </div>
          )}
          <div ref={mapRef} className="h-full w-full" />
        </div>

        <fieldset className="min-w-0 border-t border-[var(--border-soft)] bg-white px-2 py-1 lg:absolute lg:bottom-8 lg:left-4 lg:z-[1001] lg:max-w-[calc(100%-2rem)] lg:rounded-xl lg:border lg:shadow-md">
          <legend className="sr-only">{english ? 'Visible categories on the map' : 'Categorii vizibile pe hartă'}</legend>
          <div className="flex flex-wrap items-center gap-x-1">
            {groups.map(group => {
              const enabled = !hidden.includes(group.id)
              return (
                <label key={group.id} className={`flex min-h-11 cursor-pointer items-center gap-2 rounded-lg px-2 text-xs font-semibold hover:bg-[var(--surface-muted)] focus-within:ring-2 focus-within:ring-[var(--accent)] ${enabled ? 'text-[var(--brand-ink)]' : 'text-slate-600 line-through'}`}>
                  <input type="checkbox" className="h-4 w-4 shrink-0 cursor-pointer" style={{ accentColor: MARKER_THEMES[group.id].color }}
                    checked={enabled} onChange={() => toggleGroup(group.id)} />
                  <span>{t(group.label)}</span>
                </label>
              )
            })}
            <button type="button" className="min-h-11 px-2 text-xs font-semibold text-[var(--accent)] underline underline-offset-4 disabled:cursor-default disabled:text-slate-500 disabled:no-underline"
              disabled={hidden.length === 0 && category === 'ALL'} onClick={() => selectCategory('ALL')}>
              {english ? 'Show all' : 'Arată toate'}
            </button>
          </div>
        </fieldset>
      </div>

      <section className="pb-8 pt-8" aria-labelledby="map-business-list">
        <h2 id="map-business-list" className="text-xl font-bold tracking-tight">Afaceri disponibile pe hartă</h2>
        {businesses.length > 0 ? (
          <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {businesses.map(b => (
              <li key={b.slug}>
                <Link translate="no" prefetch={false} href={'/' + encodeURIComponent(b.slug)} className="flex min-h-12 items-center rounded-xl border border-[var(--border-soft)] bg-white px-4 py-2.5 text-sm font-semibold [overflow-wrap:anywhere] transition-colors hover:border-[var(--brand-teal)] hover:bg-[var(--brand-teal-soft)]">
                  {b.name}{b.city ? ' · ' + b.city : ''}
                </Link>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2 text-sm ui-muted">{pins.length === 0 ? 'Nu sunt încă afaceri cu locație confirmată pe hartă.' :
          english ? 'No businesses match these filters.' : 'Nicio afacere nu corespunde filtrelor selectate.'}</p>}
      </section>
    </div>
  )
}
