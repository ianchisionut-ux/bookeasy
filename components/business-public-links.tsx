'use client'

import { useEffect, useState } from 'react'
import { Check, Copy } from 'lucide-react'
import { bookingTerminology, isPublicCategory, isAccommodationCategory } from '@/lib/business-categories'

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
        ? 'ui-touch-target inline-flex w-24 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[var(--border-soft)] bg-[var(--surface)] text-xs font-medium text-[var(--accent-hover)] hover:bg-[var(--accent-soft)] disabled:opacity-60'
        : 'btn-secondary text-sm whitespace-nowrap'}
    >
      {compact && <CopyIcon size={15} aria-hidden />}
      {status === 'copied' ? 'Copiat!' : 'Copiază'}
    </button>
  )

  return (
    <div className="min-w-0">
      {compact ? (
        <div className="ui-list-item flex h-14 items-center gap-1 p-1">
          <a
            href={path}
            target="_blank"
            rel="noopener noreferrer"
            title={address}
            className="ui-touch-target flex flex-1 flex-col justify-center rounded-lg px-2 py-1 text-[var(--foreground)] hover:bg-[var(--accent-soft)]"
          >
            <span className="truncate text-xs font-semibold sm:text-sm">{label}</span>
            <span translate="no" className="ui-muted truncate text-xs">{address}</span>
          </a>
          {copyButton}
        </div>
      ) : (
        <>
          <p className="text-xs text-gray-500 mb-1">{label}</p>
          <div className="flex items-center gap-2">
            <a translate="no" href={path} target="_blank" rel="noopener noreferrer" className="input-field flex-1 truncate text-[var(--accent)]">
              {address}
            </a>
            {copyButton}
          </div>
        </>
      )}
      <p role="status" data-tone="warning" className={status === 'failed' ? 'ui-feedback mt-1' : 'sr-only'}>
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
      className={compact ? 'ui-grid w-full gap-2' : 'ui-stack'}
    >
      <CopyableLink path={`/${slug}`} label="Profil public" compact={compact} />
      {includeBooking && <CopyableLink path={`/${slug}/rezerva`} label={isAccommodationCategory(category) ? booking.heading : `${booking.heading} online`} compact={compact} />}
    </div>
  )
}
