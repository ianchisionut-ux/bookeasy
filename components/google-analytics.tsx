'use client'

import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { COOKIE_CONSENT_CHANGED_EVENT, readCookieConsent } from '@/lib/cookie-consent'
import { googleAnalyticsPageView, publicGoogleAnalyticsVisit, validGoogleAnalyticsId } from '@/lib/google-analytics'
import { clearStoredAiSource, currentAiSource, persistAiSource, rememberEntryAiSource } from '@/lib/ai-traffic'

type GoogleTag = (...args: unknown[]) => void
type AnalyticsWindow = Window & {
  dataLayer?: unknown[]
  gtag?: GoogleTag
}

const deniedConsent = {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied',
}

function loadGoogleTag(browser: AnalyticsWindow, id: string): Promise<GoogleTag> {
  const layer = (browser.dataLayer ??= [])
  const tag = (browser.gtag ??= function () { layer.push(arguments) })
  tag('consent', 'default', deniedConsent)

  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.async = true
    script.referrerPolicy = 'no-referrer'
    script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`
    script.onload = () => resolve(tag)
    script.onerror = () => {
      script.remove()
      reject(new Error('Google Analytics could not load'))
    }
    document.head.appendChild(script)
  })
}

export default function GoogleAnalytics() {
  const pathname = usePathname()
  const [allowed, setAllowed] = useState(false)
  const measurementId = useRef<string | null>(null)
  const tagReady = useRef<Promise<GoogleTag> | null>(null)
  const configured = useRef(false)
  const consentActive = useRef(false)
  const entryVisit = useRef<ReturnType<typeof publicGoogleAnalyticsVisit> | undefined>(undefined)
  const previousLocation = useRef<string | null>(null)
  const hasSentView = useRef(false)

  useEffect(() => {
    const browser: AnalyticsWindow = window
    const update = () => {
      const granted = readCookieConsent()?.googleAnalytics === true
      if (!granted) clearStoredAiSource()
      if (!granted && measurementId.current) {
        Reflect.set(browser, `ga-disable-${measurementId.current}`, true)
        if (consentActive.current) {
          browser.gtag?.('consent', 'update', deniedConsent)
          consentActive.current = false
        }
      }
      setAllowed(granted)
    }
    update()
    window.addEventListener(COOKIE_CONSENT_CHANGED_EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(COOKIE_CONSENT_CHANGED_EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])

  useEffect(() => {
    const browser: AnalyticsWindow = window
    const visit = publicGoogleAnalyticsVisit(new URL(window.location.href), document.referrer)
    if (entryVisit.current === undefined) {
      entryVisit.current = visit
      rememberEntryAiSource(new URL(window.location.href), document.referrer)
    }
    if (allowed) persistAiSource()
    if (!visit) previousLocation.current = null
    if (!allowed || !visit) return

    let active = true
    const canTrack = () => active && window.location.pathname === pathname && readCookieConsent()?.googleAnalytics === true

    async function recordView() {
      let id = measurementId.current
      if (!id) {
        const response = await fetch('/api/site-analytics/config', { cache: 'no-store' })
        if (!response.ok || !canTrack()) return
        const config: { measurementId?: string } = await response.json()
        id = validGoogleAnalyticsId(config.measurementId)
        if (!id || !canTrack()) return
        measurementId.current = id
      }

      if (!visit || !canTrack()) return
      tagReady.current ??= loadGoogleTag(browser, id).catch(error => {
        tagReady.current = null
        throw error
      })
      const tag = await tagReady.current
      if (!canTrack()) return

      Reflect.set(browser, `ga-disable-${id}`, false)
      const alreadyMeasured = previousLocation.current === visit.location
      if (alreadyMeasured && consentActive.current) return

      const entry = hasSentView.current ? null : (entryVisit.current ?? null)
      const pageView = googleAnalyticsPageView(visit, entry, previousLocation.current)
      tag('set', pageView)
      if (!configured.current) tag('js', new Date())
      if (!consentActive.current) {
        tag('consent', 'update', { ...deniedConsent, analytics_storage: 'granted' })
        consentActive.current = true
      }
      if (alreadyMeasured) return
      tag('config', id, {
        ...pageView,
        update: configured.current,
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
      })
      const aiSource = currentAiSource()
      tag('event', 'page_view', { ...pageView, traffic_ai_source: aiSource ?? 'none', send_to: id })
      if (aiSource && !hasSentView.current) tag('event', 'ai_referral', { traffic_ai_source: aiSource, send_to: id })
      previousLocation.current = visit.location
      configured.current = true
      hasSentView.current = true
    }

    void recordView().catch(() => { /* Statistics never block the site. */ })
    return () => {
      active = false
      if (measurementId.current) Reflect.set(browser, `ga-disable-${measurementId.current}`, true)
    }
  }, [allowed, pathname])

  return null
}
