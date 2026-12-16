'use client'

import { useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Link2, X } from 'lucide-react'
import { businessSetupHref } from '@/lib/business-preview'
import { BusinessPublicLinks } from './business-public-links'

type Props = {
  slug: string
  category: string
  publicListed: boolean
  accountActive: boolean
  onboardingDone: boolean
  onboardingStep: number
}

export function BusinessPublicLinksButton({ slug, category, publicListed, accountActive, onboardingDone, onboardingStep }: Props) {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const pathname = usePathname()
  const hasPublicPages = category !== 'HOTEL' && category !== 'PENSIUNE'
  const visible = hasPublicPages && accountActive && publicListed

  useEffect(() => { if (open) dialog.current?.showModal() }, [open])
  useEffect(() => { dialog.current?.close() }, [pathname])

  return <>
    <button type="button" aria-label="Linkuri publice" title="Linkuri publice" aria-haspopup="dialog"
      onClick={() => setOpen(true)}
      className="inline-flex h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-[var(--accent-soft)] px-3 text-sm font-semibold text-[var(--accent-hover)] hover:brightness-95">
      <Link2 size={18} aria-hidden="true" />
      <span className="hidden min-[390px]:inline group-data-[collapsed=true]/sidebar-controls:hidden">Linkuri</span>
    </button>
    {open && createPortal(
      <dialog ref={dialog} aria-labelledby={titleId} onClose={() => setOpen(false)}
        onClick={event => {
          if (event.target === event.currentTarget || (event.target instanceof Element && event.target.closest('a'))) event.currentTarget.close()
        }}
        className="screen-only m-auto max-h-[calc(100dvh-32px)] w-[min(28rem,calc(100vw-24px))] overflow-y-auto overscroll-contain rounded-2xl bg-white p-0 text-[var(--foreground)] shadow-xl backdrop:bg-black/40">
        <div className="space-y-3 p-4 pt-2">
          <div className="flex items-center justify-between gap-2">
            <h2 id={titleId} className="text-lg font-semibold">Linkuri publice</h2>
            <button type="button" aria-label="Închide" onClick={() => dialog.current?.close()} className="grid size-11 place-items-center rounded-full hover:bg-[var(--surface-muted)]">
              <X size={20} aria-hidden="true" />
            </button>
          </div>
          <p className="ui-feedback ui-cluster" data-tone={visible ? 'success' : 'warning'}>
            {!hasPublicPages ? 'Linkurile publice sunt indisponibile pentru această categorie.'
              : !accountActive ? 'Previzualizare · cont suspendat.'
              : publicListed ? 'Pagina este vizibilă pentru clienți.' : 'Previzualizare · pagina este ascunsă pentru clienți.'}
            {accountActive && <Link href={businessSetupHref(onboardingDone, onboardingStep)} className="font-medium underline">
              {onboardingDone ? 'Setări de vizibilitate' : 'Continuă configurarea'}
            </Link>}
          </p>
          {hasPublicPages && <BusinessPublicLinks slug={slug} category={category} compact includeBooking />}
        </div>
      </dialog>, document.body)}
  </>
}
