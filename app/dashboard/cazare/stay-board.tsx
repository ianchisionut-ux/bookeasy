'use client'

import Link from 'next/link'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ArrowRight, BedDouble, ChevronLeft, ChevronRight, CircleCheck, House,
  LockKeyhole, LogIn, LogOut, Pencil, Plus, RefreshCw, Search, Settings2, Wallet, X,
} from 'lucide-react'
import { useInterfaceLanguage } from '@/lib/interface-language'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { MAX_ROOM_RATE } from '@/lib/room-catalog'
import s from './stay-board.module.css'

type Room = { id: string; name: string; capacity: number; rate: number }
type Status = 'CONFIRMED' | 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED' | 'BLOCKED'
type Stay = {
  id: string; roomId: string; arrival: string; departure: string; guests: number
  guest: string; phone: string | null; rate: number; status: Status; paid: number; version: number
}
type Inventory = { today: string; canBook: boolean; rooms: Room[]; stays: Stay[] }
type Selection = { stay: Stay } | { room: Room; date: string; block: boolean }
type Filter = 'all' | 'arrivals' | 'departures' | 'due' | Status
type Action = 'CHECKED_IN' | 'CHECKED_OUT' | 'CANCELLED'
type Translate = (ro: string, en: string) => string
type Notice = { error?: boolean; text: string }
const endpoint = '/api/business/stays'
const dayMs = 86_400_000

// Nights are local calendar dates. UTC arithmetic avoids 23/25-hour DST days.
function shift(date: string, delta: number) {
  const ms = Date.parse(date) + delta * dayMs
  return Number.isFinite(ms) ? new Date(ms).toISOString().slice(0, 10) : ''
}
function nights(arrival: string, departure: string) {
  return (Date.parse(departure) - Date.parse(arrival)) / dayMs
}
function localToday() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Bucharest' }).format(new Date())
}
function bani(amount: number) { return Math.round(amount * 100) }
function total(stay: Stay) { return nights(stay.arrival, stay.departure) * bani(stay.rate) }
function balance(stay: Stay) {
  return stay.status === 'BLOCKED' || stay.status === 'CANCELLED' ? 0 : total(stay) - bani(stay.paid)
}
function countNights(value: number, t: Translate) {
  return value + (value === 1 ? t(' noapte', ' night') : t(' nopți', ' nights'))
}
function amount(text: string) {
  return /^\d+(?:[.,]\d{1,2})?$/.test(text.trim()) ? bani(Number(text.replace(',', '.'))) : NaN
}
function formatters(english: boolean) {
  const locale = english ? 'en-GB' : 'ro-RO'
  const t: Translate = (ro, en) => english ? en : ro
  const label = { CONFIRMED: t('Confirmat', 'Confirmed'), CHECKED_IN: t('Cazat', 'Checked in'),
    CHECKED_OUT: t('Plecat', 'Checked out'), CANCELLED: t('Anulat', 'Cancelled'), BLOCKED: t('Blocat', 'Blocked') }
  const short = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const day = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' })
  const full = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
  const prices = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 })
  return {
    t, label,
    money: (value: number) => prices.format(value / 100) + t(' lei', ' RON'),
    weekday: (date: string) => day.format(Date.parse(date)),
    date: (value: string) => full.format(Date.parse(value)),
    range: (a: string, b: string) => (a.slice(0, 4) === b.slice(0, 4) ? short : full).format(Date.parse(a)) + ' – ' + full.format(Date.parse(b)),
    name: (stay: Stay) => stay.status === 'BLOCKED' ? t('Cameră blocată', 'Room blocked') : stay.guest || label[stay.status],
  }
}
type Copy = ReturnType<typeof formatters>
async function errorText(response: Response, english: boolean) {
  const detail = await response.json().catch(() => null)
  return String((english ? detail?.errorEn : detail?.error) ||
    (english ? 'Could not complete the request. Please try again.' : 'Cererea nu a putut fi procesată. Încearcă din nou.'))
}
function normalize(text: string) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s().+-]+/g, '')
}

