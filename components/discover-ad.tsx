'use client'

import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePathname } from 'next/navigation'
import { ADSENSE_CLIENT, ADSENSE_DISCOVER_LAYOUT_KEY, ADSENSE_DISCOVER_SLOT } from '@/lib/adsense'

const SCRIPT_ID = 'bookeasy-adsense'
const ACCOUNT_ROUTE = /^\/(?:cont|dashboard|superadmin|fitness|login|signup|incepe|onboarding)(?:\/|$)/

// Google inserts its withdrawal link as a sibling of the current Next page.
// The page can be replaced during client navigation, leaving that link above
// the next page. Keep the original, clickable node at the end of the layout.
export function AdPrivacyFooter() {
  const pathname = usePathname()
  const footer = useRef<HTMLDivElement>(null)
  const visitedDiscover = useRef(false)

  useLayoutEffect(() => {
    if (pathname === '/' || pathname === '/descopera') visitedDiscover.current = true
    if (!visitedDiscover.current) return

    // Removing a script tag cannot unload code that already ran. Use a fresh
    // document when a soft navigation carries AdSense into an account area.
    if (ACCOUNT_ROUTE.test(pathname) && document.getElementById(SCRIPT_ID)) {
      visitedDiscover.current = false
      window.location.reload()
      return
    }

    const target = footer.current
    if (!target) return
    const placeLink = () => {
      const link = document.querySelector('body > div.google-revocation-link-placeholder')
      if (link) target.appendChild(link)
    }
    placeLink()
    // Only watch direct body children. Never move or hide a CMP dialog.
    const observer = new MutationObserver(placeLink)
    observer.observe(document.body, { childList: true })
    return () => observer.disconnect()
  }, [pathname])

  return <div ref={footer} className="bg-white text-[var(--brand-ink)]" />
}

function loadAdSense() {
  if (window.location.pathname !== '/' && window.location.pathname !== '/descopera') return null
  const existing = document.getElementById(SCRIPT_ID)
  if (existing) return existing
  const script = document.createElement('script')
  script.id = SCRIPT_ID
  script.async = true
  script.crossOrigin = 'anonymous'
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`
  script.addEventListener('error', () => { script.dataset.failed = 'true' })
  document.head.appendChild(script)
  return script
}

// Consent must remain accessible even when filters or sparse results hide the slot.
export function AdPreferences() {
  const requested = useRef(false)
  useEffect(() => {
    function reopen() {
      if (window.location.hash !== '#reclame') {
        requested.current = false
        return
      }
      if (requested.current) return
      requested.current = true
      if (!loadAdSense()) return
      const w = window as unknown as { googlefc?: { callbackQueue?: unknown[]; showRevocationMessage?: () => void } }
      w.googlefc = w.googlefc || {}
      w.googlefc.callbackQueue = w.googlefc.callbackQueue || []
      w.googlefc.callbackQueue.push(() => {
        if ((window.location.pathname === '/' || window.location.pathname === '/descopera') && window.location.hash === '#reclame') {
          w.googlefc?.showRevocationMessage?.()
        }
      })
    }
    reopen()
    window.addEventListener('hashchange', reopen)
    return () => window.removeEventListener('hashchange', reopen)
  }, [])
  return null
}

// One native in-feed ad shaped like a Descoperă card and labelled "Publicitate".
// The AdSense tag also shows Google's certified consent message (AdSense >
// Privacy & messaging, "BookEasy - Consimtamant reclame"); Google serves
// personalised, non-personalised or limited ads according to that choice.
// The card hides itself when there is no ad, so the grid never shows a gap.
export default function DiscoverAd() {
  const [filled, setFilled] = useState<boolean | null>(null)
  const slotRef = useRef<HTMLModElement>(null)
  const pushedRef = useRef(false)

  useEffect(() => {
    const slot = slotRef.current
    if (!slot) return
    const script = loadAdSense()
    if (!script) return
    const failed = () => setFilled(false)
    if (script.dataset.failed) return failed()
    script.addEventListener('error', failed)
    const updateStatus = () => {
      const status = slot.getAttribute('data-ad-status')
      if (status === 'filled') setFilled(true)
      if (status === 'unfilled') setFilled(false)
    }
    const observer = new MutationObserver(updateStatus)
    observer.observe(slot, { attributes: true, attributeFilter: ['data-ad-status'] })
    if (!pushedRef.current) {
      pushedRef.current = true
      try {
        const queue = ((window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle ||= [])
        queue.push({})
      } catch { failed() }
    }
    updateStatus()
    return () => {
      observer.disconnect()
      script.removeEventListener('error', failed)
    }
  }, [])

  if (filled === false) return null

  return (
    <aside className="marketplace-ad" aria-label="Publicitate" data-filled={filled ? 'true' : undefined}>
      <p className="marketplace-ad-label">Publicitate</p>
      <ins
        ref={slotRef}
        className="adsbygoogle"
        style={{ display: 'block' }}
        data-ad-format="fluid"
        data-ad-layout-key={ADSENSE_DISCOVER_LAYOUT_KEY}
        data-ad-client={ADSENSE_CLIENT}
        data-ad-slot={ADSENSE_DISCOVER_SLOT}
      />
    </aside>
  )
}
