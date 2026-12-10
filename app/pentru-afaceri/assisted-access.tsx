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
    <details id="planuri-asistenta" ref={panel} className="group mx-auto mt-6 max-w-3xl scroll-mt-24 rounded-2xl border border-[#dceae6] bg-white px-4 open:pb-4">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-[#107973] marker:hidden">
        Asistență pentru planurile Free și Pro
        <ChevronDown size={18} className="shrink-0 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <p className="mb-3 text-sm leading-6 text-[#526365]">Lasă-ne datele afacerii și te contactăm pentru acces Free sau configurare Pro.</p>
      <AccessRequestForm />
    </details>
  )
}
