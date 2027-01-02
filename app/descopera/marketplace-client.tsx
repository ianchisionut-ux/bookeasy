'use client'

import { LanguageSwitch } from '@/components/interface-language'
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import BrandLogo from '@/components/ui/brand-logo'
import ClientInstallBanner from '@/components/client-install-banner'
import DiscoverAd, { AdPreferences } from '@/components/discover-ad'
import { matchOffers, offerDetails, offerHref, searchTerms, showDiscoveryAd, type Offer } from '@/lib/marketplace-offers'
import { OfferComparison } from './offer-comparison'
import './marketplace.css'
import { getClientLocation } from '@/lib/client-geolocation'
import { cityNearLocation } from '@/lib/client-location'
import { canonicalCity, normalizeCity } from '@/lib/romanian-cities'
import { ACCOMMODATION_CATEGORIES, canonicalCategory, isAccommodationCategory, CATEGORY_LABEL, PUBLIC_CATEGORIES, PUBLIC_CATEGORY_GROUPS, type PublicCategory } from '@/lib/business-categories'
import { ArrowRight, ArrowUpRight, CalendarDays, Dumbbell, Car, PawPrint, Hotel, House, Building2, TentTree, Castle, GraduationCap, Heart, LayoutGrid, ListFilter, Map as MapIcon, MapPin, Menu, Navigation, Search, UserRound, Sparkles, Star, Stethoscope, Wrench, X, type LucideIcon } from 'lucide-react';
import { heroImageStyle } from '@/lib/hero-image-position'

type Category = 'ALL' | PublicCategory
type Business = {
  offers: Offer[]
  slug: string
  name: string
  category: string
  city: string | null
  address: string | null
  rating: number | null
  reviewCount: number | null
  heroImageUrl: string | null
  heroImagePosition: string | null
}

const categories = [{value: 'ALL' as const, label: 'Toate'}, ...PUBLIC_CATEGORIES.map(value => ({ value, label: CATEGORY_LABEL[value] }))]
const categoryLabels: Record<string, string> = CATEGORY_LABEL

const STAY_ICONS: Record<string, LucideIcon> = { HOTEL: Hotel, PENSIUNE: House, VILA: Castle, CABANA: TentTree, APARTAMENT: Building2 }

function StayCover({ category }: { category: string }) {
  const Icon = STAY_ICONS[category] ?? Hotel
  return <span className="absolute inset-0 grid place-items-center bg-[var(--accent-soft)] text-[var(--accent)]" aria-hidden="true"><Icon strokeWidth={1.4} size={44} /></span>
}

