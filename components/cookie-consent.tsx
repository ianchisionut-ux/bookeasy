'use client'

import { useEffect, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { Settings2, X } from 'lucide-react'
import { COOKIE_CONSENT_CHANGED_EVENT, COOKIE_CONSENT_KEY, COOKIE_PREFERENCES_OPEN_EVENT, readCookieConsent, type CookieConsentValue } from '@/lib/cookie-consent'
import { usePathname } from 'next/navigation'

export default function CookieConsent() {
  const [panel, setPanel] = useState<'summary' | 'preferences' | null>(null)
  const [functional, setFunctional] = useState(false)
  const [analytics, setAnalytics] = useState(false)
  const [googleAnalytics, setGoogleAnalytics] = useState(false)
  const [marketing, setMarketing] = useState(false)
  const pathname = usePathname()
  const inDashboard = pathname?.startsWith('/dashboard') || pathname?.startsWith('/superadmin')
  const onSignup = pathname === '/signup'
  // Descoperă shows Google's certified consent message for its ad instead, so
  // visitors never get two consent dialogs on the same page.
  const onDiscover = pathname === '/descopera'

  useEffect(() => {
    // Înrolarea pornește doar cu stocarea esențială. Alegerea funcțională rămâne
    // accesibilă din linkul de sub formular, fără a acoperi câmpurile pe mobil.
    const saved = readCookieConsent()
    setPanel(!onSignup && !onDiscover && saved?.googleAnalytics === undefined ? 'summary' : null)
    const restorePreferences = (saved: CookieConsentValue | null) => {
      setFunctional(saved?.functional ?? false)
      setAnalytics(saved?.analytics ?? false)
      setGoogleAnalytics(saved?.googleAnalytics ?? false)
      setMarketing(saved?.marketing ?? false)
    }
    restorePreferences(saved)
    const openPreferences = () => {
      restorePreferences(readCookieConsent())
      setPanel('preferences')
    }
    window.addEventListener(COOKIE_PREFERENCES_OPEN_EVENT, openPreferences)
    return () => window.removeEventListener(COOKIE_PREFERENCES_OPEN_EVENT, openPreferences)
  }, [onSignup, onDiscover])

  function save(options: Required<Pick<CookieConsentValue, 'functional' | 'analytics' | 'googleAnalytics' | 'marketing'>>) {
    const consent: CookieConsentValue = { essential: true, ...options, version: 3, savedAt: new Date().toISOString() }
    try {
      localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(consent))
      if (!options.functional) localStorage.removeItem('bookeasy_customer_info')
    } catch {}
    window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_CHANGED_EVENT, { detail: consent }))
    setPanel(null)
  }

  // Reopens Google's consent message (AdSense privacy & messaging). It only
  // exists where the ad tag has loaded, so elsewhere we send the visitor there.
  function showGoogleAdChoices() {
    const googlefc = (window as unknown as { googlefc?: { callbackQueue?: unknown[]; showRevocationMessage?: () => void } }).googlefc
    setPanel(null)
    if (onDiscover && googlefc?.showRevocationMessage) {
      googlefc.callbackQueue = googlefc.callbackQueue || []
      googlefc.callbackQueue.push(googlefc.showRevocationMessage)
    } else {
      window.location.href = '/descopera#reclame'
    }
  }

  const rejectOptional = () => save({ functional: false, analytics: false, googleAnalytics: false, marketing: false })
  const saveSelection = () => save({ functional, analytics, googleAnalytics, marketing })
  const closePreferences = () => {
    const saved = readCookieConsent()
    if (saved && saved.googleAnalytics === undefined) {
      save({ functional: saved.functional, analytics: saved.analytics, googleAnalytics: false, marketing: saved.marketing })
      return
    }
    setPanel(null)
  }

  // Keep the touch dialog outside any page transforms or horizontal scrollers.
  // Native/PWA viewports must not be resized when preferences are dismissed.
  function isolateTap(event: MouseEvent<HTMLDivElement>) {
    event.stopPropagation()
  }

  if (!panel) return null

  const editing = panel === 'preferences'
  const details = (
    <Link href="/legal/cookies" aria-label="Detalii despre cookie-uri" className="font-semibold text-[var(--brand-teal-dark)] underline underline-offset-2">Detalii</Link>
  )

  return createPortal(
    <div className="screen-only cookie-consent-layer" data-admin={inDashboard || undefined} onClick={isolateTap}>
      <div
        className="cookie-consent-sheet rounded-2xl border border-[var(--border-soft)] bg-white p-2.5 shadow-xl"
        role="dialog"
        aria-label="Preferințe cookie-uri"
        onKeyDown={event => { if (event.key === 'Escape') closePreferences() }}
      >
        <button type="button" onClick={closePreferences} className="cookie-consent-close absolute right-0 top-0 text-gray-500 hover:text-gray-700" aria-label="Închide"><X size={17} /></button>
        {editing ? (
          <>
            <div className="flex min-h-8 flex-wrap items-center gap-x-3 px-1 pr-9 text-sm">
              <h2 className="font-semibold">Setări cookie-uri</h2>
              {details}
            </div>
            <div className="cookie-consent-options divide-y divide-[var(--border-soft)] text-sm">
              <label><input type="checkbox" autoFocus checked={functional} onChange={event => setFunctional(event.target.checked)} />Reține numele și telefonul pentru rezervări viitoare</label>
              <label><input type="checkbox" checked={analytics} onChange={event => setAnalytics(event.target.checked)} />Statistici de vizitare Cloudflare</label>
              <label><input type="checkbox" checked={googleAnalytics} onChange={event => setGoogleAnalytics(event.target.checked)} />Google Analytics și statistici despre rezervările din campanii</label>
              <label><input type="checkbox" checked={marketing} onChange={event => setMarketing(event.target.checked)} />Măsurarea reclamelor prin Meta Pixel</label>
            </div>
            <button type="button" onClick={showGoogleAdChoices} className="mt-1 min-h-11 px-1 text-left text-sm font-semibold text-[var(--brand-teal-dark)] underline underline-offset-2">Reclame Google pe pagina Descoperă: modifică acordul</button>
          </>
        ) : (
          <p className="pl-1 pr-9 text-[13px] leading-snug text-gray-700">
            <strong className="font-semibold">Cookie-uri opționale</strong> pentru rezervări, statistici și reclame. {details}
          </p>
        )}
        <div className="cookie-consent-actions mt-2 grid grid-cols-2 gap-2">
          <button type="button" onClick={rejectOptional} className="btn-secondary">Doar necesare</button>
          {editing ? (
            <button type="button" onClick={saveSelection} className="btn-primary">Salvează</button>
          ) : (
            <button type="button" onClick={() => setPanel('preferences')} className="btn-primary flex items-center justify-center gap-1.5">
              <Settings2 size={16} aria-hidden="true" /> Opțiuni
            </button>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}
