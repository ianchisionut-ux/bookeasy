export const COOKIE_CONSENT_KEY = 'bookeasy_cookie_consent_v3'
export const COOKIE_PREFERENCES_OPEN_EVENT = 'bookeasy:open-cookie-preferences'
export const COOKIE_CONSENT_CHANGED_EVENT = 'bookeasy:cookie-consent'

export type CookieConsentValue = {
  essential: true
  functional: boolean
  analytics: boolean
  googleAnalytics?: boolean
  // Google AdSense ads on public pages. Undefined until the visitor has been asked.
  googleAds?: boolean
  marketing: boolean
  version: 3
  savedAt: string
}

export function readCookieConsent(): CookieConsentValue | null {
  if (typeof window === 'undefined') return null
  try {
    const stored = JSON.parse(window.localStorage.getItem(COOKIE_CONSENT_KEY) ?? 'null') as Partial<CookieConsentValue> | null
    if (stored?.version !== 3 || stored.essential !== true || typeof stored.functional !== 'boolean' || typeof stored.marketing !== 'boolean') return null
    return {
      ...stored,
      analytics: stored.analytics === true,
      googleAnalytics: typeof stored.googleAnalytics === 'boolean' ? stored.googleAnalytics : undefined,
      googleAds: typeof stored.googleAds === 'boolean' ? stored.googleAds : undefined,
    } as CookieConsentValue
  } catch {
    return null
  }
}

export function hasFunctionalConsent() {
  return readCookieConsent()?.functional === true
}

export function hasGoogleAdsConsent() {
  return readCookieConsent()?.googleAds === true
}

export function hasMarketingConsent() {
  return readCookieConsent()?.marketing === true
}
