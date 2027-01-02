'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import type { DpaState } from '@/lib/dpa-status'

export function DpaReview({ state, name }: { state: DpaState; name:string }) {
  const [busy, setBusy] = useState(false)
  const [message,setMessage] = useState('')
  const router = useRouter()
  const revoke = state.external
  async function save(form: HTMLFormElement) {
    const data = new FormData(form)
    setBusy(true)
    setMessage('')
    try {
      const res = await fetch('/api/superadmin/businesses/' + encodeURIComponent(state.id) + '/dpa', {
        method:'POST', headers:{ 'Content-Type':'application/json' },
        body: JSON.stringify({ action: revoke ? 'REVOKED':'APPROVED', expectedParty:state.party, reference:data.get('reference'), signedOn:revoke ? undefined : data.get('date'), confirmed:data.get('agree') === 'on' }),
      })
      if (!res.ok) throw new Error((await res.json()).error || 'Nu s-a salvat verificarea.')
      form.reset()
      setMessage('Verificarea a fost înregistrată.')
      router.refresh()
    } catch (e) { setMessage(e instanceof Error ? e.message : 'Reîncearcă salvarea.') }
    finally { setBusy(false) }
  }
  return <section id="acord-date" className="card mb-4 p-4 sm:p-5">
    <h2 className="text-lg font-semibold">Acord de prelucrare a datelor</h2>
    <p className="mt-1 text-sm">{state.allowed ? state.internal ? 'Acord contrasemnat în BookEasy.' : 'Acord extern verificat.' : 'Programările noi sunt oprite. Programările existente rămân accesibile.'}</p>
    {state.pending && <a className="mt-2 inline-block text-sm font-semibold underline" href="#documente-b2b">Verifică acordul primit pentru contrasemnare</a>}
    {state.needsReview && <p className="mt-2 text-sm text-amber-900">Verifică identitatea fiscală din acord și dovezile de semnare. Poate fi necesar un nou exemplar.</p>}
    {state.outdated && <p className="mt-2 text-sm text-amber-900">Exemplarul vechi indică Vercel. Verifică dovada informării despre Cloudflare, dreptul de obiecție și necesitatea actualizării acordului.</p>}
    {state.review && <p className="mt-2 break-words text-sm">Ultima verificare externă · {revoke ? 'activă' : 'inactivă'} · {state.review.reference}{state.review.signedOn && ' · ' + state.review.signedOn}</p>}
    {(!state.internal || revoke) && <details className="mt-3 text-sm">
      <summary className="cursor-pointer font-semibold text-[var(--accent-hover)]">{revoke ? 'Retrage validarea externă' : 'Am un acord semnat în afara BookEasy'}</summary>
      {!state.party ? <p className="mt-3">Salvează mai întâi denumirea juridică și, pentru firme, CUI-ul.</p> :
      <form className="mt-3 grid max-w-2xl gap-3" onSubmit={e=>{ e.preventDefault(); void save(e.currentTarget) }}>
        <strong>{name} · {state.party}</strong>
        <label>{revoke ? 'Motivul retragerii' : 'Număr sau referință din arhiva contractelor'}
          <input className="input-field mt-1 w-full" name="reference" minLength={4} maxLength={150} required />
          <span className="text-xs text-slate-600">Păstrează originalul în arhivă. Fără CNP sau alte date sensibile.</span>
        </label>
        {!revoke && <label>Data semnării de ambele părți<input type="date" name="date" className="input-field mt-1 w-full" required /></label>}
        <label className="flex items-start gap-2"><input className="mt-0.5 size-4 shrink-0" name="agree" type="checkbox" required />
          {revoke ? 'Retrag validarea. În lipsa altui acord valid, programările noi se opresc.' : 'Am verificat originalul, dreptul de reprezentare, semnăturile ambelor părți și acoperirea serviciilor și furnizorilor actuali.'}</label>
        <button type="submit" className="btn-primary justify-self-start px-4 py-2" disabled={busy}>{busy ? 'Se salvează…' : revoke ? 'Retrage validarea' : 'Înregistrează acordul verificat'}</button>
      </form>}
    </details>}
    {message && <p role="status" className="mt-2 text-sm">{message}</p>}
  </section>
}
