'use client'

import { useId, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { useInterfaceLanguage } from '@/lib/interface-language'
import type { DpaState } from '@/lib/dpa-status'

type OverrideState = Pick<DpaState, 'id' | 'allowed' | 'party' | 'overrideEnabled' | 'overrideRevision' | 'overrideChangedAt'>

export function EmptyDpa() {
  const { english } = useInterfaceLanguage()
  return <div translate="no" className="text-sm">
    <h3 className="font-medium">{english ? 'Data processing agreement' : 'Acord GDPR'}</h3>
    <p className="text-slate-600">{english ? 'No copy signed in BookEasy.' : 'Niciun exemplar semnat în BookEasy.'}</p>
  </div>
}

export function BookingOverride({ state, name }: { state: OverrideState; name: string }) {
  const { english } = useInterfaceLanguage()
  const router = useRouter()
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [saving, setSaving] = useState(false)
  const [refreshing, startTransition] = useTransition()
  const [error, setError] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [saved, setSaved] = useState<{ enabled: boolean; revision: string } | null>(null)
  const busy = saving || refreshing
  const enabled = !state.allowed && (saved?.enabled ?? state.overrideEnabled)

  async function save(next: boolean) {
    if (busy || state.allowed || (next && !confirmed)) return
    setSaving(true)
    setError('')
    const failure = english ? 'Could not verify the change. Refresh the page to check the status.' : 'Nu am putut verifica modificarea. Reîncarcă pagina pentru a verifica starea.'
    try {
      const response = await fetch('/api/superadmin/businesses/' + encodeURIComponent(state.id) + '/booking-override', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          enabled: next,
          expectedRevision: saved?.revision ?? state.overrideRevision,
          expectedParty: state.party,
          confirmed: true,
        }),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || data?.success !== true || data.enabled !== next || typeof data.revision !== 'string') {
        setError(response.status === 409
          ? (english ? 'This business has changed. Check the latest details before trying again.' : 'Datele afacerii s-au schimbat. Verifică informațiile actuale înainte să încerci din nou.')
          : !english && typeof data?.error === 'string' ? data.error : failure)
        return
      }
      setSaved({ enabled: data.enabled, revision: data.revision })
    } catch {
      setError(failure)
    } finally {
      dialog.current?.close()
      setSaving(false)
      startTransition(() => router.refresh())
    }
  }

  return <div translate="no" className="mt-3 border-t border-[var(--border-soft)] pt-3 text-sm">
    <div className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h3 id={id} className="font-semibold leading-5 text-[var(--brand-ink)]">
          {english ? 'Allow bookings without a validated data processing agreement' : 'Permite rezervări fără acord GDPR validat'}
        </h3>
        <p id={id + '-detail'} role="status" className={enabled ? 'mt-1 text-amber-900' : 'mt-1 text-slate-600'}>
          {state.allowed
            ? (english ? 'The data processing agreement is already validated. No exception is needed.' : 'Acordul GDPR este deja validat. Excepția nu este necesară.')
            : enabled
              ? (english ? 'Exception active. The agreement still needs validation. Turning this off pauses new bookings only.' : 'Excepție activă. Acordul GDPR rămâne nevalidat. Dezactivarea oprește doar rezervările noi.')
              : (english ? 'New bookings are paused until the agreement is validated. Existing bookings are unchanged.' : 'Rezervările noi sunt oprite până la validarea acordului GDPR. Cele existente rămân intacte.')}
        </p>
        {!state.allowed && state.overrideChangedAt && !saved && <p className="mt-1 text-xs text-slate-500">
          {english ? 'Last change' : 'Ultima modificare'} · <time dateTime={state.overrideChangedAt}>
            {new Date(state.overrideChangedAt).toLocaleString(english ? 'en-GB' : 'ro-RO', { timeZone: 'Europe/Bucharest', dateStyle: 'medium', timeStyle: 'short' })}
          </time>
        </p>}
      </div>
      <button type="button" role="switch" aria-checked={enabled} aria-labelledby={id} aria-describedby={id + '-detail'}
        disabled={busy || state.allowed} aria-busy={busy}
        className="inline-flex min-h-11 w-12 shrink-0 items-center rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50"
        onClick={() => {
          if (enabled) return void save(false)
          setConfirmed(false)
          setError('')
          dialog.current?.showModal()
        }}>
        <span className={`flex h-7 w-12 items-center rounded-full p-1 ${enabled ? 'bg-[var(--accent)]' : 'bg-slate-400'}`} aria-hidden>
          <span className={`size-5 rounded-full bg-white shadow-sm motion-safe:transition-transform ${enabled ? 'translate-x-5' : ''}`} />
        </span>
      </button>
    </div>
    {error && <p role="alert" className="mt-2 text-red-700">{error}</p>}
    <dialog ref={dialog} aria-labelledby={id + '-title'} aria-describedby={id + '-info'}
      onCancel={event => { if (busy) event.preventDefault() }}
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-5 text-[var(--brand-ink)] shadow-xl backdrop:bg-slate-950/50 sm:p-6">
      <h3 id={id + '-title'} className="text-lg font-semibold">{english ? 'Allow new bookings?' : 'Permiți rezervări noi?'}</h3>
      <p className="mt-2 break-words font-semibold">{name}</p>
      <p id={id + '-info'} className="mt-2 leading-5 text-slate-700">
        {english ? 'This exception applies to this business only. It does not sign or validate the agreement in BookEasy. Existing bookings stay unchanged.'
          : 'Excepția se aplică doar acestei afaceri. Acordul GDPR rămâne nevalidat în BookEasy și păstrează starea actuală a semnăturilor. Rezervările existente rămân intacte.'}
      </p>
      <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-xl bg-amber-50 p-3 text-amber-950">
        <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]" checked={confirmed} disabled={busy} onChange={event => setConfirmed(event.target.checked)} />
        {english ? 'I understand this switch does not replace the agreement or other binding legal act required to process personal data.'
          : 'Înțeleg că această excepție nu înlocuiește acordul sau alt act juridic obligatoriu pentru prelucrarea datelor.'}
      </label>
      <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <button type="button" className="btn-secondary min-h-11 px-4" disabled={busy} onClick={() => dialog.current?.close()}>
          {english ? 'Cancel' : 'Renunță'}
        </button>
        <button type="button" className="btn-primary min-h-11 px-4 disabled:opacity-50" disabled={!confirmed || busy} onClick={() => void save(true)}>
          {busy ? (english ? 'Saving…' : 'Se salvează…') : (english ? 'Allow bookings' : 'Permite rezervări')}
        </button>
      </div>
    </dialog>
  </div>
}
