'use client'

import { useEffect } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { COOKIE_CONSENT_CHANGED_EVENT, COOKIE_CONSENT_KEY, readCookieConsent } from '@/lib/cookie-consent'
import { signalCookieUpdate } from '@/lib/signal-campaign'

export default function SignalCampaign() {
  const pathname = usePathname()
  const search = useSearchParams()
  useEffect(() => {
    const update = () => {
      try {
        const change = signalCookieUpdate(new URLSearchParams(location.search), readCookieConsent()?.googleAnalytics === true)
        if (change) document.cookie = change
      } catch {
        // A blocked cookie must never block a booking.
      }
    }
    const onStorage = (event: StorageEvent) => {
      // Another tab may withdraw consent. Never overwrite its more recent campaign.
      if ((!event.key || event.key === COOKIE_CONSENT_KEY) && !readCookieConsent()?.googleAnalytics) update()
    }
    update()
    window.addEventListener(COOKIE_CONSENT_CHANGED_EVENT, update)
    window.addEventListener('storage', onStorage)
    return () => {
      window.removeEventListener(COOKIE_CONSENT_CHANGED_EVENT, update)
      window.removeEventListener('storage', onStorage)
    }
  }, [pathname, search])
  return null
}
