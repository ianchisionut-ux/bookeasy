'use client'

import { useInterfaceLanguage } from '@/lib/interface-language'
import { useEffect, useRef, useState } from 'react'
import { Copy, MessageSquare, Minus, Moon, Phone, Plus, Users } from 'lucide-react'
import { bookingDateKey, bucharestDateKey } from '@/lib/public-booking-dates'
import type { StayRoom } from '@/lib/stay-rooms'

// Use calendar days, not local midnights. A DST change still counts as one night.
const DAY = 86_400_000
const validDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  Number.isFinite(Date.parse(date)) && bookingDateKey(new Date(date)) === date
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

function money(bani: number, english: boolean) {
  const digits = bani % 100 === 0 ? 0 : 2
  return (bani / 100).toLocaleString(english ? 'en-GB' : 'ro-RO', {
    minimumFractionDigits: digits, maximumFractionDigits: digits,
  }) + (english ? ' RON' : ' lei')
}

type StayInquiryProps = {
  name: string
  phone: string | null
  today: string
  rooms: StayRoom[]
}

export default function StayInquiry({ name, phone, today, rooms }: StayInquiryProps) {
  const { english } = useInterfaceLanguage()
  const [minimum, setMinimum] = useState(today)
  const [arrival, setArrival] = useState(today)
  const [departure, setDeparture] = useState(() => nextDay(today))
  const [guests, setGuests] = useState('2')
  const [choice, setChoice] = useState('')
  const [copyStatus, setCopyStatus] = useState('')
  const preview = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    const refresh = () => setMinimum(bucharestDateKey())
    refresh()
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [])

  const validArrival = validDate(arrival) && arrival >= minimum && arrival < '9999-12-31'
  const earliestDeparture = nextDay(validArrival ? arrival : minimum)
  const count = /^\d+$/.test(guests) ? Number(guests) : 0
  const validCount = Number.isSafeInteger(count) && count >= 1
  const nights = (Date.parse(departure) - Date.parse(arrival)) / DAY
  const error = !validArrival
    ? english ? 'Choose a check-in date from today onwards.' : 'Alege ziua sosirii începând de azi.'
    : !validDate(departure) || !(nights >= 1)
      ? english ? 'Check-out must be after check-in.' : 'Alege o zi de plecare după ziua sosirii.'
      : !validCount
        ? english ? 'Enter a whole number of guests, at least 1.' : 'Introdu un număr întreg de oaspeți, cel puțin 1.'
        : ''
  const eligible = validCount ? rooms.filter(room => room.capacity >= count) : []
  const selected = eligible.find(room => room.title === choice)
  const multiple = rooms.length > 0 && validCount && eligible.length === 0
  const total = !error && selected?.nightlyBani != null ? selected.nightlyBani * nights : null
  const nightLabel = english ? `${nights} ${nights === 1 ? 'night' : 'nights'}` : nights === 1 ? '1 noapte' : plural(nights, 'nopți')
  const number = contactNumber(phone)
  const mobile = number && /^\+407\d{8}$/.test(number)
  const people = count === 1 ? 'o persoana' : plural(count, 'persoane')
  const request = selected
    ? english ? `Room preference: ${selected.title}.` : `Preferinta: ${selected.title}.`
    : rooms.length
      ? english ? 'Which room or combination of rooms would you suggest?' : 'Ce camera sau combinatie de camere recomandati?'
      : ''
  const message = error ? '' : english
    ? `Hello! Is there availability at ${name} for ${count} ${count === 1 ? 'guest' : 'guests'} from ${displayDate(arrival)} to ${displayDate(departure)}? ${request ? request + ' ' : ''}What is the total price?`
    : `Buna ziua! Aveti cazare la ${name} pentru ${people}, cu sosire pe ${displayDate(arrival)} si plecare pe ${displayDate(departure)}? ${request ? request + ' ' : ''}Care este pretul total?`

  useEffect(() => setCopyStatus(''), [message])

  function changeGuests(next: string) {
    setGuests(next)
    if (selected && Number(next) > selected.capacity) setChoice('')
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(message)
      setCopyStatus(english ? 'Message copied. Send it directly to the host.' : 'Mesaj copiat. Îl poți trimite unității de cazare.')
    } catch {
      preview.current?.focus()
      preview.current?.select()
      setCopyStatus(english ? 'Copy the selected text manually.' : 'Copiază manual textul selectat.')
    }
  }

  return (
    <div translate="no" lang={english ? 'en' : 'ro'} className="card grid min-w-0 overflow-hidden lg:grid-cols-2">
      <section className="min-w-0 p-4 sm:p-7 lg:p-8">
        <h2 className="text-xl font-bold tracking-tight sm:text-2xl">{english ? 'Check with the host' : 'Cere disponibilitatea'}</h2>
        <p className="ui-muted mt-2 text-sm leading-relaxed">
          {english ? 'Choose dates and guest count to prepare your message.' : 'Alege perioada și numărul de oaspeți pentru a pregăti mesajul.'}
        </p>
        <div className="mt-5 grid min-w-0 gap-4 min-[440px]:grid-cols-2">
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold">{english ? 'Check-in' : 'Sosire (check-in)'}
            <input type="date" className="input-field min-h-11 w-full min-w-0 font-normal" required min={minimum} max="9999-12-30" value={arrival}
              onChange={event => {
                const date = event.target.value
                setArrival(date)
                if (validDate(date) && date >= minimum && date < '9999-12-31' && departure <= date) setDeparture(nextDay(date))
              }} />
          </label>
          <label className="grid min-w-0 gap-1.5 text-sm font-semibold">{english ? 'Check-out' : 'Plecare (check-out)'}
            <input type="date" className="input-field min-h-11 w-full min-w-0 font-normal" required min={earliestDeparture} max="9999-12-31" value={departure} onChange={event => setDeparture(event.target.value)} />
          </label>
        </div>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-y border-[var(--border-soft)] py-3">
          <label htmlFor="stay-guests" className="flex items-center gap-2 text-sm font-semibold"><Users size={17} aria-hidden />{english ? 'Guests' : 'Oaspeți'}</label>
          <div className="flex items-center gap-1">
            <button type="button" className="btn-secondary grid size-11 place-items-center p-0!" aria-label={english ? 'Remove a guest' : 'Scade numărul de oaspeți'} disabled={!validCount || count <= 1} onClick={() => changeGuests(String(count - 1))}><Minus size={16} aria-hidden /></button>
            <input id="stay-guests" type="number" inputMode="numeric" min={1} step={1} required className="input-field min-h-11 w-20 text-center font-semibold" value={guests} onChange={event => changeGuests(event.target.value)} />
            <button type="button" className="btn-secondary grid size-11 place-items-center p-0!" aria-label={english ? 'Add a guest' : 'Adaugă un oaspete'} disabled={count >= Number.MAX_SAFE_INTEGER} onClick={() => changeGuests(String(validCount ? count + 1 : 1))}><Plus size={16} aria-hidden /></button>
          </div>
        </div>
        {eligible.length > 0 && (
          <fieldset className="mt-4 min-w-0">
            <legend className="text-sm font-bold">{english ? 'Room preference' : 'Preferință de cazare'}</legend>
            <p className="ui-muted mt-1 text-xs leading-relaxed">
              {english ? 'These options match your group size. The host checks availability.' : 'Opțiunile corespund numărului de oaspeți. Gazda verifică disponibilitatea.'}
            </p>
            <div className="mt-2 grid max-h-72 gap-2 overflow-y-auto p-1">
              {eligible.map(room => (
                <label key={room.title} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-[var(--border-soft)] px-3 py-2 text-sm has-checked:border-[var(--accent)] has-checked:bg-[var(--accent-soft)]">
                  <input type="radio" name="stay-room" className="size-4 shrink-0 accent-[var(--accent)]" checked={selected === room} onChange={() => setChoice(room.title)} />
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <strong className="block font-semibold">{room.title}</strong>
                    <span className="ui-muted text-xs">
                      {english ? `Up to ${room.capacity} ${room.capacity === 1 ? 'guest' : 'guests'}` : `Max. ${room.capacity === 1 ? '1 oaspete' : plural(room.capacity, 'oaspeți')}`}
                      {room.nightlyBani !== null && <> · {money(room.nightlyBani, english)}{english ? '/night' : '/noapte'}</>}
                    </span>
                  </span>
                </label>
              ))}
            </div>
            <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-3 px-4 text-sm">
              <input type="radio" name="stay-room" className="size-4 shrink-0 accent-[var(--accent)]" checked={!selected} onChange={() => setChoice('')} />
              {english ? 'Ask for suggestions or multiple rooms' : 'Cer o recomandare sau mai multe camere'}
            </label>
          </fieldset>
        )}
        <div role="status" className="mt-4 text-sm">
          {error ? <p className="ui-feedback" data-tone="warning">{error}</p> : (
            <div className="rounded-xl bg-[var(--accent-soft)] p-3 [overflow-wrap:anywhere]">
              <p className="flex items-center gap-2 font-semibold"><Moon size={16} aria-hidden />{nightLabel}</p>
              {total !== null && selected?.nightlyBani != null ? (
                <>
                  <p className="mt-2 flex flex-wrap items-baseline justify-between gap-1">
                    <span>{english ? 'Estimated total' : 'Total estimat'}</span>
                    <strong className="text-xl tabular-nums">{money(total, english)}</strong>
                  </p>
                  <p className="mt-1 text-xs leading-relaxed">{selected.title} · {money(selected.nightlyBani, english)} × {nightLabel}</p>
                </>
              ) : (
                <p className="mt-1 leading-relaxed">
                  {multiple
                    ? english ? 'Your group may need several rooms. Ask the host for suitable options and the total price.' : 'Pentru acest grup pot fi necesare mai multe camere. Cere gazdei o recomandare și prețul total.'
                    : english ? 'Ask the host for the total price.' : 'Cere gazdei prețul total.'}
                </p>
              )}
            </div>
          )}
        </div>
      </section>

      <section className="min-w-0 border-t border-[var(--border-soft)] bg-[var(--surface-muted)] p-4 sm:p-7 lg:border-t-0 lg:border-l lg:p-8">
        <h2 className="text-lg font-bold tracking-tight">{english ? 'Message to the host' : 'Mesaj pentru gazdă'}</h2>
        <p className="ui-muted mt-2 text-sm leading-relaxed">
          {english ? 'You send the message yourself. This is an inquiry. Only the host can confirm availability, the final price and your stay.' : 'Tu trimiți mesajul. Aceasta este o cerere. Doar gazda poate confirma disponibilitatea, prețul final și rezervarea.'}
        </p>
        {message && <>
          <textarea ref={preview} readOnly aria-label={english ? 'Inquiry text' : 'Textul cererii'} className="input-field mt-4 w-full resize-y leading-relaxed" rows={6} value={message} />
          <div className="mt-3 flex flex-wrap gap-2">
            {mobile && <a className="btn-primary inline-flex min-h-11 flex-auto items-center justify-center gap-2" href={`sms:${number}?body=${encodeURIComponent(message)}`}><MessageSquare size={16} aria-hidden />{english ? 'Open SMS' : 'Deschide SMS'}</a>}
            <button type="button" className={`${mobile ? 'btn-secondary' : 'btn-primary'} inline-flex min-h-11 flex-auto items-center justify-center gap-2`} onClick={copy}><Copy size={16} aria-hidden />{english ? 'Copy message' : 'Copiază mesajul'}</button>
          </div>
          <p role="status" className="mt-2 text-sm text-[var(--accent-hover)]">{copyStatus}</p>
        </>}
        {number ? (
          <a className="mt-2 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--accent-hover)] hover:underline" href={`tel:${number}`}><Phone size={16} aria-hidden />{english ? 'Call' : 'Sună la'} {phone}</a>
        ) : (
          <p className="ui-muted mt-3 text-sm">{english ? 'No public number is listed. If you have the contact details, copy and send the message yourself.' : 'Unitatea nu are un număr public pentru contact direct. Poți copia mesajul dacă ai deja datele de contact.'}</p>
        )}
      </section>
    </div>
  )
}
