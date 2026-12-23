// Only non-personal Signal identifiers may reach the booking database.
export const SIGNAL_COOKIE = '__Secure-bookeasy-signal'
export const SIGNAL_TTL_SECONDS = 7 * 24 * 60 * 60
const cookieScope = 'Path=/api/public/bookings; Secure; SameSite=Lax'
const allowedCampaign = /^(?:sig_[0-9a-f]{24}|bookeasy_30_zile_20261214|curiozitati)$/

export function signalTag(value?: string | null): string | null {
  return value && allowedCampaign.test(value) ? value : null
}

export function signalCookieUpdate(search: URLSearchParams, consent: boolean, now = Date.now()): string | null {
  const clear = `${SIGNAL_COOKIE}=; Max-Age=0; ${cookieScope}`
  if (!consent) return clear
  const campaigns = search.getAll('utm_campaign')
  if (campaigns.length === 0 && !search.has('utm_id') && !search.has('utm_source') && !search.has('utm_medium')) {
    return null // A direct visit or navigation between pages leaves the original expiry intact.
  }
  const tag = campaigns.length === 1 && signalTag(campaigns[0])
  if (!tag) return clear
  return `${SIGNAL_COOKIE}=${now}.${tag}; Max-Age=${SIGNAL_TTL_SECONDS}; ${cookieScope}`
}

export function signalCookieTag(value: string | undefined, now = Date.now()): string | null {
  const match = /^(\d{13})\.([a-z0-9_]{1,28})$/.exec(value ?? '')
  if (!match) return null
  const age = now - Number(match[1])
  return age >= 0 && age < SIGNAL_TTL_SECONDS * 1000 ? signalTag(match[2]) : null
}

export function discoverRedirect(query: Record<string, string | string[] | undefined>) {
  const params = new URLSearchParams()
  for (const key of ['utm_source', 'utm_medium', 'utm_campaign', 'utm_id', 'utm_content', 'utm_term']) {
    const value = query[key]
    if (value === undefined) continue
    // Keep an empty marker for a malformed campaign so it still supersedes an earlier visit.
    params.set(key, typeof value === 'string' && /^[a-z0-9][a-z0-9_.-]{0,79}$/i.test(value) ? value : '')
  }
  return params.size ? `/descopera?${params}` : '/descopera'
}
