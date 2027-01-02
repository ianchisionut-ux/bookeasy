'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { OnboardingProgress } from '@/components/onboarding-progress'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { isAccommodationCategory, isAppointmentCategory, offerLabel, type BusinessCategory } from '@/lib/business-categories'
import { useInterfaceLanguage } from '@/lib/interface-language'

type Item = { id?: string; name: string; durationMin?: string; price?: string; capacity?: string; inactive?: boolean }

export default function Step3Form({ category, saved, initialShowPrices, canReactivate }: {
  category: BusinessCategory; saved: Item[]; initialShowPrices: boolean; canReactivate: boolean
}) {
  const router = useRouter()
  const { english } = useInterfaceLanguage()
  const isSalon = isAppointmentCategory(category)
  const offer = offerLabel(category)
  const [items, setItems] = useState<Item[]>([])
  const [draft, setDraft] = useState<Item>({ name: '', durationMin: '', price: '', capacity: '' })
  const [loading, setLoading] = useState(false)
  const [showServicePrices, setShowServicePrices] = useState(initialShowPrices)
  const [reactivateRoomIds, setReactivateRoomIds] = useState<string[]>([])
  const [error, setError] = useState('')

  function addItem() {
    if (!draft.name.trim()) return
    if (isSalon && (!Number.isInteger(Number(draft.durationMin)) || Number(draft.durationMin) < 5 || Number(draft.durationMin) > 1440)) {
      setError('Introdu o durată între 5 și 1440 de minute pentru a putea calcula orele disponibile.')
      return
    }
    if (!isSalon && draft.capacity && !Number.isInteger(Number(draft.capacity))) {
      setError('Introdu un număr întreg de persoane.')
      return
    }
    setError('')
    setItems((prev) => [...prev, draft])
    setDraft({ name: '', durationMin: '', price: '', capacity: '' })
  }

  function removeItem(index: number) {
    setItems((prev) => prev.filter((_, i) => i !== index))
  }

  async function handleSubmit() {
    if (category === 'EVENT_VENUE' && !items.length && !saved.some(item => !item.inactive) && !reactivateRoomIds.length) {
      setError(saved.length && canReactivate
        ? 'Adaugă o sală sau bifează „Reactivează la salvare” pentru cel puțin o sală inactivă.'
        : 'Adaugă cel puțin o sală activă înainte de a continua.')
      return
    }
    setLoading(true)
    setError('')
    const services = items.map((i) => ({
      name: i.name,
      durationMin: isSalon && i.durationMin ? Number(i.durationMin) : null,
      price: showServicePrices && i.price ? Number(i.price) : null,
      capacity: !isSalon && i.capacity ? Number(i.capacity) : null,
    }))

    try {
      const response = await fetchWithTimeout('/api/onboarding', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step: 3, data: { services, showServicePrices, reactivateRoomIds } }),
      })
      if (!response.ok) { const result = await response.json(); throw new Error(typeof result.error === 'string' ? result.error : 'Serviciile nu au putut fi salvate.') }
      router.push('/onboarding/step-5')
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Conexiune eșuată. Încearcă din nou.')
      setLoading(false)
    }
  }

  if (isAccommodationCategory(category)) {
    return (
      <Card>
        <OnboardingProgress step={3} />
        <h1 className="mb-3 text-2xl font-bold tracking-tight">{english ? 'Stay requests' : 'Cereri de cazare'}</h1>
        <p className="ui-muted text-sm leading-relaxed">{english
          ? 'Guests select their dates and party size. They can call you or send their request by text.'
          : 'Oaspeții aleg perioada și numărul de persoane. Te pot suna sau îți pot trimite cererea prin SMS.'}</p>
        <p className="mt-4 text-sm leading-relaxed">{english
          ? 'After setup, go to Rooms in your dashboard to add rooms, guest capacity and nightly rates.'
          : 'După configurare, intră în Camere din panoul de administrare pentru a adăuga camere, capacități și tarife pe noapte.'}</p>
        <p className="mt-4 text-sm leading-relaxed">{english
          ? 'Requests do not hold a room. After confirming dates and the rate with the guest, add the stay under Front desk & stays.'
          : 'Cererea nu blochează camera. După ce confirmi perioada și tariful cu oaspetele, adaugă sejurul în Recepție și cazare.'}</p>
        <div className="mt-6 flex flex-wrap justify-between gap-2">
          <Button variant="secondary" onClick={() => router.push('/onboarding/step-2')}>Înapoi</Button>
          <Button onClick={handleSubmit} disabled={loading}>{loading ? 'Se salvează…' : 'Continuă'}</Button>
        </div>
        {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
      </Card>
    )
  }

  return (
    <Card>
      <OnboardingProgress step={3} />
      <p className="mb-1.5 text-xs font-semibold tracking-wide text-[var(--accent)]">Pasul 3 din 4</p>
      <h1 className="mb-2 text-2xl font-bold tracking-tight">{isSalon ? `Ce ${offer.plural} oferi?` : 'Ce săli ai disponibile?'}</h1>
      <p className="ui-muted mb-6 text-sm leading-relaxed">
        {isSalon
          ? `Adaugă ${offer.plural} și durata lor pentru orele disponibile online. Le poți completa și mai târziu din ${offer.heading}.`
          : 'Pentru rezervări online ai nevoie de cel puțin o sală activă.'}
      </p>

      <label className="mb-4 flex min-h-11 cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="size-4 shrink-0" checked={showServicePrices} onChange={e => setShowServicePrices(e.target.checked)} /> Afișează prețurile serviciilor (opțional)</label>
      {(saved.length > 0 || items.length > 0) && (
        <div className="flex flex-col gap-2 mb-4">
          {[...saved, ...items].map((item, i) => (
            <div key={item.id ?? i} className="border border-[var(--border-soft)] flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-sm">
              <div>
                <p translate="no" className="break-words font-semibold">{item.name}</p>
                <p className="text-xs ui-muted">
                  {isSalon
                    ? `${item.durationMin || '—'} min${showServicePrices && item.price ? ` · ${item.price} lei` : ''}`
                    : `${item.capacity || '—'} persoane${showServicePrices && item.price ? ` · ${item.price} lei` : ''}`}
                </p>
              </div>
              {item.id && item.inactive ? (
                <div className="text-right text-xs">
                  <span className="ui-muted">Inactivă</span>
                  {canReactivate && (
                    <label className="flex items-center gap-2 py-2">
                      <input type="checkbox" checked={reactivateRoomIds.includes(item.id)} disabled={loading}
                        onChange={event => {
                          const id = item.id
                          if (!id) return
                          const enabled = event.target.checked
                          setReactivateRoomIds(ids => enabled ? [...ids, id] : ids.filter(value => value !== id))
                          setError('')
                        }} />
                      Reactivează la salvare<span translate="no" className="sr-only"> {item.name}</span>
                    </label>
                  )}
                </div>
              ) : item.id ? <span className="text-xs ui-muted">Salvat</span> : <button onClick={() => removeItem(i - saved.length)} aria-label={`Elimină ${item.name}`} className="grid h-11 w-11 shrink-0 place-items-center ui-muted">
                ✕
              </button>}
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-[var(--border-soft)] bg-[var(--surface-muted)] p-3 sm:p-4">
        <p className="text-sm font-medium mb-2.5">Adaugă {offer.singular}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-2">
          <Input
            placeholder={`Denumire ${offer.singular}`}
            value={draft.name}
            onChange={(e) => setDraft({ ...draft, name: e.target.value })}
          />
          {isSalon ? (
            <Input
              type="number"
              placeholder="Durată obligatorie (min)"
              min={5}
              max={1440}
              value={draft.durationMin}
              onChange={(e) => setDraft({ ...draft, durationMin: e.target.value })}
            />
          ) : (
            <Input
              type="number"
              placeholder="Capacitate (persoane)"
              value={draft.capacity}
              onChange={(e) => setDraft({ ...draft, capacity: e.target.value })}
            />
          )}
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
          {showServicePrices && <Input
            type="number"
            placeholder="Preț (lei)"
            value={draft.price}
            onChange={(e) => setDraft({ ...draft, price: e.target.value })}
          />}
          <Button type="button" variant="secondary" className="min-h-11" onClick={addItem}>
            + Adaugă
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap justify-between gap-2 mt-6">
        <Button variant="secondary" onClick={() => router.push('/onboarding/step-2')}>
          ← Înapoi
        </Button>
        <Button onClick={handleSubmit} disabled={loading}>
          {loading ? 'Se salvează...' : 'Continuă →'}
        </Button>
      </div>
      {error && <p role="alert" className="text-sm text-red-600 mt-3 text-right">{error}</p>}
    </Card>
  )
}
