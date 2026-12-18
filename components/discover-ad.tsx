'use client'

import { useEffect, useRef, useState } from 'react'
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
    if (!slot || pushedRef.current) return
    pushedRef.current = true
    loadAdSense()
    // Arriving from "Reclame Google: modifică acordul" on another page.
    if (window.location.hash === '#reclame') {
      const w = window as unknown as { googlefc?: { callbackQueue?: unknown[]; showRevocationMessage?: () => void } }
      w.googlefc = w.googlefc || {}
      w.googlefc.callbackQueue = w.googlefc.callbackQueue || []
      w.googlefc.callbackQueue.push(() => w.googlefc?.showRevocationMessage?.())
    }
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
