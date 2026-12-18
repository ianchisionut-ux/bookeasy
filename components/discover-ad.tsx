'use client'

import { useEffect, useRef, useState } from 'react'
import { COOKIE_CONSENT_CHANGED_EVENT, hasGoogleAdsConsent } from '@/lib/cookie-consent'
import { ADSENSE_CLIENT, ADSENSE_DISCOVER_LAYOUT_KEY, ADSENSE_DISCOVER_SLOT } from '@/lib/adsense'

const SCRIPT_ID = 'bookeasy-adsense'

function loadAdSense() {
  if (document.getElementById(SCRIPT_ID)) return
  const script = document.createElement('script')
  script.id = SCRIPT_ID
  script.async = true
  script.crossOrigin = 'anonymous'
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`
  document.head.appendChild(script)
}

// One native in-feed ad shaped like a Descoperă card and labelled "Publicitate".
// Nothing renders without consent, and the card hides itself when Google has
// no ad to fill it with, so the grid never shows an empty box.
export default function DiscoverAd() {
  const [allowed, setAllowed] = useState(false)
  const [filled, setFilled] = useState<boolean | null>(null)
  const slotRef = useRef<HTMLModElement>(null)
  const pushedRef = useRef(false)

  useEffect(() => {
    const update = () => setAllowed(hasGoogleAdsConsent())
    update()
    window.addEventListener(COOKIE_CONSENT_CHANGED_EVENT, update)
    return () => window.removeEventListener(COOKIE_CONSENT_CHANGED_EVENT, update)
  }, [])

  useEffect(() => {
    const slot = slotRef.current
    if (!allowed || !slot || pushedRef.current) return
    pushedRef.current = true
    loadAdSense()
    try {
      const queue = ((window as unknown as { adsbygoogle?: unknown[] }).adsbygoogle ||= [])
      queue.push({})
    } catch { setFilled(false) }
    const observer = new MutationObserver(() => {
      const status = slot.getAttribute('data-ad-status')
      if (status === 'filled') setFilled(true)
      if (status === 'unfilled') setFilled(false)
    })
    observer.observe(slot, { attributes: true, attributeFilter: ['data-ad-status'] })
    return () => observer.disconnect()
  }, [allowed])

  if (!allowed || filled === false) return null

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
