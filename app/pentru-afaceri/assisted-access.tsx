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
    <details id="cere-acces-asistat" ref={panel} className="group mt-4 scroll-mt-24 border-t border-[#e2eae8]">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-2 text-sm font-semibold text-[#107973] marker:hidden">
        Acces Free sau ofertă Pro
        <ChevronDown size={18} className="shrink-0 group-open:rotate-180" aria-hidden="true" />
      </summary>
      <p className="mb-3 text-sm leading-6 text-[#526365]">Lasă-ne datele afacerii și te contactăm pentru acces Free sau configurare Pro.</p>
      <AccessRequestForm />
    </details>
  )
}
