'use client'

import { useRef, useState, useTransition, type FormEvent } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { useInterfaceLanguage } from '@/lib/interface-language'
import { MAX_ROOMS, MAX_ROOM_GUESTS, MAX_ROOM_NAME, MAX_ROOM_RATE, validRoomRate } from '@/lib/room-catalog'

type Room = { id: string; name: string; capacity: number | null; basePrice: number | null }
const blank = { id: '', name: '', capacity: '', price: '' }
const endpoint = '/api/business/resources'

export default function RoomCatalog({ businessId, rooms, showPrices }: {
  businessId: string; rooms: Room[]; showPrices: boolean
}) {
  const { english } = useInterfaceLanguage()
  const text = (ro: string, en: string) => english ? en : ro
  const router = useRouter()
  const field = useRef<HTMLInputElement>(null)
  const [draft, setDraft] = useState(blank)
  const [pending, setSaving] = useState(false)
  const [refreshing, startTransition] = useTransition()
  const saving = pending || refreshing
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const full = !draft.id && rooms.length >= MAX_ROOMS
  const currency = new Intl.NumberFormat(english ? 'en-GB' : 'ro-RO', { maximumFractionDigits: 2 })

  const messages: Record<string, string> = {
    invalid: text('Verifică numele, capacitatea și tariful pe noapte.', 'Check the room name, capacity and nightly rate.'),
    duplicate: text('Ai deja o cameră cu acest nume. Adaugă numărul camerei.', 'This name is in use. Add the room number.'),
    capacity: text('Capacitatea ar fi prea mică pentru un sejur confirmat. Verifică lista din Recepție și cazare.',
      'A confirmed stay has more guests than the new capacity. Check Front desk & stays.'),
    limit: text(`Poți adăuga până la ${MAX_ROOMS} de camere.`, `You can add up to ${MAX_ROOMS} rooms.`),
    history: text('Camera are sejururi sau rezervări și nu poate fi ștearsă. Verifică istoricul în Recepție și cazare.',
      'The room has stays or bookings and cannot be deleted. Check its history under Front desk & stays.'),
    missing: text('Camera nu mai există. Reîncarcă pagina.', 'Room not found. Reload the page.'),
    changed: text('Afacerea activă s-a schimbat. Reîncarcă pagina.', 'The active business changed. Reload the page.'),
    forbidden: text('Numai administratorul poate modifica aceste date.', 'Only the administrator can edit these details.'),
  }

  function edit(room?: Room) {
    setError('')
    setNotice('')
    setDraft(room ? { id: room.id, name: room.name, capacity: String(room.capacity ?? ''), price: String(room.basePrice ?? '') } : blank)
    field.current?.focus()
  }

  async function save(url: string, method: 'POST' | 'PATCH' | 'DELETE', body: object | undefined, success: string) {
    if (saving) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetchWithTimeout(url, {
        method, headers: { 'Content-Type': 'application/json', 'X-BookEasy-Rooms': businessId },
        body: JSON.stringify(body),
      })
      if (!response.ok) {
        const result = await response.json().catch(() => null)
        setError(messages[result?.code ?? result?.error] ?? text('Salvarea a eșuat. Reîncarcă pagina.', 'Unable to save. Reload the page.'))
        return
      }
      if (url.startsWith(endpoint) && (method !== 'DELETE' || url === endpoint + '/' + draft.id)) setDraft(blank)
      setNotice(success)
      startTransition(() => router.refresh())
    } catch {
      setError(text('Verifică rețeaua și reîncarcă pagina pentru a confirma schimbarea.', 'Check your connection and reload to confirm the change.'))
    } finally { setSaving(false) }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = draft.name.trim()
    const capacity = Number(draft.capacity)
    const basePrice = Number(draft.price.replace(',', '.'))
    if (!name || !Number.isInteger(capacity) || capacity < 1 || capacity > MAX_ROOM_GUESTS || !validRoomRate(basePrice)) {
      setNotice('')
      setError(messages.invalid)
      return
    }
    void save(draft.id ? endpoint + '/' + draft.id : endpoint, draft.id ? 'PATCH' : 'POST',
      { name, capacity, basePrice }, text('Camera a fost salvată.', 'Room saved.'))
  }

  return (
    <div className="dashboard-page space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="max-w-2xl">
          <h1 className="text-2xl font-semibold">{text('Camere', 'Rooms')}</h1>
          <p className="ui-muted mt-1 text-sm">{text(
            'Oaspeții îți cer disponibilitatea. După ce confirmați perioada și tariful, adaugă sejurul în Recepție și cazare.',
            'Guests ask about availability. After confirming dates and the rate, add the stay under Front desk & stays.',
          )}</p>
        </div>
        <Link className="btn-secondary" href="/dashboard/cazare">{text('Recepție și cazare', 'Front desk & stays')}</Link>
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(18rem,2fr)_minmax(0,3fr)]">
        <div className="min-w-0 space-y-4 lg:sticky lg:top-5">
          <form onSubmit={submit} className="card space-y-4 p-4 sm:p-5">
            <h2 className="font-semibold">{draft.id ? text('Editează camera', 'Edit room') : text('Adaugă o cameră', 'Add a room')}</h2>
            <label className="grid gap-1 text-sm">
              {text('Numele camerei sau al unității', 'Room or unit name')}
              <input ref={field} required disabled={saving} maxLength={MAX_ROOM_NAME} className="input-field min-w-0 scroll-mt-24"
                placeholder={text('Ex. Cameră dublă 101', 'E.g. Double room 101')}
                value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} />
            </label>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
              <label className="grid min-w-0 content-end gap-1 text-sm">
                {text('Oaspeți maximum', 'Maximum guests')}
                <input type="number" inputMode="numeric" min={1} max={MAX_ROOM_GUESTS} step={1} required disabled={saving} className="input-field min-w-0"
                  placeholder="2" value={draft.capacity} onChange={event => setDraft({ ...draft, capacity: event.target.value })} />
              </label>
              <label className="grid min-w-0 content-end gap-1 text-sm">
                {text('Tarif pe noapte (lei)', 'Nightly rate (RON)')}
                <input inputMode="decimal" pattern="[0-9]{1,6}([.,][0-9]{1,2})?" required disabled={saving} className="input-field min-w-0"
                  title={text(`Tarif între 0,01 și ${MAX_ROOM_RATE} lei`, `Rate between 0.01 and ${MAX_ROOM_RATE} RON`)}
                  placeholder="250" value={draft.price} onChange={event => setDraft({ ...draft, price: event.target.value })} />
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="btn-primary" disabled={saving || full}>
                {draft.id ? text('Salvează', 'Save changes') : text('Adaugă camera', 'Add room')}
              </button>
              {draft.id && <button type="button" className="btn-secondary" disabled={saving} onClick={() => edit()}>{text('Anulează', 'Cancel')}</button>}
            </div>
            {full && <p className="ui-muted text-sm">{messages.limit}</p>}
          </form>
          <label className="card flex cursor-pointer items-start gap-3 p-4 text-sm">
            <input type="checkbox" className="mt-0.5 size-4 shrink-0" checked={showPrices} disabled={saving}
              onChange={event => void save('/api/business/service-prices', 'PATCH', { showServicePrices: event.target.checked },
                text('Vizibilitatea tarifelor a fost salvată.', 'Rate visibility saved.'))} />
            <span>{text('Arată tarifele pe pagina publică', 'Show rates on your public page')}</span>
          </label>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {notice && <p role="status" className="text-sm text-[var(--accent)]">{notice}</p>}
        </div>
        <section className="card min-w-0 p-4 sm:p-5">
          <h2 className="font-semibold">{text('Camere în profil', 'Rooms on your profile')} ({rooms.length})</h2>
          {!rooms.length && <p className="ui-muted mt-3 text-sm">{text(
            'Adaugă câte o cameră cu nume distinct. Pentru o cabană oferită integral, adaugă o singură unitate.',
            'Add a distinct name for each room. For a whole cabin rental, add just one unit.',
          )}</p>}
          <ul className="mt-2 divide-y divide-[var(--border-soft)]">
            {rooms.map(room => (
              <li key={room.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 last:pb-0">
                <div className="min-w-0">
                  <p translate="no" className="font-medium [overflow-wrap:anywhere]">{room.name}</p>
                  <p className="ui-muted mt-1 text-sm">
                    {room.capacity === 1 ? text('1 oaspete', '1 guest') : room.capacity
                      ? text(`${room.capacity} oaspeți`, `${room.capacity} guests`) : text('Adaugă capacitatea', 'Add capacity')}
                    {' · '}
                    {room.basePrice !== null && validRoomRate(room.basePrice)
                      ? currency.format(room.basePrice) + text(' lei/noapte', ' RON/night') : text('Adaugă tariful', 'Add rate')}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-sm font-medium">
                  <button type="button" className="min-h-11 text-[var(--accent)]" disabled={saving}
                    aria-label={text('Editează', 'Edit') + ' ' + room.name} onClick={() => edit(room)}>{text('Editează', 'Edit')}</button>
                  <button type="button" className="min-h-11 text-red-700" disabled={saving}
                    aria-label={text('Șterge', 'Delete') + ' ' + room.name} onClick={() => {
                      if (window.confirm(text(`Ștergi definitiv „${room.name}”?`, `Permanently delete “${room.name}”?`))) {
                        void save(endpoint + '/' + room.id, 'DELETE', undefined, text('Camera a fost ștearsă.', 'Room deleted.'))
                      }
                    }}>{text('Șterge', 'Delete')}</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}
