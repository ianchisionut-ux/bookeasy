'use client'

import Image from 'next/image'
import { useEffect, useRef, useState } from 'react'
import { CalendarDays, CalendarCheck2, ChevronRight, MessageSquareText, Plus, Scissors, UsersRound } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { ro } from 'date-fns/locale'
import {
  DEMO_CLIENTS, DEMO_LIMIT, DEMO_SERVICES, DEMO_STATUS, demoToday,
  type DemoAction, type DemoState,
} from '@/lib/demo-account'
import { CookiePreferencesButton } from '@/components/cookie-preferences-button'
import DemoBookingDialog from './demo-booking-dialog'
import DemoCalendar from './demo-calendar'
import './account.css'

const tabs = [
  { title: 'Calendar', icon: CalendarDays },
  { title: 'Programări', icon: CalendarCheck2 },
  { title: 'Clienți', icon: UsersRound },
  { title: 'Servicii', icon: Scissors },
  { title: 'SMS', icon: MessageSquareText },
] as const
type Section = typeof tabs[number]['title']
type Selection = { id?: string; time?: string; clientId?: string; serviceId?: string }
const endpoint = '/api/demo/cont'
const client = (id: string) => DEMO_CLIENTS.find(c => c.id === id)!
const service = (id: string) => DEMO_SERVICES.find(s => s.id === id)!

