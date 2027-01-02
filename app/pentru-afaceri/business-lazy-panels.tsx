'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import type { PlanPrices } from '@/lib/plan-pricing-display'
import type { SignupPromotion } from '@/lib/promotion-campaigns'

const loadDemo = () => import('./business-interactive-demo')
const loadSignup = () => import('@/app/signup/signup-form')

// Keep each panel mounted once requested, including any partially completed form.
function usePanel<T>(load: () => Promise<{ default: T }>, anchor: string) {
  const container = useRef<HTMLDivElement>(null)
  const requested = useRef(false)
  const [panel, setPanel] = useState<{ default: T } | null>(null)
  const [failed, setFailed] = useState(false)
  const activate = useCallback(() => {
    if (requested.current) return
    requested.current = true
    load().then(setPanel).catch(() => {
      requested.current = false
      setFailed(true)
    })
  }, [load])

  useEffect(() => {
    const element = container.current
    if (!element || panel) return
    if (typeof IntersectionObserver !== 'function' || location.hash === anchor) {
      activate()
      return
    }

    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return
      observer.disconnect()
      activate()
    }, { rootMargin: '480px 0px' })
    observer.observe(element)
    function followAnchor() {
      if (location.hash === anchor) activate()
    }
    window.addEventListener('hashchange', followAnchor)
    return () => {
      observer.disconnect()
      window.removeEventListener('hashchange', followAnchor)
    }
  }, [activate, anchor, panel])

  function retry() {
    setFailed(false)
    activate()
  }
  return { container, Component: panel?.default, failed, retry }
}

export function BusinessInteractiveDemo(props: Pick<PlanPrices, 'standardMinor' | 'proMinor'>) {
  const { container, Component, failed, retry } = usePanel(loadDemo, '#platforma')
  return (
    <div ref={container} className="h-[clamp(530px,78svh,690px)]">
      {Component ? <Component {...props} /> : (
        <div className="flex h-full flex-col items-center justify-center gap-4 rounded-[20px] border border-[var(--border-soft)] bg-[var(--surface-muted)] p-4 text-center text-sm">
          <strong className="text-lg">Cont demonstrativ BookEasy</strong>
          {failed
            ? <button type="button" className="btn-secondary" onClick={retry}>Reîncearcă încărcarea demonstrației</button>
            : <span role="status">Se încarcă demonstrația…</span>}
          <div className="flex flex-wrap justify-center gap-x-5 gap-y-2">
            <Link prefetch={false} className="business-text-link" href="/signup">Creează cont</Link>
            <a className="business-text-link" href="#planuri">Vezi planurile</a>
            <Link prefetch={false} className="business-text-link" href="/descopera">Descoperă afaceri</Link>
          </div>
        </div>
      )}
    </div>
  )
}

export function SignupForm(props: { prices: PlanPrices; embedded: true; launchOpen: boolean; publicPromotions: SignupPromotion[] }) {
  const { container, Component, failed, retry } = usePanel(loadSignup, '#creare-cont')
  return (
    <div ref={container} className="min-h-[25.5rem] sm:min-h-[19.5rem]">
      {Component ? <Component {...props} /> : (
        <div className="ui-stack">
          <h3 className="ui-section-title">Datele contului</h3>
          <div aria-hidden="true" className="ui-form-grid">
            <div className="h-[4.5rem] rounded-lg bg-[var(--surface-muted)]" />
            <div className="h-[4.5rem] rounded-lg bg-[var(--surface-muted)]" />
          </div>
          {failed
            ? <button type="button" className="btn-secondary" onClick={retry}>Reîncearcă încărcarea formularului</button>
            : <span role="status" className="text-sm text-[var(--foreground-muted)]">Se încarcă formularul…</span>}
          <Link prefetch={false} className="business-text-link min-h-11 text-sm" href="/signup">Deschide pagina de înscriere</Link>
        </div>
      )}
    </div>
  )
}
