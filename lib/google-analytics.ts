import { romanianPublicCities } from './public-marketplace'

const publicPageTitles = new Map([
  ['/', 'BookEasy'],
  ['/descopera', 'Descoperă | BookEasy'],
  ['/descopera/orase', 'Orașe din România | BookEasy'],
  ['/harta', 'Hartă | BookEasy'],
  ['/pentru-afaceri', 'Pentru afaceri | BookEasy'],
  ['/contact', 'Contact | BookEasy'],
  ['/signup', 'Înscriere | BookEasy'],
  ...romanianPublicCities.map(({ slug, name }): [string, string] => [`/descopera/${slug}`, `${name} | BookEasy`]),
])

const campaignKeys = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_id', 'utm_content', 'utm_term']
const campaignLabel = /^[a-z0-9][a-z0-9_.-]{0,79}$/i
const longDigitSequence = /\d{7,}/
const opaqueIdentifier = /(?:[a-f0-9]{24,}|[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12})/i

type PublicVisit = { location: string; title: string; referrer: string; campaign: string }
export type GoogleAnalyticsEvent = { page_location: string; page_title: string; page_referrer: string }

export function validGoogleAnalyticsId(value?: string) {
  return typeof value === 'string' && /^G-[A-Z0-9]{6,20}$/.test(value) ? value : null
}

function safeReferrer(rawReferrer: string, origin: string) {
  if (!rawReferrer) return ''
  try {
    const referrer = new URL(rawReferrer)
    if (referrer.protocol !== 'https:' && referrer.protocol !== 'http:') return ''
    if (referrer.origin !== origin) return `${referrer.origin}/`
    return publicPageTitles.has(referrer.pathname) ? `${origin}${referrer.pathname}` : ''
  } catch {
    return ''
  }
}

export function publicGoogleAnalyticsVisit(url: URL, referrer: string): PublicVisit | null {
  const title = publicPageTitles.get(url.pathname)
  if (!title) return null

  const campaign = new URLSearchParams()
  for (const key of campaignKeys) {
    const values = url.searchParams.getAll(key)
    const value = values[0]
    if (values.length !== 1 || !campaignLabel.test(value)) continue
    if (longDigitSequence.test(value.replace(/[_.-]/g, '')) || opaqueIdentifier.test(value)) continue
    campaign.set(key, value)
  }

  return {
    location: `${url.origin}${url.pathname}`,
    title,
    referrer: safeReferrer(referrer, url.origin),
    campaign: campaign.toString(),
  }
}

export function googleAnalyticsPageView(visit: PublicVisit, entry: PublicVisit | null, previousLocation: string | null): GoogleAnalyticsEvent {
  const campaign = visit.campaign || (!previousLocation ? entry?.campaign : '')
  return {
    page_location: campaign ? `${visit.location}?${campaign}` : visit.location,
    page_title: visit.title,
    page_referrer: previousLocation ?? entry?.referrer ?? '',
  }
}
