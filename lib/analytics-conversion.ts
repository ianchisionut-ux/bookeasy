'use client'

import { readCookieConsent } from './cookie-consent'
import { validGoogleAnalyticsId } from './google-analytics'
import { currentAiSource } from './ai-traffic'
import { canonicalCategory } from './business-categories'

type GoogleTag = (...args: unknown[]) => void
type AnalyticsWindow = Window & { dataLayer?: unknown[]; gtag?: GoogleTag }

const deniedConsent = { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'denied' }

// A submitted booking, as a GA4 key event. Only with analytics consent, and
// without the business page URL, names or phone numbers: the event carries the
// category and whether the visitor came from an AI assistant.
export async function trackBookingConversion(category: string) {
  try {
    if (readCookieConsent()?.googleAnalytics !== true) return
    const response = await fetch('/api/site-analytics/config', { cache: 'no-store' })
    if (!response.ok) return
    const id = validGoogleAnalyticsId(((await response.json()) as { measurementId?: string }).measurementId)
    if (!id || readCookieConsent()?.googleAnalytics !== true) return

    const browser: AnalyticsWindow = window
    const layer = (browser.dataLayer ??= [])
    const tag = (browser.gtag ??= function () { layer.push(arguments) })
    if (!document.querySelector('script[src^="https://www.googletagmanager.com/gtag/js"]')) {
      tag('consent', 'default', deniedConsent)
      const script = document.createElement('script')
      script.async = true
      script.referrerPolicy = 'no-referrer'
      script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`
      document.head.appendChild(script)
    }
    Reflect.set(browser, `ga-disable-${id}`, false)
    tag('consent', 'update', { ...deniedConsent, analytics_storage: 'granted' })
    tag('js', new Date())
    const page = { page_location: `${window.location.origin}/rezervare`, page_title: 'Rezervare | BookEasy', page_referrer: '' }
    tag('config', id, { ...page, send_page_view: false, allow_google_signals: false, allow_ad_personalization_signals: false })
    tag('event', 'booking_submitted', {
      ...page,
      business_category: canonicalCategory(category),
      traffic_ai_source: currentAiSource() ?? 'none',
      send_to: id,
    })
  } catch {
    // Statistics never block a booking.
  }
}