// Native lazy loading may pull several MB of original covers from below
// the fold on slow connections. Reserve the card geometry and fetch only
// when a visitor is approaching the picture, including horizontal rails.
function BusinessCoverImage({ business }: { business: Business }) {
  const box = useRef<HTMLSpanElement>(null)
  const [near, setNear] = useState(false)
  useEffect(() => {
    const node = box.current
    if (!node || !('IntersectionObserver' in window)) {
      setNear(true)
      return
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return
      observer.disconnect()
      setNear(true)
    }, { rootMargin: '160px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  return <span className="absolute inset-0" ref={box}>
    {near ? <CoverPhoto business={business} /> : <noscript><CoverPhoto business={business} /></noscript>}
  </span>
}

function CoverPhoto({ business }: { business: Business }) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null)
  const ownImage = business.heroImageUrl?.trim() || null
  const showOwnImage = Boolean(ownImage && ownImage !== failedUrl)
  if (!showOwnImage && isAccommodationCategory(business.category)) return <StayCover category={business.category} />
  const src = showOwnImage && ownImage
    ? ownImage
    : '/categories/' + canonicalCategory(business.category).toLowerCase() + '.webp'

  return (
    <Image
      key={src}
      src={src}
      alt={showOwnImage ? 'Fotografie ' + business.name : ''}
      fill
      sizes="(max-width: 640px) 100vw, (max-width: 1023px) 50vw, 25vw"
      className="object-cover"
      style={showOwnImage ? heroImageStyle(business.heroImagePosition) : undefined}
      unoptimized={src.startsWith('/api/storage/public/') || src.startsWith('/categories/')}
      onError={() => { if (showOwnImage && ownImage) setFailedUrl(ownImage) }}
    />
  )
}
type CategoryGroup = 'ALL' | typeof PUBLIC_CATEGORY_GROUPS[number]['id']
function groupForCategory(value: string): CategoryGroup {
  return PUBLIC_CATEGORY_GROUPS.find((group) => group.categories.some((item) => item === canonicalCategory(value)))?.id ?? 'ALL'
}
const GROUP_ICON: Record<string, LucideIcon> = { auto: Car, services: PawPrint, accommodation: Hotel, beauty: Sparkles, health: Stethoscope, sport: Dumbbell, education: GraduationCap, legacy: Wrench }
const SEARCH_ALIASES: Record<string, string> = {
  SALON: 'beauty salon hairdresser', COSMETICA: 'beauty cosmetics facial skincare', MASAJ: 'spa wellness massage',
  CLINICA: 'clinic medical health doctor', PSIHOLOGIE: 'therapy psychology counselling therapist',
  FITNESS: 'gym training', SPORT_BAZE: 'sport sports court tennis football', LOC_JOACA: 'playground children play kids',
  SERVICE_AUTO: 'car repair garage mechanic', DETAILING_AUTO: 'car detailing wash',
  HOTEL: 'hoteluri hotels stay accommodation', VILA: 'vile villas stay accommodation', CABANA: 'cabane cabins chalet stay accommodation',
  PENSIUNE: 'pensiuni guest houses guesthouses stay accommodation', VETERINAR: 'vet veterinary pets', GROOMING: 'pet grooming dog',
  NAILS: 'manichiură pedichiură nails manicure pedicure', LASHES: 'extensii gene lashes eyelashes', MAKE_UP: 'make-up makeup make up',
  COAFURA_FRIZERIE: 'barber barbershop tuns coafor frizer hairdresser hair salon haircut',
  EVENT_VENUE: 'sală eveniment event venue wedding', APARTAMENT: 'închiriere apartamente apartments stay accommodation', KINETOTERAPIE: 'kineto physiotherapy physical therapy',
}
const CATEGORY_ORDER: string[] = PUBLIC_CATEGORY_GROUPS.flatMap((group) => [...group.categories])
function categoryRank(value: string) {
  const index = CATEGORY_ORDER.indexOf(canonicalCategory(value))
  return index === -1 ? CATEGORY_ORDER.length : index
}
function byCategoryThenName(a: Business, b: Business) {
  return categoryRank(a.category) - categoryRank(b.category) || a.name.localeCompare(b.name, 'ro-RO')
}
type Availability = { times: string[]; serviceId: string; days: string[] }
type When = 'ANY' | 'TODAY' | 'TOMORROW' | 'WEEKEND'
const WHEN_OPTIONS: { value: When; label: string }[] = [
  { value: 'ANY', label: 'Oricând' }, { value: 'TODAY', label: 'Azi' }, { value: 'TOMORROW', label: 'Mâine' }, { value: 'WEEKEND', label: 'Weekend' },
]
const WEEKDAY_NAMES = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă']
const bucharestDayFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit' })
const bucharestTimeFormatter = new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit', hour12: false })
function shiftDay(dateKey: string, days: number) {
  const date = new Date(dateKey + 'T00:00:00Z')
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
// Calendar days (Bucharest) that a "Când" choice covers.
function daysForWhen(when: When, today: string): string[] {
  if (when === 'TODAY') return [today]
  if (when === 'TOMORROW') return [shiftDay(today, 1)]
  if (when === 'WEEKEND') {
    const weekday = new Date(today + 'T00:00:00Z').getUTCDay()
    if (weekday === 0) return [today]
    const saturday = shiftDay(today, 6 - weekday)
    return [saturday, shiftDay(saturday, 1)].filter((day) => day >= today)
  }
  return []
}
function dayHeading(dateKey: string, today: string) {
  if (dateKey === today) return 'Liber azi'
  if (dateKey === shiftDay(today, 1)) return 'Liber mâine'
  return 'Liber ' + WEEKDAY_NAMES[new Date(dateKey + 'T00:00:00Z').getUTCDay()]
}
function bookingHref(slug: string, availability: Availability | undefined, time?: string) {
  if (!availability || !time) return '/' + slug + '#rezervare'
  return '/' + slug + '?serviciu=' + encodeURIComponent(availability.serviceId) + '&ora=' + encodeURIComponent(time) + '#rezervare'
}
const favoritesKey = 'bookeasy-client-favorites-v1'
const preferredCityKey = 'bookeasy-client-preferred-city-v1'

export default function MarketplaceClient({ businesses }: { businesses: Business[] }) {
  const [category, setCategory] = useState<Category>('ALL')
  const [city, setCity] = useState('ALL')
  const [locating, setLocating] = useState(false)
  const cityChoiceRef = useRef(false)
  const [query, setQuery] = useState('')
  const [comparisonOpen, setComparisonOpen] = useState(false)
  const [favoritesOnly, setFavoritesOnly] = useState(false)
  const [favorites, setFavorites] = useState<string[]>([])
  const [menuOpen, setMenuOpen] = useState(false)
  const [tool, setTool] = useState<'search' | 'city' | null>(null)
  const [locationNotice, setLocationNotice] = useState('')
  const searchForm = useRef<HTMLFormElement>(null)
  const searchButton = useRef<HTMLButtonElement>(null)
  const cityControl = useRef<HTMLDivElement>(null)
  const cityButton = useRef<HTMLButtonElement>(null)
  const citySelect = useRef<HTMLSelectElement>(null)
  const [activeGroup, setActiveGroup] = useState<CategoryGroup>('ALL')
  const [showAllCategories, setShowAllCategories] = useState(false)
  const [ready, setReady] = useState(false)
  const [availability, setAvailability] = useState<Record<string, Availability> | null>(null)
  const [bookable, setBookable] = useState<Set<string>>(() => new Set())
  const [availabilityFailed, setAvailabilityFailed] = useState(false)
  const [when, setWhen] = useState<When>('ANY')
  const [today, setToday] = useState(() => bucharestDayFormatter.format(new Date()))
  const resultsRef = useRef<HTMLElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const searching = tool === 'search'
  const choosingCity = tool === 'city'
  const cities = useMemo(() => [...new Set(businesses.map((business) => business.city && (canonicalCity(business.city) ?? business.city)).filter((value): value is string => Boolean(value)))].sort((a, b) => a.localeCompare(b, 'ro')), [businesses])

  useLayoutEffect(() => {
    if (tool === 'city') citySelect.current?.focus({ preventScroll: true })
    if (tool !== 'search') return
    const form = searchForm.current
    const slot = form?.parentElement
    const bar = slot?.closest('.marketplace-container')
    if (!form || !slot || !bar) return
    // On small screens the search grows from the actual icon in both directions.
    // Its slot stays in the layout so the animation can reverse without a jump.
    function measure() {
      const bounds = bar!.getBoundingClientRect()
      form!.style.setProperty('--search-width', bounds.width + 'px')
      form!.style.setProperty('--search-right', (slot!.getBoundingClientRect().right - bounds.right) + 'px')
    }
    measure()
    searchRef.current?.focus({ preventScroll: true })
    const observer = new ResizeObserver(measure)
    observer.observe(bar)
    observer.observe(slot)
    return () => observer.disconnect()
  }, [tool])

  useEffect(() => {
    if (!tool) return
    const active = tool === 'search' ? searchForm.current : cityControl.current
    function dismissOutside(event: Event) {
      if (event.target instanceof Node && !active?.contains(event.target)) setTool(null)
    }
    function onKey(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.isComposing) return
      event.preventDefault()
      setTool(null)
      const trigger = tool === 'search' ? searchButton : cityButton
      trigger.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('focusin', dismissOutside)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('focusin', dismissOutside)
      document.removeEventListener('keydown', onKey)
    }
  }, [tool])

  // Free times load after the page, so the cards appear at once and fill in.
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/public/discover-availability', { signal: controller.signal })
      .then((response) => response.ok ? response.json() : Promise.reject(new Error('availability')))
      .then((data: { businesses?: Record<string, Availability>; bookable?: string[]; generatedAt?: string }) => {
        setBookable(new Set(data.bookable ?? Object.keys(data.businesses ?? {})))
        setAvailability(data.businesses ?? {})
        setToday(bucharestDayFormatter.format(new Date()))
      })
      .catch(() => { if (!controller.signal.aborted) { setAvailability({}); setAvailabilityFailed(true) } })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(favoritesKey) || '[]')
      if (Array.isArray(saved)) setFavorites(saved.filter((value): value is string => typeof value === 'string'))
    } catch { /* Device storage can be unavailable. */ }
    setReady(true)
  }, [])

  useEffect(() => {
    try {
      const saved = localStorage.getItem(preferredCityKey)
      if (saved && (saved === 'ALL' || cities.includes(saved))) {
        cityChoiceRef.current = true
        setCity(saved)
        return
      }
    } catch { /* Device storage can be unavailable. */ }
    detectCity()
  // The available cities are fixed for this page load.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cities])

  async function detectCity(userInitiated = false) {
    setLocationNotice('')
    setLocating(true)
    try {
      const position = await getClientLocation(userInitiated)
      if (cityChoiceRef.current) return
      const nearbyCity = position && cityNearLocation(position.latitude, position.longitude, cities)
      if (nearbyCity) {
        chooseCity(nearbyCity)
        if (userInitiated) selectGroup('ALL')
      } else if (userInitiated) {
        setLocationNotice('Nu am putut identifica orașul. Alege-l din listă.')
      }
    } finally { setLocating(false) }
  }

  function chooseCity(value: string) {
    cityChoiceRef.current = true
    setLocationNotice('')
    setCity(value)
    try { localStorage.setItem(preferredCityKey, value) } catch { /* Keep in-memory selection. */ }
  }

  function toggleFavorite(slug: string) {
    const next = favorites.includes(slug) ? favorites.filter((item) => item !== slug) : [...favorites, slug]
    setFavorites(next)
    try { localStorage.setItem(favoritesKey, JSON.stringify(next)) } catch { /* Keep in-memory selection. */ }
  }

  function showResults() {
    requestAnimationFrame(() => resultsRef.current?.scrollIntoView({
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      block: 'start',
    }))
  }
  function chooseCategory(value: Category) { setCategory(value); setActiveGroup(value === 'ALL' ? 'ALL' : groupForCategory(value)); setFavoritesOnly(false); setMenuOpen(false); showResults() }
  function selectGroup(value: CategoryGroup) { setActiveGroup(value); setCategory('ALL'); setFavoritesOnly(false); setShowAllCategories(false) }
  function chooseGroup(value: CategoryGroup) { selectGroup(value); setMenuOpen(false); document.getElementById('categorii')?.scrollIntoView() }
  function showFavorites() { setFavoritesOnly(true); setMenuOpen(false); showResults() }

  useEffect(() => {
    const navigate = (destination = window.location.hash) => {
      if (destination.endsWith('#favorite')) {
        setFavoritesOnly(true)
        resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      } else if (destination.endsWith('#cauta')) {
        setFavoritesOnly(false)
        setMenuOpen(false)
        setTool('search')
        window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
      } else if (destination === '/' || destination === '/descopera') {
        setCategory('ALL')
        setActiveGroup('ALL')
        setFavoritesOnly(false)
        window.scrollTo({ top: 0, behavior: 'smooth' })
      }
    }
    const onHashChange = () => navigate()
    const onClientNav = (event: Event) => navigate((event as CustomEvent<string>).detail)
    window.addEventListener('hashchange', onHashChange)
    window.addEventListener('bookeasy-client-nav', onClientNav)
    if (window.location.hash) navigate()
    return () => {
      window.removeEventListener('hashchange', onHashChange)
      window.removeEventListener('bookeasy-client-nav', onClientNav)
    }
  }, [])

  const whenDays = useMemo(() => daysForWhen(when, today), [when, today])
  // Everything except the group and subcategory, so the group chips can show
  // how many places each has right now and hide the empty ones.
  const baseVisible = useMemo(() => {
    const terms = searchTerms(query)
    return businesses.flatMap((business) => {
      if (city !== 'ALL' && (!business.city || normalizeCity(business.city) !== normalizeCity(city))) return []
      if (favoritesOnly && !favorites.includes(business.slug)) return []
      const type = canonicalCategory(business.category)
      // Stays never have hourly slots, including while availability is loading.
      if (when !== 'ANY' && isAccommodationCategory(type)) return []
      const group = PUBLIC_CATEGORY_GROUPS.find(item => item.categories.some(value => value === type))
      const offers = matchOffers(terms, [
        group?.label ?? null, SEARCH_ALIASES[type] ?? null,
        business.name, business.city, business.address, categoryLabels[canonicalCategory(business.category)],
      ], business.offers)
      if (!offers) return []
      if (when !== 'ANY' && availability !== null) {
        const free = availability[business.slug]
        if (!free?.days.some(day => whenDays.includes(day)) || !offers.some(item => item.id === free.serviceId)) return []
        return [{ ...business, offers: offers.filter(item => item.id === free.serviceId) }]
      }
      return [{ ...business, offers }]
    })
  }, [availability, businesses, city, favorites, favoritesOnly, query, when, whenDays])
  const groupCounts = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const business of baseVisible) {
      const group = groupForCategory(business.category)
      counts[group] = (counts[group] ?? 0) + 1
    }
    return counts
  }, [baseVisible])
  // Keep the lodging catalogue discoverable even before the first local listing.
  // Searches, favourites and appointment times still show only real matches.
  const browseStays = !favoritesOnly && !query.trim() && when === 'ANY'
  const inStays = activeGroup === 'accommodation'
  const shownGroups = PUBLIC_CATEGORY_GROUPS.filter((group) =>
    (groupCounts[group.id] ?? 0) > 0 || group.id === activeGroup || (browseStays && group.id === 'accommodation')
  ).sort((a, b) => Number(b.id === 'accommodation') - Number(a.id === 'accommodation'))
  const visible = useMemo(() => baseVisible.filter((business) =>
    (activeGroup === 'ALL' || groupForCategory(business.category) === activeGroup) &&
    (category === 'ALL' || canonicalCategory(business.category) === category)
  ), [activeGroup, baseVisible, category])

  // In „Toate” the results are split into one section per category group, so beauty,
  // events and services never sit mixed in the same grid. Inside a section, businesses
  // follow the subcategory order, then their name.
  const resultSections = useMemo(() => {
    if (activeGroup !== 'ALL' || category !== 'ALL' || favoritesOnly) {
      return [{ id: 'results', label: null as string | null, icon: LayoutGrid, businesses: [...visible].sort(byCategoryThenName) }]
    }
    const sections = PUBLIC_CATEGORY_GROUPS.map((group) => ({
      id: group.id as string,
      label: group.label as string | null,
      icon: GROUP_ICON[group.id] ?? LayoutGrid,
      businesses: visible.filter((business) => groupForCategory(business.category) === group.id).sort(byCategoryThenName),
    }))
    const others = visible.filter((business) => groupForCategory(business.category) === 'ALL')
    if (others.length) sections.push({ id: 'other', label: 'Alte servicii', icon: LayoutGrid, businesses: others.sort(byCategoryThenName) })
    return sections.filter((section) => section.businesses.length > 0)
  }, [activeGroup, category, favoritesOnly, visible])

  const listedCategories = new Set(baseVisible.map(item => canonicalCategory(item.category)))
  // Only add empty types after choosing Cazare. Keep the default rail local and lightweight.
  const allCategories = inStays && browseStays
    ? ACCOMMODATION_CATEGORIES
    : PUBLIC_CATEGORY_GROUPS.flatMap(group => [...group.categories])
      .filter(value => listedCategories.has(value) && (activeGroup === 'ALL' || groupForCategory(value) === activeGroup))
  const addStayHref = category === 'ALL' ? '/incepe' : '/incepe?category=' + category
  const staysElsewhere = inStays && visible.length === 0 && city !== 'ALL' && businesses.some(item =>
    isAccommodationCategory(item.category) && (category === 'ALL' || item.category === category)
  )
  const displayedCategories = (showAllCategories ? allCategories : allCategories.slice(0, 8)).map(value => categories.find(item => item.value === value)!)
  const selectedGroup = PUBLIC_CATEGORY_GROUPS.find((group) => group.id === activeGroup)
  const whenLabel = when === 'TODAY' ? ' liber azi' : when === 'TOMORROW' ? ' liber mâine' : when === 'WEEKEND' ? ' liber în weekend' : ''
  const serviceCount = when === 'ANY' ? visible.reduce((count, item) => count + item.offers.length, 0) : 0
  const canCompare = serviceCount >= 2
  const resultsSummary = visible.length + (visible.length === 1 ? ' loc' + whenLabel : ' locuri' + whenLabel.replace(' liber ', ' libere ')) +
    (city === 'ALL' ? ' pe platformă' : ' în ' + city)
  const resultsTitle = favoritesOnly ? 'Locurile tale favorite'
    : category !== 'ALL' ? `${CATEGORY_LABEL[category]}${city === 'ALL' ? '' : ' în ' + city}`
    : selectedGroup ? `${selectedGroup.label}${city === 'ALL' ? '' : ' în ' + city}`
    : city === 'ALL' ? 'Descoperă pe BookEasy' : 'Afaceri în ' + city

  return (
    <main className="marketplace-page min-h-screen font-sans text-[var(--brand-ink)]">
      <AdPreferences />
      <header className={'marketplace-header' + (searching ? ' is-searching' : '')}>
        <div className="marketplace-container flex items-center justify-between gap-3">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--brand-teal-dark)]" aria-label="BookEasy — pagina principală">
            <BrandLogo className="h-10 w-auto sm:h-12" priority />
          </Link>

          <nav className="marketplace-tools ml-auto flex items-center gap-1 sm:gap-2" aria-label="Navigare principală">
            <div className="marketplace-search-slot">
              <form ref={searchForm} role="search" aria-label="Caută locuri și experiențe"
                className={'marketplace-nav-search' + (searching ? ' is-open' : '')}
                onSubmit={event => {
                  event.preventDefault()
                  setMenuOpen(false)
                  if (!searching) { setTool('search'); return }
                  setFavoritesOnly(false)
                  setTool(null)
                  searchButton.current?.focus({ preventScroll: true })
                  showResults()
                }}>
                <div id="marketplace-search-fields" className="marketplace-search-fields" inert={!searching}>
                  <input id="marketplace-query" ref={searchRef} value={query} type="search" enterKeyHint="search" autoComplete="off"
                    aria-label="Ce cauți?" placeholder="Serviciu sau afacere…"
                    onChange={event => { setQuery(event.target.value); selectGroup('ALL') }} />
                  <button type="button" className="marketplace-tool" aria-label={query ? 'Șterge căutarea' : 'Închide căutarea'}
                    onClick={() => {
                      if (query) { setQuery(''); searchRef.current?.focus({ preventScroll: true }) }
                      else { setTool(null); searchButton.current?.focus({ preventScroll: true }) }
                    }}>
                    <X size={17} aria-hidden="true" />
                  </button>
                </div>
                <button type="submit" ref={searchButton} aria-label="Caută" title="Caută" aria-controls="marketplace-search-fields"
                  aria-expanded={searching} className={'marketplace-tool marketplace-search-trigger' + (query.trim() && !searching ? ' is-filtered' : '')}>
                  <Search size={21} strokeWidth={1.85} aria-hidden="true" />
                </button>
              </form>
            </div>
            <div ref={cityControl} className="marketplace-city-control">
              <button type="button" ref={cityButton} className="marketplace-tool" aria-label="Alege orașul"
                aria-describedby="marketplace-selected-city" aria-controls="marketplace-location" aria-expanded={choosingCity}
                title={city === 'ALL' ? 'Toate orașele' : city}
                onClick={() => { setMenuOpen(false); setTool(choosingCity ? null : 'city') }}>
                <MapPin size={20} strokeWidth={1.9} aria-hidden="true" />
              </button>
              <span className="sr-only" id="marketplace-selected-city">{city === 'ALL' ? 'Toate orașele' : city}</span>
              <div id="marketplace-location" className="marketplace-location" hidden={!choosingCity}>
                <label htmlFor="client-city">Oraș</label>
                <select id="client-city" value={city} ref={citySelect} onChange={event => {
                  chooseCity(event.target.value)
                  selectGroup('ALL')
                  setTool(null)
                  cityButton.current?.focus({ preventScroll: true })
                }}>
                  <option value="ALL">Toate orașele</option>
                  {cities.map(item => <option key={item} value={item}>{item}</option>)}
                </select>
                <button type="button" onClick={() => { cityChoiceRef.current = false; void detectCity(true) }}
                  disabled={locating} title="Detectează orașul meu" className="marketplace-location-button">
                  <Navigation size={17} aria-hidden="true" />{locating ? 'Se caută…' : 'Locația mea'}
                </button>
                <div role="status">{locationNotice}</div>
              </div>
            </div>
            <Link href="/harta" prefetch={false} aria-label="Hartă" title="Hartă" className="marketplace-map-link">
              <MapIcon size={19} strokeWidth={1.8} aria-hidden="true" />
            </Link>
            <LanguageSwitch />
            <div className="hidden items-center gap-2 sm:flex">
              <Link prefetch={false} href="/cont" className="marketplace-nav-link marketplace-login-link"><UserRound size={17} aria-hidden="true" />Intră în cont</Link>
              <Link href="/pentru-afaceri#creare-cont" className="marketplace-header-cta inline-flex min-h-11 items-center gap-2 px-5 text-[13px] font-bold">
                Adaugă afacerea <ArrowUpRight size={16} aria-hidden="true" />
              </Link>
            </div>
            <Link href="/pentru-afaceri" className="marketplace-pro-link flex sm:hidden">Pentru afaceri <ArrowUpRight size={15} aria-hidden="true" /></Link>
            <button type="button" aria-label={menuOpen ? 'Închide meniul' : 'Deschide meniul'} aria-expanded={menuOpen} aria-controls="marketplace-mobile-menu" onClick={() => setMenuOpen(!menuOpen)} className="marketplace-icon-button sm:hidden">
              {menuOpen ? <X size={22} /> : <Menu size={22} />}
            </button>
          </nav>
        </div>

        {menuOpen && (
          <nav id="marketplace-mobile-menu" className="marketplace-mobile-menu sm:hidden" aria-label="Meniu mobil">
            {shownGroups.map((group) => <button key={group.id} type="button" onClick={() => chooseGroup(group.id)} className="min-h-11 rounded-xl px-4 text-left text-sm font-semibold hover:bg-[var(--brand-teal-soft)]">{group.label}</button>)}
            <div className="my-2 border-t border-[var(--border-soft)]" />
            <Link prefetch={false} onClick={() => setMenuOpen(false)} href="/cont" className="min-h-11 rounded-xl px-4 py-3 text-sm font-semibold">Intră în cont</Link>
            <Link onClick={() => setMenuOpen(false)} href="/pentru-afaceri#creare-cont" className="marketplace-header-cta mx-3 my-1 rounded-xl px-4 py-3 text-center text-sm font-bold">Adaugă afacerea ta</Link>
          </nav>
        )}
      </header>

      <section className="marketplace-hero" aria-labelledby="marketplace-hero-heading">
        <Image src="/brand/hero-art.webp" width={720} height={756} unoptimized priority alt="" className="marketplace-hero-art" />
        <div className="marketplace-container marketplace-hero-inner">
          <div className="marketplace-hero-copy">
            <h1 id="marketplace-hero-heading" className="marketplace-headline">
              Programări online. <span>Aproape de tine.</span>
            </h1>
          </div>
        </div>
      </section>

      <section className="marketplace-container marketplace-dates" aria-label="Când vrei să rezervi">
        {inStays ? <p className="marketplace-stay-dates">
          <CalendarDays size={17} aria-hidden="true" />
          Pentru cazare, alegi perioada sejurului în cererea de disponibilitate.
        </p> : <div className="marketplace-when" role="group" aria-label="Când vrei să rezervi">
          <span className="marketplace-when-label"><CalendarDays size={16} aria-hidden="true" />Când?</span>
          {WHEN_OPTIONS.map((option) => (
            <button key={option.value} type="button" aria-pressed={when === option.value} disabled={option.value !== 'ANY' && availabilityFailed}
              onClick={() => { setWhen(option.value); if (option.value !== 'ANY') showResults() }}
              className={'marketplace-when-chip' + (when === option.value ? ' is-active' : '')}>{option.label}</button>
          ))}
        </div>}
      </section>

      {shownGroups.length > 0 && <section id="categorii" className="marketplace-container marketplace-categories" aria-labelledby="marketplace-categories-title">
        <div className="marketplace-categories-heading">
          <div>
            <h2 id="marketplace-categories-title" className="marketplace-section-title">Servicii</h2>
          </div>
          {allCategories.length > 8 ? (
            <button type="button" onClick={() => setShowAllCategories(!showAllCategories)} className="marketplace-categories-toggle" aria-expanded={showAllCategories}>
              {showAllCategories ? 'Vezi mai puține' : 'Vezi toate categoriile'} <ArrowRight size={16} aria-hidden="true" />
            </button>
          ) : <Link href="/stiai-ca" className="marketplace-categories-toggle">Ghiduri <ArrowRight size={16} aria-hidden="true" /></Link>}
        </div>
        <div className="marketplace-filter-bar" role="group" aria-label="Domenii">
          <button type="button" onClick={() => selectGroup('ALL')} aria-pressed={activeGroup === 'ALL'} className={'marketplace-filter-chip' + (activeGroup === 'ALL' ? ' is-active' : '')}>Toate</button>
          {shownGroups.map(group => <button key={group.id} type="button" onClick={() => selectGroup(group.id)} aria-pressed={activeGroup === group.id} className={'marketplace-filter-chip' + (activeGroup === group.id ? ' is-active' : '')}>{group.label}</button>)}
        </div>
        {displayedCategories.length > 0 && <div className={'marketplace-category-cards' + (showAllCategories ? ' is-expanded' : '')}>
          {displayedCategories.map((item, index) => (
            <button key={item.value} type="button" onClick={() => chooseCategory(category === item.value ? 'ALL' : item.value)} className="marketplace-category-card" aria-pressed={category === item.value}>
              <span className="marketplace-category-image">
                <Image src={(isAccommodationCategory(item.value) ? '/categories/' : '/categories/cards/') + item.value.toLowerCase() + '.webp'} alt="" fill unoptimized priority={index < 2} />
              </span>
              <span className="marketplace-category-card-label">{item.label}<ArrowRight size={15} aria-hidden="true" /></span>
            </button>
          ))}
        </div>}
      </section>}

      <section ref={resultsRef} id="rezultate" className="marketplace-container marketplace-results" aria-labelledby="marketplace-results-title">
        <div className="marketplace-results-heading mb-4">
          <div>
            <h2 id="marketplace-results-title" className="marketplace-section-title">
              {resultsTitle}
            </h2>
            <p role="status" className="marketplace-results-summary">{resultsSummary}</p>
          </div>
          <div className="marketplace-results-actions">
            {canCompare && (
              <button type="button" className={'marketplace-filter-chip' + (comparisonOpen ? ' is-active' : '')}
                aria-expanded={comparisonOpen} aria-controls="marketplace-comparison" title={`Compară servicii (${serviceCount})`}
                onClick={() => setComparisonOpen(open => !open)}>
                <ListFilter size={17} aria-hidden="true" />
                <span>Filtre</span>
              </button>
            )}
            <button type="button" onClick={() => { if (favoritesOnly) { setFavoritesOnly(false); showResults() } else { showFavorites() } }} aria-pressed={favoritesOnly} className={'marketplace-favorites-filter' + (favoritesOnly ? ' is-active' : '')}>
              <Heart size={17} fill={favoritesOnly ? 'currentColor' : 'none'} aria-hidden="true" />
              <span>Favorite{favorites.length ? ' (' + favorites.length + ')' : ''}</span>
            </button>
          </div>
        </div>

        {query.trim() && <button type="button" className="marketplace-categories-toggle marketplace-applied-query" aria-label="Elimină filtrul de căutare" onClick={() => setQuery('')}>
          <X size={15} aria-hidden="true" /><span translate="no">{query.trim()}</span>
        </button>}
        {(category !== 'ALL' || activeGroup !== 'ALL') && <button type="button" className="marketplace-categories-toggle" onClick={() => selectGroup('ALL')}>
          <X size={15} aria-hidden="true" /> Toate categoriile
        </button>}

        {canCompare && <OfferComparison listings={visible} open={comparisonOpen} bookable={bookable} />}
        {when !== 'ANY' && (
          <p className="mb-4 text-sm text-gray-600">Filtrul de timp verifică un serviciu per afacere. Pentru toate serviciile și orele, <button type="button" className="font-semibold underline" onClick={() => setWhen('ANY')}>alege orice zi</button>.</p>
        )}
        {visible.length === 0 && inStays && browseStays ? (
          <div className="marketplace-empty">
            <span className="marketplace-empty-icon"><Hotel size={27} aria-hidden="true" /></span>
            <h3>Nu sunt încă unități de cazare pentru această selecție.</h3>
            <p>Administrezi o unitate de cazare? Prezintă camerele pe BookEasy și primește cereri de disponibilitate.</p>
            <div className="marketplace-stay-actions">
              <Link href={addStayHref} className="marketplace-reset-button">Înscrie proprietatea <ArrowUpRight size={17} aria-hidden="true" /></Link>
              {staysElsewhere && <button type="button" className="marketplace-categories-toggle" onClick={() => chooseCity('ALL')}>Caută în toate orașele <ArrowRight size={16} aria-hidden="true" /></button>}
            </div>
          </div>
        ) : visible.length === 0 ? (
          <div className="marketplace-empty">
            <span className="marketplace-empty-icon"><Search size={27} aria-hidden="true" /></span>
            <h3>{businesses.length === 0 ? 'Locuri noi în curând' : favoritesOnly && favorites.length === 0 ? 'Nu ai încă locuri favorite' : 'Nu am găsit rezultate'}</h3>
            <p>{businesses.length === 0 ? 'Momentan nu sunt afaceri disponibile.' : favoritesOnly && favorites.length === 0 ? 'Salvează locurile preferate apăsând pe inimă.' : when !== 'ANY' ? 'Nu am găsit ore libere' + whenLabel.replace(' liber', '') + '. Încearcă altă zi sau alt oraș.' : 'Încearcă alt oraș, o altă categorie sau o căutare mai generală.'}</p>
            {businesses.length > 0 && <button type="button" className="marketplace-reset-button" onClick={() => { selectGroup('ALL'); chooseCity('ALL'); setQuery(''); setWhen('ANY') }}>Vezi toate locurile <ArrowRight size={17} /></button>}
          </div>
        ) : (
          <div className="marketplace-groups">
            {resultSections.map((section) => (
              <section key={section.id} aria-labelledby={section.label ? 'marketplace-group-' + section.id : undefined} className="marketplace-group">
                {section.label && (
                  <div className="marketplace-group-heading">
                    <span className="marketplace-group-icon"><section.icon size={20} aria-hidden="true" /></span>
                    <h3 id={'marketplace-group-' + section.id}>{section.label}</h3>
                    <span className="marketplace-group-count">{section.businesses.length} {section.businesses.length === 1 ? 'loc' : 'locuri'}</span>
                    {section.businesses.length > 1 && section.id !== 'other' && <button type="button" className="marketplace-group-more" onClick={() => { selectGroup(section.id as CategoryGroup); showResults() }}>Vezi toate <ArrowRight size={15} aria-hidden="true" /></button>}
                  </div>
                )}
                <div className={'marketplace-business-grid' + (section.label && section.businesses.length > 1 ? ' is-rail' : '')}>
                  {section.businesses.map((business, businessIndex) => {
                    const stay = isAccommodationCategory(business.category)
                    const isFavorite = ready && favorites.includes(business.slug)
                    const canBook = bookable.has(business.slug)
                    const preview = availability?.[business.slug]
                    const free = preview && business.offers.some(item => item.id === preview.serviceId) ? preview : undefined
                    const firstDay = free && (when === 'ANY' || whenDays.includes(free.days[0])) ? free.days[0] : undefined
                    const offer = business.offers.find(item => item.id === free?.serviceId) ?? business.offers[0]
                    const adAfter = process.env.NEXT_PUBLIC_DISCOVERY_ADS === 'true' && section.id === resultSections[0].id && businessIndex === 1 &&
                      showDiscoveryAd({ city, group: activeGroup, category, when, query, favoritesOnly },
                        section.id, section.businesses.filter(item => item.offers.length > 0).length)
                    return (
                      <Fragment key={business.slug}>
                      <article className="marketplace-business-card">
                        <Link href={'/' + business.slug} className="marketplace-business-card-link" aria-label={'Vezi afacerea ' + business.name} />
                        <div className="marketplace-business-image">
                          <BusinessCoverImage business={business} />
                          <button type="button" onClick={() => toggleFavorite(business.slug)} aria-label={isFavorite ? 'Elimină ' + business.name + ' din favorite' : 'Salvează ' + business.name + ' la favorite'} aria-pressed={isFavorite} className={'marketplace-favorite-heart' + (isFavorite ? ' is-active' : '')}>
                            <Heart size={20} fill={isFavorite ? 'currentColor' : 'none'} aria-hidden="true" />
                          </button>
                        </div>
                        <div className="marketplace-business-body">
                          <p className="marketplace-business-tag">{categoryLabels[business.category] || business.category}</p>
                          <div className="flex items-start justify-between gap-3">
                            <h4 translate="no" className="marketplace-business-name">{business.name}</h4>
                            {business.rating !== null && Boolean(business.reviewCount) && <span className="marketplace-rating"><Star size={15} fill="currentColor" aria-hidden="true" />{business.rating.toFixed(1)}</span>}
                          </div>
                          <p className="marketplace-business-address"><MapPin size={16} className="shrink-0" aria-hidden="true" /><span>{business.city || business.address || 'România'}</span></p>
                          {offer && <p className="mt-2 break-words text-sm text-gray-700">
                            <strong translate="no">{offer.name}</strong>{offerDetails(offer) && <span className="block text-xs text-gray-600">{offerDetails(offer)}</span>}
                          </p>}
                          <div className="marketplace-business-actions">
                            {stay && canBook ? (
                              <Link href={'/' + business.slug + '/rezerva'} className="marketplace-book-button">Cere disponibilitatea <ArrowRight size={17} aria-hidden="true" /></Link>
                            ) : offer && availability === null ? (
                              <div className="marketplace-slots-loading" aria-hidden="true"><span /><span /><span /></div>
                            ) : offer && free && firstDay ? (
                              <div className="marketplace-slots">
                                <p className="marketplace-slots-day">{dayHeading(firstDay, today)}</p>
                                <div className="marketplace-slots-row">
                                  {free.times.map((time) => (
                                    <Link key={time} href={bookingHref(business.slug, free, time)} className="marketplace-slot" aria-label={'Rezervă la ' + business.name + ', ' + dayHeading(firstDay, today).replace('Liber ', '') + ' ora ' + bucharestTimeFormatter.format(new Date(time))}>
                                      {bucharestTimeFormatter.format(new Date(time))}
                                    </Link>
                                  ))}
                                </div>
                              </div>
                            ) : (
                              <Link href={canBook && offer ? offerHref(business.slug, offer.id) : '/' + business.slug} className="marketplace-book-button">
                                {canBook && offer ? 'Vezi orele libere' : 'Vezi profilul'} <ArrowRight size={17} aria-hidden="true" />
                              </Link>
                            )}
                          </div>
                        </div>
                      </article>
                      {adAfter && <DiscoverAd />}
                      </Fragment>
                    )
                  })}
                  {section.id === resultSections[resultSections.length - 1].id && !favoritesOnly && !query.trim() && (
                    <Link href={inStays ? addStayHref : '/pentru-afaceri'} className="marketplace-owner-card">
                      <strong>{inStays ? 'Administrezi o unitate de cazare?' : city !== 'ALL' ? 'Ai o afacere în ' + city + '?' : 'Ai o afacere?'}</strong>
                      <span>{inStays ? 'Prezintă camerele pe BookEasy și primește cereri de disponibilitate.' : 'Lasă clienții să aleagă o oră liberă, chiar și când ești ocupat.'}</span>
                      <span className="marketplace-owner-card-link">{inStays ? 'Înscrie proprietatea' : 'Vezi cum funcționează'} <ArrowRight size={16} aria-hidden="true" /></span>
                    </Link>
                  )}
                </div>
              </section>
            ))}
          </div>
        )}
      </section>

      <ClientInstallBanner />
    </main>
  )
}
