'use client'

import { useEffect, useState, type MouseEvent } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { Cookie, Settings2, X } from 'lucide-react'
import { COOKIE_CONSENT_CHANGED_EVENT, COOKIE_CONSENT_KEY, COOKIE_PREFERENCES_OPEN_EVENT, readCookieConsent, type CookieConsentValue } from '@/lib/cookie-consent'
import { usePathname } from 'next/navigation'

export default function CookieConsent() {
  const [visible, setVisible] = useState(false)
  const [functional, setFunctional] = useState(false)
  const [analytics, setAnalytics] = useState(false)
  const [googleAnalytics, setGoogleAnalytics] = useState(false)
  const [marketing, setMarketing] = useState(false)
  const pathname = usePathname()
  const inDashboard = pathname?.startsWith('/dashboard') || pathname?.startsWith('/superadmin')
  const onSignup = pathname === '/signup'

  useEffect(() => {
    // Înrolarea pornește doar cu stocarea esențială. Alegerea funcțională rămâne
    // accesibilă din linkul de sub formular, fără a acoperi câmpurile pe mobil.
    const saved = readCookieConsent()
    setVisible(!onSignup && saved?.googleAnalytics === undefined)
    const restorePreferences = (saved: CookieConsentValue | null) => {
      setFunctional(saved?.functional ?? false)
      setAnalytics(saved?.analytics ?? false)
      setGoogleAnalytics(saved?.googleAnalytics ?? false)
      setMarketing(saved?.marketing ?? false)
    }
    restorePreferences(saved)
    const openPreferences = () => {
      restorePreferences(readCookieConsent())
      setVisible(true)
    }
    window.addEventListener(COOKIE_PREFERENCES_OPEN_EVENT, openPreferences)
    return () => window.removeEventListener(COOKIE_PREFERENCES_OPEN_EVENT, openPreferences)
  }, [onSignup])

  function save(options: Required<Pick<CookieConsentValue, 'functional' | 'analytics' | 'googleAnalytics' | 'marketing'>>) {
    const consent: CookieConsentValue = { essential: true, ...options, version: 3, savedAt: new Date().toISOString() }
    try {
      localStorage.setItem(COOKIE_CONSENT_KEY, JSON.stringify(consent))
      if (!options.functional) localStorage.removeItem('bookeasy_customer_info')
    } catch {}
    window.dispatchEvent(new CustomEvent(COOKIE_CONSENT_CHANGED_EVENT, { detail: consent }))
    setVisible(false)
  }

  const rejectOptional = () => save({ functional: false, analytics: false, googleAnalytics: false, marketing: false })
  const saveSelection = () => save({ functional, analytics, googleAnalytics, marketing })
  const closePreferences = () => {
    const saved = readCookieConsent()
    if (saved && saved.googleAnalytics === undefined) {
      save({ functional: saved.functional, analytics: saved.analytics, googleAnalytics: false, marketing: saved.marketing })
      return
    }
    setVisible(false)
  }

  // Keep the touch dialog outside any page transforms or horizontal scrollers.
  // Native/PWA viewports must not be resized when preferences are dismissed.
  function isolateTap(event: MouseEvent<HTMLDivElement>) {
    event.stopPropagation()
  }

  if (!visible) return null

  const dialog = onSignup ? (
    <div className="cookie-consent-sheet cookie-consent-sheet--compact rounded-2xl border border-[var(--border-soft)] bg-white p-3 shadow-xl" role="dialog" aria-label="Preferințe cookie-uri">
      <button type="button" onClick={closePreferences} className="cookie-consent-close absolute right-0 top-0 text-gray-500 hover:text-gray-700" aria-label="Închide"><X size={16} /></button>
      <p className="pr-6 text-sm font-semibold text-[var(--brand-ink)]">Preferințe de stocare</p>
      <p className="mt-1 pr-3 text-xs leading-snug text-gray-600">Alegi separat ce date se memorează și ce instrumente de analiză se activează. <Link href="/legal/cookies" className="font-semibold text-[var(--brand-teal-dark)] underline">Detalii</Link></p>
      <label className="mt-2 flex items-start gap-2 text-xs"><input type="checkbox" checked={functional} onChange={event => setFunctional(event.target.checked)} />Memorează numele și telefonul pentru rezervări viitoare</label>
      <label className="mt-1 flex items-start gap-2 text-xs"><input type="checkbox" checked={analytics} onChange={event => setAnalytics(event.target.checked)} />Permite statisticile de vizitare Cloudflare</label>
      <label className="mt-1 flex items-start gap-2 text-xs"><input type="checkbox" checked={googleAnalytics} onChange={event => setGoogleAnalytics(event.target.checked)} />Permite statisticile de vizitare Google Analytics</label>
      <label className="mt-1 flex items-start gap-2 text-xs"><input type="checkbox" checked={marketing} onChange={event => setMarketing(event.target.checked)} />Permite măsurarea reclamelor prin Meta Pixel</label>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={rejectOptional} className="btn-secondary !px-2 !py-2">Fără opționale</button>
        <button type="button" onClick={saveSelection} className="btn-primary !px-2 !py-2">Salvează alegerea</button>
      </div>
    </div>
  ) : (
    <div className="cookie-consent-sheet rounded-[22px] border border-[var(--border-soft)] bg-white p-4 shadow-2xl sm:p-5" role="dialog" aria-label="Preferințe cookie-uri">
      <button type="button" onClick={closePreferences} className="cookie-consent-close absolute right-0 top-0 text-gray-400 hover:text-gray-700" aria-label="Închide"><X size={17} /></button>
      <div className="flex items-start gap-3 pr-7">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--brand-teal-soft)] text-[var(--brand-teal-dark)]"><Cookie size={19} /></span>
        <div>
          <p className="font-semibold text-[var(--brand-ink)]">Preferințe pentru site</p>
          <p className="mt-1 text-xs leading-relaxed text-gray-600 sm:text-sm">Sesiunea este necesară pentru autentificare. Poți alege separat statisticile Cloudflare, statisticile Google Analytics și măsurarea reclamelor prin Meta Pixel.</p>
          <Link href="/legal/cookies" className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-[var(--brand-teal-dark)] hover:underline"><Settings2 size={13} /> Detalii și politica de cookie-uri</Link>
        </div>
      </div>
      <div className="mt-4 grid gap-2 text-sm">
        <label className="flex items-start gap-2"><input type="checkbox" checked={functional} onChange={event => setFunctional(event.target.checked)} />Memorarea numelui și telefonului pentru rezervări viitoare</label>
        <label className="flex items-start gap-2"><input type="checkbox" checked={analytics} onChange={event => setAnalytics(event.target.checked)} />Statistici de vizitare prin Cloudflare</label>
        <label className="flex items-start gap-2"><input type="checkbox" checked={googleAnalytics} onChange={event => setGoogleAnalytics(event.target.checked)} />Statistici de vizitare prin Google Analytics</label>
        <label className="flex items-start gap-2"><input type="checkbox" checked={marketing} onChange={event => setMarketing(event.target.checked)} />Măsurarea reclamelor prin Meta Pixel</label>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <button type="button" onClick={rejectOptional} className="btn-secondary w-full">Fără opționale</button>
        <button type="button" onClick={saveSelection} className="btn-primary w-full">Salvează alegerea</button>
      </div>
    </div>
  )

  return createPortal(
    <div className="screen-only cookie-consent-layer" data-admin={inDashboard || undefined} onClick={isolateTap}>
      {dialog}
    </div>,
    document.body,
  )
}
