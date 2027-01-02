'use client'

import { useInterfaceLanguage } from '@/lib/interface-language'
import { useEffect, useRef, useState } from 'react'
import { Copy, MessageSquare, Minus, Moon, Phone, Plus, Users } from 'lucide-react'
import { bookingDateKey, bucharestDateKey } from '@/lib/public-booking-dates'

// Use calendar days, not local midnights. A DST change still counts as one night.
const DAY = 86_400_000
const nextDay = (date: string) => bookingDateKey(new Date(Date.parse(date) + DAY))
const displayDate = (date: string) => date.split('-').reverse().join('.')
const plural = (count: number, noun: string) => `${count}${count % 100 >= 20 || count % 100 === 0 ? ' de' : ''} ${noun}`

function contactNumber(phone: string | null) {
  const cleaned = phone?.replace(/[\s().-]/g, '') ?? ''
  if (!/^\+?\d{7,15}$/.test(cleaned)) return null
  if (/^0\d{9}$/.test(cleaned)) return '+40' + cleaned.slice(1)
  if (/^40\d{9}$/.test(cleaned)) return '+' + cleaned
  return cleaned.replace(/^00/, '+')
}

export default function StayInquiry({ name, phone, today }: { name: string; phone: string | null; today: string }) {
  const [minimum, setMinimum] = useState(today)
  const [arrival, setArrival] = useState(today)
  const [departure, setDeparture] = useState(() => nextDay(today))
  const [guests, setGuests] = useState('2')
  const [copyStatus, setCopyStatus] = useState('')
  const preview = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const refresh = () => setMinimum(bucharestDateKey())
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])

  const earliestDeparture = nextDay(arrival >= minimum && arrival.length === 10 ? arrival : minimum)
  const count = Number(guests)
  const nights = (Date.parse(departure) - Date.parse(arrival)) / DAY
  const error = !arrival || arrival.length !== 10 || arrival < minimum
    ? 'Alege ziua sosirii începând de azi.'
    : !departure || departure.length !== 10 || !(nights >= 1)
      ? 'Alege o zi de plecare după ziua sosirii.'
      : !Number.isSafeInteger(count) || count < 1
        ? 'Introdu un număr întreg de oaspeți, cel puțin 1.'
        : ''
  const number = contactNumber(phone)
  const mobile = number && /^\+407\d{8}$/.test(number)
  const people = count === 1 ? 'o persoana' : plural(count, 'persoane')
  const { english } = useInterfaceLanguage()
  const message = error ? '' : english
    ? `Hello! Is there availability at ${name} for ${count} ${count === 1 ? 'guest' : 'guests'} from ${displayDate(arrival)} to ${displayDate(departure)}? What is the total price?`
    : `Buna ziua! Aveti cazare la ${name} pentru ${people}, cu sosire pe ${displayDate(arrival)} si plecare pe ${displayDate(departure)}? Care este pretul total?`

  useEffect(() => setCopyStatus(''), [message])

  async function copy() {
    try {
      await navigator.clipboard.writeText(message)
      setCopyStatus('Mesaj copiat. Îl poți trimite unității de cazare.')
    } catch {
      preview.current?.focus()
      preview.current?.select()
      setCopyStatus('Copiază manual textul selectat.')
    }
  }

  return (
    <div className="card grid min-w-0 overflow-hidden lg:grid-cols-2">
      <section className="min-w-0 p-4 sm:p-7 lg:p-8">
        <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Cere disponibilitatea</h2>
        <p className="ui-muted mt-2 text-sm leading-relaxed">Alege perioada și numărul de oaspeți pentru a pregăti mesajul.</p>
        <div className="mt-5 grid min-w-0 gap-4 min-[440px]:grid-cols-2">
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold">Sosire (check-in)
            <input type="date" className="input-field min-h-11 w-full min-w-0 font-normal" required min={minimum} value={arrival}
              onChange={event => {
                const date = event.target.value
                setArrival(date)
                if (date.length === 10 && date >= minimum && departure <= date) setDeparture(nextDay(date))
              }} />
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold">Plecare (check-out)
            <input type="date" className="input-field min-h-11 w-full min-w-0 font-normal" required min={earliestDeparture} value={departure} onChange={event => setDeparture(event.target.value)} />
          </label>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-y border-[var(--border-soft)] py-3">
          <label htmlFor="stay-guests" className="flex items-center gap-2 text-sm font-semibold"><Users size={17} aria-hidden />Oaspeți</label>
          <div className="flex items-center gap-1">
            <button type="button" className="btn-secondary grid size-11 place-items-center p-0!" aria-label="Scade numărul de oaspeți" disabled={count <= 1} onClick={() => setGuests(String(count - 1))}><Minus size={16} aria-hidden /></button>
            <input id="stay-guests" type="number" inputMode="numeric" min={1} step={1} required className="input-field min-h-11 w-20 text-center font-semibold" value={guests} onChange={event => setGuests(event.target.value)} />
            <button type="button" className="btn-secondary grid size-11 place-items-center p-0!" aria-label="Adaugă un oaspete" onClick={() => setGuests(String(Math.max(1, count + 1)))}><Plus size={16} aria-hidden /></button>
          </div>
        </div>
        <div role="status" className="mt-4 text-sm">
          {error ? <p className="ui-feedback" data-tone="warning">{error}</p> : (
            <p className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent-soft)] px-3 py-2 font-semibold"><Moon size={16} aria-hidden />{nights === 1 ? '1 noapte' : plural(nights, 'nopți')}</p>
          )}
        </div>
      </section>

      <section className="min-w-0 border-t border-[var(--border-soft)] bg-[var(--surface-muted)] p-4 sm:p-7 lg:border-t-0 lg:border-l lg:p-8">
        <h2 className="text-lg font-bold tracking-tight">Mesaj pentru gazdă</h2>
        <p className="ui-muted mt-2 text-sm leading-relaxed">Tu trimiți mesajul. Rezervarea este valabilă doar după confirmarea directă a unității de cazare.</p>
        {message && <>
          <textarea ref={preview} readOnly aria-label="Textul cererii" className="input-field mt-4 w-full resize-y leading-relaxed" rows={4} value={message} />
          <div className="mt-3 flex flex-wrap gap-2">
            {mobile && <a className="btn-primary inline-flex min-h-11 flex-auto items-center justify-center gap-2" href={`sms:${number}?body=${encodeURIComponent(message)}`}><MessageSquare size={16} aria-hidden />Deschide SMS</a>}
            <button type="button" className={`${mobile ? 'btn-secondary' : 'btn-primary'} inline-flex min-h-11 flex-auto items-center justify-center gap-2`} onClick={copy}><Copy size={16} aria-hidden />Copiază mesajul</button>
          </div>
          <p role="status" className="mt-2 text-sm text-[var(--accent-hover)]">{copyStatus}</p>
        </>}
        {number ? (
          <a className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--accent-hover)] hover:underline" href={`tel:${number}`}><Phone size={16} aria-hidden />Sună la {phone}</a>
        ) : (
          <p className="ui-muted mt-3 text-sm">Unitatea nu are un număr public pentru contact direct. Poți copia mesajul dacă ai deja datele de contact.</p>
        )}
      </section>
    </div>
  )
}
