'use client'

import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { bookingTerminology, isPublicCategory } from '@/lib/business-categories'

type CopyStatus = 'idle' | 'copying' | 'copied' | 'failed'

function CopyableLink({ path, label, compact }: { path: string; label: string; compact: boolean }) {
  const [status, setStatus] = useState<CopyStatus>('idle')
  const address = `bookeasy.ro${path}`
  const CopyIcon = status === 'copied' ? Check : Copy

  useEffect(() => {
    if (status !== 'copied') return
    const timeout = window.setTimeout(() => setStatus('idle'), 2000)
    return () => window.clearTimeout(timeout)
  }, [status])

  async function copy() {
    setStatus('copying')
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${path}`)
      setStatus('copied')
    } catch {
      setStatus('failed')
    }
  }

  const copyButton = (
    <button
      type="button"
      aria-label={`Copiază linkul pentru ${label.toLowerCase()}`}
      title="Copiază linkul"
      onClick={copy}
      disabled={status === 'copying'}
      className={compact
        ? 'inline-flex h-11 w-24 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-soft)] bg-white text-xs font-medium text-[var(--accent-hover)] hover:bg-[var(--accent-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]'
        : 'btn-secondary text-sm whitespace-nowrap'}
    >
      {compact && <CopyIcon size={15} aria-hidden />}
      {status === 'copied' ? 'Copiat!' : 'Copiază'}
    </button>
  )

  return (
    <div className="min-w-0">
      {compact ? (
        <div className="flex h-14 min-w-0 items-center gap-1 rounded-xl border border-[var(--border-soft)] bg-white p-1">
          <a
            href={path}
            target="_blank"
            rel="noopener noreferrer"
            title={address}
            className="flex min-h-11 min-w-0 flex-1 flex-col justify-center rounded-lg px-2 py-1 text-[var(--foreground)] hover:bg-[var(--accent-soft)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]"
          >
            <span className="truncate text-xs font-semibold sm:text-sm">{label}</span>
            <span className="truncate text-xs text-gray-500">{address}</span>
          </a>
          {copyButton}
        </div>
      ) : (
        <>
          <p className="text-xs text-gray-500 mb-1">{label}</p>
          <div className="flex items-center gap-2">
            <a href={path} target="_blank" rel="noopener noreferrer" className="input-field flex-1 truncate text-[var(--accent)]">
              {address}
            </a>
            {copyButton}
          </div>
        </>
      )}
      <p role="status" className={status === 'failed' ? 'mt-1 text-xs text-amber-800' : 'sr-only'}>
        {status === 'failed' ? 'Deschide linkul și copiază adresa din browser.' : status === 'copied' ? `Link copiat pentru ${label.toLowerCase()}.` : ''}
      </p>
    </div>
  )
}

export function BusinessPublicLinks({ slug, category, compact = false, includeBooking = isPublicCategory(category) }: { slug: string; category: string; compact?: boolean; includeBooking?: boolean }) {
  const booking = bookingTerminology(category)

  return (
    <div
      role={compact ? 'group' : undefined}
      aria-label={compact ? 'Linkurile publice ale afacerii' : undefined}
      className={compact ? 'grid w-full min-w-0 grid-cols-[repeat(auto-fit,minmax(min(100%,16rem),1fr))] gap-2' : 'flex flex-col gap-3'}
    >
      <CopyableLink path={`/${slug}`} label="Profil public" compact={compact} />
      {includeBooking && <CopyableLink path={`/${slug}/rezerva`} label={`${booking.heading} online`} compact={compact} />}
    </div>
  )
}