export default function DemoAccount() {
  const [state, setState] = useState<DemoState | null>(null)
  const [section, setSection] = useState<Section>('Calendar')
  const [date, setDate] = useState(() => demoToday())
  const [selection, setSelection] = useState<Selection | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const saving = useRef(false)

  useEffect(() => {
    const controller = new AbortController()
    async function open() {
      try {
        const response = await fetch(endpoint, { cache: 'no-store', signal: controller.signal })
        const result = await response.json()
        if (!response.ok || !result.state) setError(result.error || 'Demo indisponibil momentan.')
        else {
          const loaded: DemoState = result.state
          setState(loaded)
          const last = loaded.bookings.at(-1)
          if (last && !loaded.bookings.some(b => b.date === demoToday())) setDate(last.date)
        }
      } catch {
        if (!controller.signal.aborted) setError('Nu s-a putut deschide demo-ul. Verifică legătura la internet.')
      }
    }
    void open()
    return () => controller.abort()
  }, [])

  useEffect(() => {
    if (!notice) return
    const timeout = window.setTimeout(() => setNotice(''), 4000)
    return () => window.clearTimeout(timeout)
  }, [notice])

  async function mutate(action: DemoAction) {
    if (!state || saving.current) return false
    saving.current = true
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response = await fetch(endpoint, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: state.revision, action }),
      })
      const result = await response.json()
      if (result.state) setState(result.state)
      if (!response.ok || !result.state) {
        setError(result.error || 'Modificarea nu a fost salvată.')
        return false
      }
      if (action.type === 'create' || action.type === 'edit') {
        setDate(action.booking.date)
        if (action.type === 'create') setSection('Calendar')
        setNotice(action.type === 'create' ? 'Programare salvată. Deschide-o pentru a simula un SMS.' : 'Programare actualizată.')
      }
      if (action.type === 'block' || action.type === 'unblock') {
        setNotice(action.type === 'block' ? 'Interval blocat.' : 'Interval deblocat.')
      }
      return true
    } catch {
      setError('Conexiune întreruptă. Reîncarcă pagina pentru a verifica modificarea.')
      return false
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  if (!state) return (
    <main className="grid min-h-dvh place-content-center gap-4 p-6 text-center">
      {error ? <><p role="alert">{error}</p><button className="btn-secondary" onClick={() => location.reload()}>Încearcă din nou</button></>
        : <p role="status">Se deschide contul demo…</p>}
    </main>
  )

  const count = state.bookings.length
  const full = count >= DEMO_LIMIT
  const rows = state.bookings.slice().sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time))
  const sms = section === 'SMS'
  const listed = sms ? rows.filter(b => b.status !== 'CANCELLED') : rows
  function select(next: Selection) {
    setError('')
    setNotice('')
    if (!next.id && full) {
      setSection('Programări')
      return
    }
    setSelection(next)
  }

  return (
    <div className="demo-workspace">
      <header className="demo-header screen-only">
        <div className="demo-width flex min-h-16 items-center gap-2">
          <Image src="/logo-mark-square.png" alt="" width={36} height={36} unoptimized />
          <div className="leading-tight">
            <span className="block text-xs text-gray-500">bookeasy.ro</span>
            <strong>Studio Demo</strong>
          </div>
          <div className="ml-auto text-right">
            <div className="text-sm font-bold tabular-nums">{count} / {DEMO_LIMIT} programări</div>
            <button type="button" className="inline-flex items-center gap-1 text-xs font-medium text-teal-800" onClick={() => setSection('SMS')}>
              <MessageSquareText size={14} /> SMS simulate
            </button>
          </div>
        </div>
      </header>
      <nav className="demo-tabs screen-only" aria-label="Cont demo">
        {tabs.map(({ title, icon: Icon }) => (
          <button key={title} type="button" aria-current={section === title ? 'page' : undefined} onClick={() => {
            setSection(title)
            setError('')
            setNotice('')
            window.scrollTo(0, 0)
          }}>
            <Icon size={20} aria-hidden="true" />{title}
          </button>
        ))}
      </nav>
      <main className="demo-width py-3 sm:py-5">
        <div className="screen-only mb-3 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{sms ? 'Simulare SMS' : section}</h1>
          {full ? <button className="btn-secondary" onClick={() => setSection('Programări')}>Vezi programările</button> :
            <button className="btn-primary flex items-center gap-1 !px-4" onClick={() => select({})}>
              <Plus size={18} aria-hidden="true" /> Programare
            </button>}
        </div>
        {!selection && error && <p className="mb-3 rounded-xl bg-red-50 p-3 text-sm text-red-900" role="alert">{error}</p>}
        {notice && <p className="mb-3 rounded-xl bg-teal-100 p-3 text-sm text-teal-900" role="status">{notice}</p>}
        {full && <p className="mb-3 text-sm text-amber-900">Ai folosit cele 10 programări disponibile. Le poți modifica și poți simula SMS-uri în continuare.</p>}
        {section === 'Calendar' && (
          <>
            {!count && <p className="demo-intro">Alege o zi și adaugă prima programare cu un client fictiv.</p>}
            <DemoCalendar state={state} date={date} onDate={setDate} onAdd={time => select({ time })}
              onBooking={id => select({ id })} busy={busy} error={error} mutate={mutate} />
          </>
        )}
        {(section === 'Programări' || sms) && (
          <>
            {sms && <p className="demo-intro">Alege o programare pentru reconfirmare sau reminder. Mesajele sunt simulate, fără expediere și fără costuri.</p>}
            <div className="demo-list card">
              {!listed.length && <p className="p-6 text-center text-sm">Adaugă o programare{sms ? ' pentru a încerca trimiterea unui SMS' : ''}.</p>}
              {listed.map(b => (
                <button key={b.id} onClick={() => select({ id: b.id })}>
                  <span className="demo-time">{format(parseISO(b.date), 'd MMM', { locale: ro })}<strong>{b.time}</strong></span>
                  <span className="grow"><strong>{client(b.clientId).name}</strong>{service(b.serviceId).name}</span>
                  <span className="demo-status">{sms ? 'Simulează' : DEMO_STATUS[b.status]}</span><ChevronRight size={17} />
                </button>
              ))}
            </div>
            {sms && state.sms.length > 0 && (
              <>
                <h2 className="mb-2 mt-6 font-bold">Ultimele simulări</h2>
                <div className="demo-list card">
                  {state.sms.map((message, index) => (
                    <div className="demo-history" key={message.at + index}>
                      <MessageSquareText size={20} />
                      <span className="grow"><strong>{client(message.clientId).name}</strong>
                        {message.kind === 'confirmation' ? 'Reconfirmare' : 'Reminder'} · {format(parseISO(message.at), 'dd.MM, HH:mm')}
                      </span>
                      <span className="demo-status">Simulat</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </>
        )}
        {section === 'Clienți' && (
          <>
            <p className="demo-intro">Selectează un client fictiv pentru o programare. Numerele de telefon sunt simulate.</p>
            <div className="demo-list card">
              {DEMO_CLIENTS.map(c => (
                <button key={c.id} onClick={() => select({ clientId: c.id })}>
                  <span className="demo-avatar">{c.name.split(' ').map(part => part[0]).join('')}</span>
                  <span className="grow"><strong>{c.name}</strong>{c.phone}</span>
                  <span>{rows.filter(b => b.clientId === c.id).length} progr.</span>
                  <Plus size={18} />
                </button>
              ))}
            </div>
          </>
        )}
        {section === 'Servicii' && (
          <>
            <p className="demo-intro">Selectează un serviciu pentru a vedea orele disponibile.</p>
            <div className="demo-list card">
              {DEMO_SERVICES.map(s => (
                <button key={s.id} onClick={() => select({ serviceId: s.id })}>
                  <span className="h-10 w-1 rounded-full" style={{ backgroundColor: s.color }} />
                  <span className="grow"><strong>{s.name}</strong>{s.duration} min</span>
                  <strong>{s.price} lei</strong><Plus size={18} />
                </button>
              ))}
            </div>
          </>
        )}
        <footer className="screen-only mt-4 text-center text-xs leading-5 text-slate-600">
          Cont demo separat în acest browser · Folosește doar date fictive.
          <div><CookiePreferencesButton className="min-h-11 underline underline-offset-2" /></div>
        </footer>
      </main>
      {selection && (
        <DemoBookingDialog state={state} booking={state.bookings.find(b => b.id === selection.id)}
          date={date} time={selection.time} clientId={selection.clientId} serviceId={selection.serviceId}
          busy={busy} mutate={mutate} error={error} smsMode={sms}
          onClose={() => { setError(''); setSelection(null) }} />
      )}
    </div>
  )
}
