'use client'

import { useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { requestLabels, type CnasConfigFields } from '@/lib/cnas-types'

function useCnasSave() {
  const router = useRouter()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)
  function reset() { setError(''); setSaved(false) }
  async function save(payload: object) {
    if (busy) return
    reset()
    setBusy(true)
    try {
      const response = await fetchWithTimeout('/api/business/cnas', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await response.json()
      if (!response.ok || !data.ok) {
        setError(data.error || 'Salvarea nu a fost confirmată. Reîncarcă pagina.')
        return
      }
      setSaved(true)
      router.refresh()
    } catch {
      setError('Salvarea nu a fost confirmată. Verifică rezultatul înainte să reîncerci.')
    } finally { setBusy(false) }
  }
  return { busy, save, reset, message: error
    ? <p className="text-sm text-red-700" role="alert">{error}</p>
    : saved ? <p className="text-sm text-teal-800" role="status">Modificări salvate.</p> : null }
}

export function ReviewRequest({ bookingId, previous, matched, startAt }: { bookingId: string; previous: string; matched: boolean; startAt: string }) {
  const [status, setStatus] = useState(previous)
  const { busy, save, reset, message } = useCnasSave()
  return (
    <form className="space-y-2" onSubmit={e => {
      e.preventDefault()
      if (previous !== status) void save({ action: 'review', bookingId, startAt, previous, status })
    }}>
      <div className="flex flex-wrap gap-2">
        <select className="input-field min-h-11 min-w-0 flex-1 basis-full sm:basis-52" aria-label="Decizia clinicii pentru solicitare"
          disabled={busy} value={status} onChange={e => { setStatus(e.target.value); reset() }}>
          {Object.entries(requestLabels).map(([id, label]) => <option key={id} disabled={id === 'ACCEPTED' && !matched} value={id}>{label}</option>)}
        </select>
        <Button type="submit" className="grow sm:grow-0" disabled={busy || previous === status}>
          {busy ? 'Se salvează…' : 'Salvează'}
        </Button>
      </div>
      {message}
    </form>
  )
}

export function CnasSettings({ initial, services }: {
  initial: CnasConfigFields
  services: { id: string; name: string }[]
}) {
  const [form, setForm] = useState(initial)
  const { busy, reset, save, message } = useCnasSave()
  function update(patch: Partial<CnasConfigFields>) {
    reset()
    setForm(current => ({ ...current, ...patch }))
  }
  function submit(e: FormEvent) {
    e.preventDefault()
    void save({ action: 'configure', ...form })
  }
  const invalid = form.enabled && !form.serviceIds.length
  return (
    <form onSubmit={submit} className="space-y-4">
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1">
          <label className="space-y-1 text-sm font-medium">
            <span>Casa de asigurări</span>
            <Input placeholder="Ex. CAS Sălaj" autoComplete="off" maxLength={100} value={form.casName}
              onChange={e => update({ casName: e.target.value })} />
          </label>
          <label className="space-y-1 text-sm font-medium">
            <span>Număr contract</span>
            <Input placeholder="Opțional" autoComplete="off" maxLength={60} value={form.contractNumber}
              onChange={e => update({ contractNumber: e.target.value })} />
          </label>
        </div>
        <p className="text-xs leading-relaxed text-slate-600">Aceste date pot completa scrisorile medicale noi. Păstrează certificatul, PIN-ul și licența SIUI în clinică.</p>
        <fieldset className="min-w-0">
          <legend className="text-sm font-semibold">Servicii în contract</legend>
          {!services.length && <p className="mt-2 text-sm text-slate-600">Adaugă întâi un serviciu activ în Setări.</p>}
          <div className="mt-2 max-h-80 divide-y overflow-y-auto">
            {services.map(service => {
              const { id } = service
              const selected = form.serviceIds.includes(id)
              const removeReferral = form.referralServiceIds.filter(item => item !== id)
              return (
                <div key={id} className="py-1">
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 break-words text-sm">
                    <input type="checkbox" className="h-5 w-5 shrink-0 accent-teal-700" checked={selected}
                      onChange={e => update(e.target.checked ? { serviceIds: [...form.serviceIds, id] }
                        : { serviceIds: form.serviceIds.filter(item => item !== id), referralServiceIds: removeReferral })} />
                    <span translate="no" className="min-w-0">{service.name}</span>
                  </label>
                  {selected && <label className="ml-8 flex min-h-10 cursor-pointer items-center gap-2 text-sm text-slate-600">
                    <input className="h-4 w-4 shrink-0 accent-teal-700" type="checkbox" checked={form.referralServiceIds.includes(id)}
                      onChange={e => update({ referralServiceIds: e.target.checked ? [...removeReferral, id] : removeReferral })} />
                    Cere bilet de trimitere
                  </label>}
                </div>
              )
            })}
          </div>
        </fieldset>
        <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-teal-50 p-3 text-sm text-teal-950">
          <input type="checkbox" className="h-5 w-5 shrink-0 accent-teal-700" checked={form.enabled} onChange={e => update({ enabled: e.target.checked })} />
          <span><strong>Activează solicitările CNAS</strong>
            <span className="mt-1 block">Confirm că serviciile selectate sunt în contract. Pacienții le pot solicita prin CNAS și pot alege în continuare plata privată.</span>
          </span>
        </label>
      </fieldset>
      {invalid && <p role="alert" className="text-sm text-red-700">Alege cel puțin un serviciu înainte de activare.</p>}
      <Button type="submit" className="w-full" disabled={busy || invalid}>{busy ? 'Se salvează…' : 'Salvează configurarea'}</Button>
      {message}
    </form>
  )
}