// One cell per room/night. Departures do not block arrivals on the same day.
// A checked-out stay is historical and never masks a later booking.
function makeGrid(data: Inventory, dates: string[]) {
  const grid = new Map(data.rooms.map(room => [room.id, new Array<Stay | undefined>(dates.length).fill(undefined)]))
  for (const stay of data.stays) {
    const row = grid.get(stay.roomId)
    if (!row || stay.status === 'CANCELLED') continue
    for (let i = 0; i < dates.length; i++) {
      if (dates[i] < stay.arrival || dates[i] >= stay.departure) continue
      if (stay.status === 'CHECKED_OUT' && (dates[i] >= data.today || row[i])) continue
      row[i] = stay
    }
  }
  return grid
}
function StatusBadge({ status, copy }: { status: Status; copy: Copy }) {
  const Icon = { CONFIRMED: CircleCheck, CHECKED_IN: BedDouble, CHECKED_OUT: LogOut, BLOCKED: LockKeyhole, CANCELLED: X }[status]
  return <span className={s.badge} data-state={status}><Icon size={14} aria-hidden />{copy.label[status]}</span>
}

export default function StayBoard() {
  const { english } = useInterfaceLanguage()
  const copy = useMemo(() => formatters(english), [english])
  const { t } = copy
  const [start, setStart] = useState('')
  const [span, setSpan] = useState<7 | 14>(7)
  const [revision, setRevision] = useState(0)
  const [snapshot, setSnapshot] = useState<{ key: string; data?: Inventory; error?: string }>()
  const [notice, setNotice] = useState<Notice>()
  const [selection, setSelection] = useState<Selection>()
  const [offset, setOffset] = useState(0)
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const key = [start, span, revision, english].join(':')
  const loaded = snapshot?.key === key ? snapshot : undefined
  const data = loaded?.data
  const from = start || data?.today || ''
  const dates = useMemo(() => from ? Array.from({ length: span }, (_, i) => shift(from, i)) : [], [from, span])
  const day = dates[offset] ?? from
  const grid = useMemo(() => data ? makeGrid(data, dates) : new Map<string, (Stay | undefined)[]>(), [data, dates])
  const rooms = useMemo(() => new Map(data?.rooms.map(r => [r.id, r])), [data])
  const ledger = useMemo(() => [...(data?.stays ?? [])].sort((a, b) => a.arrival.localeCompare(b.arrival) ||
    a.departure.localeCompare(b.departure)), [data])

  useEffect(() => {
    const controller = new AbortController()
    async function read() {
      const first = start || localToday()
      const response = await fetchWithTimeout(endpoint + '?from=' + first + '&to=' + shift(first, span), {
        cache: 'no-store', signal: controller.signal,
      })
      if (!response.ok) {
        const error = await errorText(response, english)
        if (!controller.signal.aborted) setSnapshot({ key, error })
        return
      }
      const result: Inventory = await response.json()
      if (controller.signal.aborted) return
      if (!result.today || !Array.isArray(result.rooms) || !Array.isArray(result.stays)) throw new Error()
      if (!start && result.today !== first) { setStart(result.today); return }
      setSnapshot({ key, data: result })
    }
    void read().catch(() => {
      if (!controller.signal.aborted) setSnapshot({ key, error: t('Nu am putut încărca sejururile. Verifică conexiunea.', 'Could not load stays. Check your connection.') })
    })
    return () => controller.abort()
  }, [start, span, key, english, t])

  function navigate(value: string) {
    if (value && (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value) || value > '9999-12-17')) return
    setStart(value)
    setOffset(0)
    setNotice(undefined)
    setFilter('all')
    setSearch('')
  }
  function reload() { setNotice(undefined); setRevision(value => value + 1) }
  function finish(message: Notice, moveTo?: string) {
    setSelection(undefined)
    if (moveTo) navigate(moveTo)
    setNotice(message)
    setRevision(value => value + 1)
  }
  function create(block: boolean) {
    if (!data?.rooms.length || (!block && !data.canBook)) return
    const selected = day < data.today ? data.today : day
    const idx = dates.indexOf(selected)
    const room = data.rooms.find(item => !grid.get(item.id)?.[idx]) ?? data.rooms[0]
    setSelection({ room, date: selected, block })
  }

  const header = <header className="workspace-header">
    <div className="workspace-heading">
      <h1>{t('Recepție și cazare', 'Front desk & stays')}</h1>
      <p className="workspace-description">{t('Alege o noapte liberă pentru un sejur sau deschide un sejur pentru detalii.', 'Select a free night to add a stay or open an existing stay for details.')}</p>
    </div>
    <div className="workspace-actions">
      <Link href="/dashboard/servicii" className={s.btn}><Settings2 size={16} aria-hidden />{t('Camere', 'Rooms')}</Link>
      <button className={s.btn} disabled={!data?.rooms.length} onClick={() => create(true)}><LockKeyhole size={16} aria-hidden />{t('Blochează', 'Block room')}</button>
      <button className={s.primary} disabled={!data?.rooms.length || !data.canBook} onClick={() => create(false)}><Plus size={18} aria-hidden />{t('Sejur nou', 'New stay')}</button>
    </div>
  </header>
  const wrap = (children: React.ReactNode) => <div className={'dashboard-page ' + s.root} translate="no" lang={english ? 'en' : 'ro'}>
    {header}
    {notice && <p className={notice.error ? s.error : s.success} role="status">{notice.text}</p>}
    {children}
  </div>
  if (!data) return wrap(loaded?.error ? <div className={s.empty}>
    <p role="alert">{loaded.error}</p><button className={s.btn} onClick={reload}><RefreshCw size={16} />{t('Încearcă din nou', 'Try again')}</button>
    {start && <button className={s.btn} onClick={() => navigate('')}>{t('Revino la azi', 'Back to today')}</button>}
  </div> : <div role="status" className={s.empty}>{t('Se încarcă sejururile…', 'Loading stays…')}</div>)
  if (!data.rooms.length) return wrap(<div className={s.empty}>
    <House size={32} aria-hidden /><h2>{t('Configurează prima cameră', 'Set up your first room')}</h2>
    <p>{t('Adaugă numele, capacitatea și tariful pe noapte pentru fiecare cameră sau proprietate.', 'Add a name, capacity and nightly rate for each room or property.')}</p>
    <Link href="/dashboard/servicii" className={s.primary}>{t('Adaugă o cameră', 'Add a room')} <ArrowRight size={16} aria-hidden /></Link>
  </div>)

  const occupied = data.rooms.map(r => grid.get(r.id)?.[offset]).filter(Boolean)
  const blocked = occupied.filter(v => v?.status === 'BLOCKED').length
  const usable = data.rooms.length - blocked
  const booked = occupied.length - blocked
  const arrives = (r: Stay) => r.status === 'CONFIRMED' && (r.arrival === day || (day === data.today && r.arrival < day && r.departure > day))
  const leaves = (r: Stay) => r.status === 'CHECKED_IN' && (r.departure === day || (day === data.today && r.departure < day))
  const overdue = ledger.filter(r => r.status === 'CHECKED_IN' && r.departure < data.today).length
  const due = ledger.reduce((sum, r) => sum + balance(r), 0)
  const term = normalize(search)
  const matches = ledger.filter(row => {
    const show = filter === 'all' || filter === row.status || (filter === 'arrivals' && arrives(row)) ||
      (filter === 'departures' && leaves(row)) || (filter === 'due' && balance(row) > 0)
    return show && (!term || [row.guest, row.phone, rooms.get(row.roomId)?.name].some(value => value && normalize(value).includes(term)))
  })
  const filters: [Filter, string][] = [
    ['all', t('Toate', 'All')], ['arrivals', t('Sosiri în așteptare', 'Awaiting check-in')], ['departures', t('Plecări în așteptare', 'Awaiting check-out')],
    ['CONFIRMED', t('Confirmate', 'Confirmed')], ['CHECKED_IN', t('În curs', 'Checked in')], ['CHECKED_OUT', t('Încheiate', 'Checked out')],
    ['due', t('Cu rest de plată', 'Outstanding')], ['BLOCKED', t('Blocări', 'Blocks')], ['CANCELLED', t('Anulate', 'Cancelled')],
  ]
  function showList(which: Filter) {
    setSearch('')
    setFilter(which)
    document.getElementById('stay-list')?.scrollIntoView({ block: 'start' })
  }
  const period = copy.range(from, dates[span - 1])
  return wrap(<>
    {!data.canBook && <p className={s.warning}>{t('Pentru sejururi noi, verifică acordul de prelucrare a datelor din Setări. Poți gestiona sosiri, plecări, încasări și blocări de camere.', 'For new stays, review the data processing agreement in Settings. You can still manage check-ins, check-outs, payments and room blocks.')}</p>}
    <section className={s.panel} aria-labelledby="stay-dates">
      <div className={s.bar}>
        <div className={s.nav}>
          <button className={s.icon} aria-label={t('Intervalul anterior', 'Previous period')} onClick={() => navigate(shift(from, -span))}><ChevronLeft size={18} /></button>
          <button className={s.btn} onClick={() => { navigate(''); reload() }}>{t('Azi', 'Today')}</button>
          <button className={s.icon} aria-label={t('Intervalul următor', 'Next period')} onClick={() => navigate(shift(from, span))}><ChevronRight size={18} /></button>
        </div>
        <h2 id="stay-dates">{period}</h2>
        <div className={s.nav}>
          <input type="date" className={s.input} defaultValue={from} key={from} min="1000-01-01" max="9999-12-17" aria-label={t('Prima noapte afișată', 'First night shown')} onChange={event => { if (event.target.value && event.target.validity.valid) navigate(event.target.value) }} />
          <select className={s.input} value={span} onChange={event => { setOffset(0); setSpan(event.target.value === '7' ? 7 : 14) }} aria-label={t('Nopți afișate', 'Nights shown')}>
            <option value="7">{t('7 nopți', '7 nights')}</option><option value="14">{t('14 nopți', '14 nights')}</option>
          </select>
          <button className={s.icon} aria-label={t('Actualizează', 'Refresh')} onClick={reload}><RefreshCw size={17} /></button>
        </div>
      </div>
      <div className={s.stats}>
        <div>
          <span>{t('Ocupare', 'Occupancy')} · {copy.date(day)}</span>
          <strong>{usable ? Math.round(booked / usable * 100) + '%' : '—'}</strong>
          <small>{t('Camere ocupate', 'Rooms booked')} · {booked} / {usable}</small>
        </div>
        <div>
          <span>{t('Camere libere', 'Free rooms')}</span><strong>{usable - booked}</strong>
          <small>{t('Blocate', 'Blocked')} · {blocked}</small>
        </div>
        <button onClick={() => showList('arrivals')}>
          <span>{t('Sosiri', 'Arrivals')} <LogIn size={15} /></span><strong>{ledger.filter(arrives).length}</strong><small>{t('În așteptare', 'Pending check-in')}</small>
        </button>
        <button onClick={() => showList('departures')}>
          <span>{t('Plecări', 'Departures')} <LogOut size={15} /></span><strong>{ledger.filter(leaves).length}</strong>
          <small>{day === data.today && overdue ? t('Restante', 'Overdue') + ' · ' + overdue : t('În așteptare', 'Pending check-out')}</small>
        </button>
      </div>
      <div className={s.scroller} role="region" tabIndex={0} aria-label={t('Disponibilitate pe camere', 'Room availability')}>
        <table className={s.grid} style={{ minWidth: 130 + span * 76 }}>
          <thead><tr><th scope="col">{t('Cameră', 'Room')}</th>
            {dates.map((date, i) => <th key={date} scope="col">
              <button onClick={() => setOffset(i)} aria-pressed={i === offset} title={copy.date(date)}>
                {date === data.today ? t('Azi', 'Today') : copy.weekday(date)} <b>{Number(date.slice(-2))}</b>
              </button>
            </th>)}
          </tr></thead>
          <tbody>{data.rooms.map(room => {
            const row = grid.get(room.id)!
            return <tr key={room.id}>
              <th scope="row"><strong>{room.name}</strong><small>{room.capacity} {t('pers.', 'guests')} · {copy.money(bani(room.rate))}</small></th>
              {row.map((stay, i) => {
                const date = dates[i]
                if (!stay) return <td key={date} className={offset === i ? s.selected : undefined}>
                  {date < data.today ? <span>–</span> : <button className={s.free} onClick={() => setSelection({ room, date, block: !data.canBook })}
                    aria-label={[room.name, copy.date(date), data.canBook ? t('Sejur nou', 'New stay') : t('Blochează', 'Block room')].join(', ')}>
                    {data.canBook ? <Plus size={16} /> : <LockKeyhole size={15} />}
                  </button>}
                </td>
                if (i > 0 && row[i - 1] === stay) return null
                let length = 1
                while (row[i + length] === stay) length++
                const title = [copy.name(stay), room.name, copy.range(stay.arrival, stay.departure), copy.label[stay.status]].join(' · ')
                return <td key={date} colSpan={length}>
                  <button className={s.event} data-state={stay.status} title={title} aria-label={title} onClick={() => setSelection({ stay })}>
                    <b>{copy.name(stay)}</b><small>{copy.label[stay.status]}</small>
                  </button>
                </td>
              })}
            </tr>
          })}</tbody>
        </table>
      </div>
      <div className={s.legend}>{(['CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'BLOCKED'] as const).map(value =>
        <StatusBadge key={value} status={value} copy={copy} />)}</div>
    </section>
    <section className={s.panel} id="stay-list" aria-labelledby="stays-title">
      <div className={s.bar}>
        <div><h2 id="stays-title">{t('Sejururi și blocări', 'Stays & blocks')} · {matches.length}</h2>
          <small>{filter === 'arrivals' || filter === 'departures' ? copy.date(day) : period}</small>
        </div>
        <button className={s.btn} onClick={() => showList('due')}><Wallet size={16} />{t('Sold pe interval', 'Period balance')} · {copy.money(due)}</button>
        <div className={s.nav}>
          <label className={s.search}><Search size={16} /><input type="search" value={search} onChange={event => setSearch(event.target.value)}
            aria-label={t('Caută în sejururi', 'Search stays')} placeholder={t('Oaspete, telefon, cameră', 'Guest, phone, room')} /></label>
          <select className={s.input} value={filter} onChange={event => setFilter(event.target.value as Filter)} aria-label={t('Filtru sejururi', 'Stay filter')}>
            {filters.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        </div>
      </div>
      {!matches.length ? <div className={s.empty}>
        <p>{t('Nu există sejururi sau blocări pentru această selecție.', 'No stays or blocks match this selection.')}</p>
        {(search || filter !== 'all') && <button className={s.btn} onClick={() => showList('all')}>{t('Elimină filtrele', 'Clear filters')}</button>}
      </div> : <ul>{matches.map(stay =>
        <li key={stay.id}>
          <button className={s.entry} onClick={() => setSelection({ stay })}>
            <span><b>{copy.name(stay)}</b><small>{rooms.get(stay.roomId)?.name}</small></span>
            <span>{copy.range(stay.arrival, stay.departure)}
              <small>{countNights(nights(stay.arrival, stay.departure), t)}{stay.guests > 0 && ' · ' + stay.guests + t(' pers.', ' guests')}</small>
            </span>
            <span>
              <StatusBadge status={stay.status} copy={copy} />
              {stay.status === 'CHECKED_IN' && stay.departure < data.today && <small>{t('Plecare restantă', 'Overdue check-out')}</small>}
            </span>
            <span className={s.price}>{stay.status !== 'BLOCKED' && stay.status !== 'CANCELLED' && <>
              <b>{copy.money(total(stay))}</b>
              <small>{balance(stay) ? t('Rest ', 'Due ') + copy.money(balance(stay)) : t('Achitat', 'Paid')}</small>
            </>}</span>
            <ChevronRight size={17} aria-hidden />
          </button>
        </li>)}</ul>}
    </section>
    {selection && <StayDialog source={selection} data={data} copy={copy} english={english} finish={finish} dismiss={() => setSelection(undefined)} />}
  </>)
}

function StayDialog({ source, data, copy, english, finish, dismiss }: {
  source: Selection; data: Inventory; copy: Copy; english: boolean
  finish: (message: Notice, moveTo?: string) => void; dismiss: () => void
}) {
  const { t, money } = copy
  const modal = useRef<HTMLDialogElement>(null)
  const lock = useRef(false)
  const original = 'stay' in source ? source.stay : null
  const initialRoom = 'room' in source ? source.room : data.rooms.find(r => r.id === original?.roomId)
  const [mode, setMode] = useState<'details' | 'form' | 'payment' | Action>(original ? 'details' : 'form')
  const [roomId, setRoomId] = useState(initialRoom?.id ?? '')
  const room = data.rooms.find(r => r.id === roomId)
  const [arrival, setArrival] = useState('date' in source ? source.date : source.stay.arrival)
  const [departure, setDeparture] = useState(original?.departure ?? shift(arrival, 1))
  const [guests, setGuests] = useState(String(original?.guests ?? 1))
  const [guest, setGuest] = useState(original?.guest ?? '')
  const [phone, setPhone] = useState(original?.phone ?? '')
  const [rate, setRate] = useState(String(original?.rate ?? room?.rate ?? ''))
  const [paid, setPaid] = useState(String(original?.paid ?? 0))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const block = 'block' in source ? source.block : original?.status === 'BLOCKED'
  const stayLength = nights(arrival, departure)
  const cost = stayLength * amount(rate)
  const validCost = stayLength >= 1 && stayLength <= 365 && amount(rate) > 0 && Number.isSafeInteger(cost)
  const partial = amount(paid)
  const validPayment = validCost && partial >= 0 && partial <= cost
  const changedRoom = original && original.roomId !== roomId
  const key = original && { id: original.id, version: original.version }
  const actionText = {
    CANCELLED: block ? t('Deblochează camera', 'Unblock room') : t('Anulează sejurul', 'Cancel stay'),
    CHECKED_IN: t('Confirmă sosirea', 'Check in'),
    CHECKED_OUT: t('Confirmă plecarea', 'Check out'),
    payment: t('Actualizează suma încasată', 'Update amount received'),
    form: block ? t('Blochează camera', 'Block room') : original ? t('Modifică sejurul', 'Edit stay') : t('Sejur nou', 'New stay'),
    details: block ? t('Cameră blocată', 'Room blocked') : t('Detaliile sejurului', 'Stay details'),
  }
  useEffect(() => {
    const node = modal.current!
    node.showModal()
    return () => node.close()
  }, [])
  function back() {
    if (!original || mode === 'details') { dismiss(); return }
    setPaid(String(original.paid))
    setRate(String(original.rate))
    setArrival(original.arrival)
    setDeparture(original.departure)
    setGuest(original.guest)
    setGuests(String(original.guests))
    setPhone(original.phone ?? '')
    setRoomId(original.roomId)
    setError('')
    setMode('details')
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (lock.current || mode === 'details') return
    let body: Record<string, unknown>
    if (mode === 'form') {
      if (!room || !arrival || !departure || arrival < data.today || !(stayLength >= 1 && stayLength <= 365))
        return setError(t('Alege camera și o perioadă de 1–365 de nopți.', 'Select a room and a period of 1–365 nights.'))
      // Check known conflicts locally so a receptionist can correct the draft.
      // The server also verifies the entire interval under a lock.
      if (data.stays.some(stay => stay.id !== original?.id && stay.roomId === roomId &&
        stay.status !== 'CANCELLED' && stay.status !== 'CHECKED_OUT' && stay.arrival < departure && stay.departure > arrival))
        return setError(t('Camera este ocupată sau blocată în acest interval.', 'The room is booked or blocked for these nights.'))
      const fields = { roomId, arrival, departure }
      if (block) body = { ...fields, status: 'BLOCKED' }
      else {
        if (guest.trim().length < 2 || guest.trim().length > 100 || !/\p{L}/u.test(guest) || /[\p{Cc}\p{Cf}]/u.test(guest))
          return setError(t('Introdu un nume de 2–100 de caractere care conține litere.', 'Enter a name of 2–100 characters including letters.'))
        if (phone.trim() && (!/^\+?[\d ().-]+$/.test(phone.trim()) || !/^\d{7,15}$/.test(phone.replace(/\D/g, ''))))
          return setError(t('Telefonul trebuie să conțină 7–15 cifre.', 'Enter a phone number with 7–15 digits.'))
        if (!Number.isInteger(Number(guests)) || +guests < 1 || +guests > room.capacity)
          return setError(t('Verifică numărul de persoane și capacitatea camerei.', 'Check the number of guests and the room capacity.'))
        if (!validCost || amount(rate) > bani(MAX_ROOM_RATE))
          return setError(t('Verifică tariful pe noapte. Folosește cel mult două zecimale.', 'Check the nightly rate. Use at most two decimal places.'))
        if (!validPayment) return setError(t('Suma încasată trebuie să fie între zero și totalul sejurului.', 'Amount received must be between zero and the stay total.'))
        body = { ...fields, ...(key ?? { status: 'CONFIRMED' }), guest: guest.trim(), guests: Number(guests), phone: phone.trim() || null, rate: amount(rate) / 100, paid: partial / 100 }
      }
    } else if (mode === 'payment') {
      if (!validPayment) return setError(t('Suma încasată trebuie să fie între zero și totalul sejurului.', 'Amount received must be between zero and the stay total.'))
      body = { ...key, paid: partial / 100 }
    } else body = { ...key, status: mode }

    lock.current = true
    setSaving(true)
    setError('')
    try {
      const result = await fetchWithTimeout(endpoint, {
        method: original ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        redirect: 'error',
      })
      if (!result.ok) {
        const failure = await errorText(result, english)
        if ([404, 409, 412].includes(result.status)) {
          finish({ error: true, text: failure + t(' Am reîncărcat datele.', ' Data refreshed.') })
          return
        }
        setError(failure)
        return
      }
      finish({ text: t('Modificările au fost salvate.', 'Changes saved.') }, mode === 'form' ? arrival : undefined)
    } catch {
      finish({ error: true, text: t('Nu putem confirma salvarea. Verifică lista actualizată înainte de a încerca din nou.', 'We could not confirm the save. Check the refreshed list before retrying.') })
    } finally {
      lock.current = false
      setSaving(false)
    }
  }
  const guestStay = original && original.status !== 'CANCELLED' && original.status !== 'BLOCKED'
  const canArrive = original?.status === 'CONFIRMED' && arrival <= data.today && departure > data.today
  const canLeave = original?.status === 'CHECKED_IN'
  return <dialog ref={modal} className={s.dialog} aria-labelledby="stay-dialog-title"
    onCancel={event => { event.preventDefault(); if (!saving) back() }}>
    <form onSubmit={submit} autoComplete="off">
      <header className={s.bar}>
        <h2 id="stay-dialog-title">{actionText[mode]}</h2>
        <button type="button" className={s.icon} aria-label={t('Închide', 'Close')} disabled={saving} onClick={dismiss}><X size={18} /></button>
      </header>
      <fieldset disabled={saving} className={s.form}>
        {mode === 'form' ? <>
          <label className={s.full}>{t('Cameră', 'Room')}
            <select className={s.input} required value={roomId} onChange={event => {
              const next = data.rooms.find(r => r.id === event.target.value)
              setRoomId(event.target.value)
              if (!original && next) setRate(String(next.rate))
            }}>
              {!room && <option value="">{t('Alege camera', 'Select a room')}</option>}
              {data.rooms.map(item => <option key={item.id} value={item.id}>{item.name} · {item.capacity} {t('pers.', 'guests')} · {money(bani(item.rate))}</option>)}
            </select>
          </label>
          <label>{block ? t('Din', 'From') : t('Sosire', 'Arrival')}
            <input className={s.input} type="date" required min={data.today}
              value={arrival} onChange={event => {
                const next = event.target.value
                if (next && departure <= next) setDeparture(shift(next, stayLength > 0 && stayLength <= 365 ? stayLength : 1))
                setArrival(next)
              }} />
          </label>
          <label>{block ? t('Liberă din', 'Free from') : t('Plecare', 'Departure')}
            <input className={s.input} type="date" required min={shift(arrival, 1)} max={shift(arrival, 365)}
              value={departure} onChange={event => setDeparture(event.target.value)} />
          </label>
          {block ? <p className={s.full}>{t('Camera este blocată începând cu prima noapte și redevine disponibilă la data de final.', 'The room is blocked from the first night and becomes available on the end date.')}</p> : <>
            <label className={s.full}>{t('Numele oaspetelui', 'Guest name')}
              <input className={s.input} required minLength={2} maxLength={100} value={guest} onChange={event => setGuest(event.target.value)} />
            </label>
            <label>{t('Telefon (opțional)', 'Phone (optional)')}
              <input className={s.input} type="tel" maxLength={32} value={phone} onChange={event => setPhone(event.target.value)} />
            </label>
            <label>{t('Persoane', 'Guests')} · max. {room?.capacity}
              <input className={s.input} required type="number" min={1} max={room?.capacity} step={1} inputMode="numeric"
                value={guests} onChange={event => setGuests(event.target.value)} />
            </label>
            <label>{t('Lei / noapte', 'RON / night')}
              <input className={s.input} required inputMode="decimal" maxLength={9} value={rate} onChange={event => setRate(event.target.value)} />
            </label>
            <label>{t('Încasat (lei)', 'Received (RON)')}
              <input className={s.input} required inputMode="decimal" maxLength={12} value={paid} onChange={event => setPaid(event.target.value)} />
            </label>
            {changedRoom && room && amount(rate) !== bani(room.rate) &&
              <button type="button" className={s.btn + ' ' + s.full} onClick={() => setRate(String(room.rate))}>
                {t('Aplică tariful camerei', 'Use room rate')} · {money(bani(room.rate))}
              </button>}
          </>}
        </> : original && <>
          <div className={s.full + ' ' + s.summary}>
            <StatusBadge status={original.status} copy={copy} />
            <strong>{copy.name(original)}</strong>
            <div>{room?.name} · {copy.range(arrival, departure)}</div>
            {!block && original.guests > 0 && <div>{original.guests} {t('pers.', 'guests')} · {money(bani(original.rate))}{t('/noapte', '/night')}</div>}
            {original.phone && <a href={'tel:' + original.phone.replace(/[^\d+]/g, '')}>{original.phone}</a>}
          </div>
          {mode === 'payment' && <>
            <label className={s.full}>{t('Total încasat până acum (lei)', 'Total received so far (RON)')}
              <input inputMode="decimal" className={s.input} required maxLength={12} value={paid} onChange={event => setPaid(event.target.value)} />
            </label>
            <button type="button" className={s.btn + ' ' + s.full} onClick={() => setPaid(String(cost / 100))}>{t('Completează suma integrală', 'Fill in full amount')}</button>
          </>}
        </>}
        {!block && validCost && <div className={s.bill + ' ' + s.full}>
          <div><small>{countNights(stayLength, t)}</small><b>{money(cost)}</b></div>
          <div><small>{t('Încasat', 'Received')}</small><b>{Number.isFinite(partial) ? money(partial) : '—'}</b></div>
          {original?.status !== 'CANCELLED' && <div><small>{t('Rest de plată', 'Balance due')}</small><b>{validPayment ? money(cost - partial) : '—'}</b></div>}
        </div>}
        {!block && (mode === 'payment' || mode === 'form') && <p className={s.full}>
          {t('Include avansul în suma totală încasată. Înregistrarea este manuală și nu debitează oaspetele.', 'Include the deposit in the total received. This manual record does not charge the guest.')}
        </p>}
        {mode === 'details' && original && <div className={s.actions + ' ' + s.full}>
          {canArrive && <button type="button" className={s.primary} onClick={() => setMode('CHECKED_IN')}><LogIn size={16} />{actionText.CHECKED_IN}</button>}
          {canLeave && <button type="button" className={s.primary} onClick={() => setMode('CHECKED_OUT')}><LogOut size={16} />{actionText.CHECKED_OUT}</button>}
          {guestStay && <button type="button" className={s.btn} onClick={() => setMode('payment')}><Wallet size={16} />{t('Încasări', 'Payments')}</button>}
          {original.status === 'CONFIRMED' && original.departure > data.today && data.canBook && <button type="button" className={s.btn} onClick={() => setMode('form')}><Pencil size={16} />{t('Modifică sau mută', 'Edit or move')}</button>}
          {(original.status === 'CONFIRMED' || block) && <button type="button" className={s.danger} onClick={() => setMode('CANCELLED')}>{actionText.CANCELLED}</button>}
        </div>}
        {mode === 'CANCELLED' && <p className={s.warning + ' ' + s.full}>{block ?
          t('Eliberezi camera pentru această perioadă?', 'Release the room for this period?') :
          t('Anulezi sejurul și eliberezi camera? Sumele încasate nu se rambursează automat.', 'Cancel the stay and release the room? Recorded payments are not refunded automatically.')}</p>}
        {mode === 'CHECKED_IN' && <p className={s.full}>{t('Confirmi că oaspetele a sosit și a preluat camera?', 'Has the guest arrived and taken the room?')}</p>}
        {mode === 'CHECKED_OUT' && <p className={s.warning + ' ' + s.full}>{t('Confirmi plecarea? Camera se eliberează. Perioada și suma convenite se păstrează chiar și pentru o plecare anticipată.', 'Confirm departure? The room will be released. The original dates and agreed total are retained even on early departure.')}</p>}
        {error && <p role="alert" className={s.error + ' ' + s.full}>{error}</p>}
      </fieldset>
      {mode !== 'details' && <footer className={s.actions}>
        <button type="button" disabled={saving} onClick={back} className={s.btn}>{original ? t('Înapoi', 'Back') : t('Renunță', 'Discard')}</button>
        <button type="submit" disabled={saving} className={mode === 'CANCELLED' ? s.danger : s.primary}>
          {saving ? t('Se salvează…', 'Saving…') : mode === 'payment' || (mode === 'form' && !block) ? t('Salvează', 'Save') : actionText[mode]}
        </button>
      </footer>}
    </form>
  </dialog>
}
