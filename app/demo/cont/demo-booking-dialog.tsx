'use client'

import { useEffect, useRef, useState, type FormEvent } from 'react'
import { CheckCircle2, MessageSquareText, Send, X } from 'lucide-react'
import {
  DEMO_CLIENTS, DEMO_LIMIT, DEMO_SERVICES, DEMO_STATUS, DEMO_TIMES, slotFree,
  type DemoAction, type DemoBooking, type DemoState, type DemoStatus,
} from '@/lib/demo-account'
import './demo-booking-dialog.css'

type Props = {
  state: DemoState
  booking?: DemoBooking
  date: string
  time?: string
  clientId?: string
  serviceId?: string
  smsMode?: boolean
  busy: boolean
  error: string
  mutate: (action: DemoAction) => Promise<boolean>
  onClose: () => void
}

const smsLabels = { confirmation: 'Reconfirmare SMS', reminder: 'SMS reminder' }
type SmsKind = keyof typeof smsLabels

export default function DemoBookingDialog(props: Props) {
  const { state, booking, busy, error, mutate, onClose } = props
  const dialog = useRef<HTMLDialogElement>(null)
  const title = useRef<HTMLHeadingElement>(null)
  const [date, setDate] = useState(booking?.date ?? props.date)
  const [clientId, setClientId] = useState(booking?.clientId ?? props.clientId ?? DEMO_CLIENTS[0].id)
  const [serviceId, setServiceId] = useState(() => {
    if (booking) return booking.serviceId
    if (props.serviceId) return props.serviceId
    const times = props.time ? [props.time] : DEMO_TIMES
    return DEMO_SERVICES.find(item => times.some(start => slotFree(state, date, start, item.duration)))?.id ?? DEMO_SERVICES[0].id
  })
  const [status, setStatus] = useState<DemoStatus>(booking?.status ?? 'CONFIRMED')
  const [sms, setSms] = useState<SmsKind | null>(null)
  const [sent, setSent] = useState(false)

  const client = DEMO_CLIENTS.find(item => item.id === clientId) ?? DEMO_CLIENTS[0]
  const service = DEMO_SERVICES.find(item => item.id === serviceId) ?? DEMO_SERVICES[0]
  const free = date ? DEMO_TIMES.filter(time =>
    (status === 'CANCELLED' && date === booking?.date && time === booking.time) ||
    slotFree(state, date, time, service.duration, booking?.id)
  ) : []
  const [time, setTime] = useState(() => booking?.time ?? props.time ?? free[0] ?? '')
  const available = free.some(slot => slot === time)
  const atLimit = !booking && state.bookings.length >= DEMO_LIMIT
  const changed = !booking || booking.date !== date || booking.time !== time || booking.status !== status ||
    booking.clientId !== clientId || booking.serviceId !== serviceId
  const canSave = changed && !atLimit && available && !busy
  const smsMode = Boolean(props.smsMode && booking)
  const canSimulate = booking && booking.status !== 'CANCELLED'
  const displayDate = date.split('-').reverse().join('.')

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  useEffect(() => {
    title.current?.focus()
  }, [sms])

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSave) return
    const values = { clientId, serviceId, date, time, status }
    const action: DemoAction = booking
      ? { type: 'edit', booking: { ...values, id: booking.id } }
      : { type: 'create', booking: values }
    if (await mutate(action)) onClose()
  }

  async function simulate() {
    if (!sms || !booking || !canSimulate || busy || changed || sent) return
    if (await mutate({ type: 'sms', id: booking.id, kind: sms })) setSent(true)
  }

  const smsOptions = canSimulate && (
    <div className="grid gap-2 border-t border-[var(--border-soft)] pt-3">
      <p className="ui-form-hint">{changed ? 'Salvează modificările înainte de a simula un SMS.' : 'Simulare SMS · fără trimitere sau costuri'}</p>
      <div className="demo-booking-actions">
        <button type="button" className="btn-secondary" disabled={busy || changed} onClick={() => setSms('confirmation')}>{smsLabels.confirmation}</button>
        <button type="button" className="btn-secondary" disabled={busy || changed} onClick={() => setSms('reminder')}>{smsLabels.reminder}</button>
      </div>
    </div>
  )

  return (
    <dialog
      className="ui-dialog demo-booking-dialog"
      ref={dialog}
      aria-labelledby="demo-booking-title"
      onCancel={event => { event.preventDefault(); if (!busy) onClose() }}
      onClick={event => event.stopPropagation()}
    >
      <header className="flex items-center justify-between gap-2">
        <div>
          <p className="ui-caption font-semibold text-[var(--brand-teal-dark)]">
            {sms ? 'Simulare SMS' : `Cont demo · ${state.bookings.length}/${DEMO_LIMIT} programări`}
          </p>
          <h2 className="ui-section-title outline-none" ref={title} tabIndex={-1} id="demo-booking-title">
            {sms ? smsLabels[sms] : smsMode ? 'Alege tipul de SMS' : booking ? 'Detalii programare' : 'Programare nouă'}
          </h2>
        </div>
        <button type="button" className="grid size-11 shrink-0 place-items-center rounded-full bg-gray-50" onClick={onClose} disabled={busy} aria-label="Închide"><X size={20} /></button>
      </header>

      {atLimit ? (
        <div className="ui-stack">
          <p className="ui-feedback" data-tone="warning">Ai atins limita de {DEMO_LIMIT} programări. Poți modifica programările existente și simula mesaje SMS.</p>
          <button type="button" className="btn-secondary" onClick={onClose}>Închide</button>
        </div>
      ) : sms && booking ? (
        <div className="ui-stack">
          <div className="rounded-2xl bg-[var(--surface-muted)] p-4">
            <p className="mb-3 flex flex-wrap items-center gap-2 text-sm"><MessageSquareText size={17} aria-hidden="true" /><strong>{client.name}</strong> {client.phone}</p>
            <p className="rounded-xl border border-[var(--border-soft)] bg-white p-3 text-sm leading-relaxed">
              Bună! {sms === 'confirmation' ? 'Te rugăm să confirmi programarea' : 'Îți reamintim de programarea'} pentru {service.name} din {displayDate}, ora {booking.time}.
              {sms === 'confirmation' && <span className="block pt-1 font-medium text-[var(--brand-teal-dark)]">[Link de confirmare]</span>}
            </p>
          </div>
          {sent ? (
            <p role="status" className="ui-feedback flex items-start gap-2" data-tone="success">
              <CheckCircle2 className="shrink-0" size={18} aria-hidden="true" />
              Simulare reușită. Niciun SMS trimis, zero credite consumate.
            </p>
          ) : (
            <p className="ui-form-hint">În acest cont, trimiterea este simulată. Clientul nu primește SMS și nu se consumă credit.</p>
          )}
          {error && <p className="ui-feedback" data-tone="error" role="alert">{error}</p>}
          <div className="demo-booking-actions">
            <button type="button" className="btn-secondary" disabled={busy} onClick={() => { setSms(null); setSent(false) }}>Înapoi</button>
            {sent ? <button type="button" className="btn-primary" onClick={onClose}>Închide</button> : (
              <button type="button" className="btn-primary flex items-center justify-center gap-2" disabled={busy || changed} onClick={simulate}>
                <Send size={16} aria-hidden="true" />{busy ? 'Se simulează…' : 'Trimite SMS'}
              </button>
            )}
          </div>
        </div>
      ) : smsMode ? (
        <div className="ui-stack">
          <div className="text-sm">
            <p><strong>{client.name}</strong> · {client.phone}</p>
            <p className="mt-1 ui-muted">{service.name} · {displayDate} · {time}</p>
          </div>
          {smsOptions || <p className="ui-form-hint">Programarea este anulată. Alege o altă programare.</p>}
        </div>
      ) : (
        <form className="ui-stack" onSubmit={save}>
          <label className="ui-form-field">
            <span className="ui-form-label flex flex-wrap justify-between gap-1">Client fictiv <span className="ui-form-hint">{client.phone}</span></span>
            <select className="input-field" value={clientId} onChange={event => setClientId(event.target.value)} disabled={busy}>
              {DEMO_CLIENTS.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <label className="ui-form-field">
            <span className="ui-form-label flex flex-wrap justify-between gap-1">Serviciu <span className="ui-form-hint">{service.duration} min · {service.price} lei</span></span>
            <select className="input-field" value={serviceId} onChange={event => setServiceId(event.target.value)} disabled={busy}>
              {DEMO_SERVICES.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
          <div className="demo-booking-when">
            <label className="ui-form-field"><span className="ui-form-label">Data</span>
              <input type="date" className="input-field" required min="2000-01-01" max="2099-12-31" value={date} onChange={event => setDate(event.target.value)} disabled={busy} />
            </label>
            <label className="ui-form-field"><span className="ui-form-label">Ora</span>
              <select className="input-field" required value={available ? time : ''} onChange={event => setTime(event.target.value)} disabled={busy || !free.length}>
                {!available && <option value="">{free.length ? 'Alege' : '—'}</option>}
                {free.map(slot => <option key={slot} value={slot}>{slot}</option>)}
              </select>
            </label>
          </div>
          {date && !available && <p className="ui-form-hint" role="status">{free.length ? 'Alege o oră disponibilă.' : 'Nu mai sunt ore disponibile. Alege altă zi.'}</p>}
          <label className="ui-form-field"><span className="ui-form-label">Status</span>
            <select className="input-field" value={status} onChange={event => setStatus(event.target.value as DemoStatus)} disabled={busy}>
              {Object.entries(DEMO_STATUS).map(([key, label]) => (
                (booking || key === 'PENDING' || key === 'CONFIRMED') && <option key={key} value={key}>{label}</option>
              ))}
            </select>
          </label>
          {smsOptions}
          {error && <p className="ui-feedback" data-tone="error" role="alert">{error}</p>}
          <button type="submit" className="btn-primary" disabled={!canSave}>
            {busy ? 'Se salvează…' : !booking ? 'Adaugă programarea' : status === 'CANCELLED' && booking.status !== 'CANCELLED' ? 'Anulează programarea' : 'Salvează modificările'}
          </button>
        </form>
      )}
    </dialog>
  )
}
