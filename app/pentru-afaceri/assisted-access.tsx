'use client'

import { useEffect, useRef } from 'react'
import { ChevronDown } from 'lucide-react'
import AccessRequestForm from '@/components/access-request-form'

export default function AssistedAccess() {
  const panel = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    function openFromLink() {
      const details = panel.current
      if (details && window.location.hash === `#${details.id}`) details.open = true
    }

    openFromLink()
    window.addEventListener('hashchange', openFromLink)
    return () => window.removeEventListener('hashchange', openFromLink)
  }, [])

  return (
    <details id="planuri-asistenta" ref={panel} className="group mx-auto mt-6 max-w-3xl scroll-mt-24 rounded-xl border border-[var(--border-soft)] bg-white px-4 open:pb-4">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-[var(--accent)] marker:hidden">
        Cere o ofertă personalizată
        <ChevronDown size={18} className="shrink-0 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <p className="mb-3 text-sm leading-6 text-[var(--foreground-muted)]">Spune-ne ce are nevoie clinica ta sau ce integrare dorești. Te contactăm pentru configurare și preț.</p>
      <AccessRequestForm />
    </details>
  )
}
