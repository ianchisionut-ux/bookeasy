'use client'

import { useState } from 'react'
import { addDays, addMinutes, addMonths, format, parseISO } from 'date-fns'
import { ro } from 'date-fns/locale'
import { CalendarDays, ChevronLeft, ChevronRight, Lock } from 'lucide-react'
import MobileCalendar from '@/app/dashboard/calendar/mobile-calendar'
import CalendarBlockDialog from '@/app/dashboard/calendar/calendar-block-dialog'
import { blockLabel, calendarBlock } from '@/app/dashboard/calendar/calendar-blocks'
import type { BlockedEvent, Event } from '@/app/dashboard/calendar/calendar-client'
import {
  DEMO_CLIENTS, DEMO_SERVICES, DEMO_TIMES, demoToday, slotFree, type DemoAction, type DemoState,
} from '@/lib/demo-account'
import './demo-calendar.css'

type Props = {
  state: DemoState
  date: string
  onDate: (value: string) => void
  onAdd: (time?: string) => void
  onBooking: (id: string) => void
  busy: boolean
  error?: string
  mutate: (action: DemoAction) => Promise<boolean>
}

const colors = new Map(DEMO_SERVICES.map(service => [service.id, { ink: service.color, border: service.color }]))
const dateKey = (day: Date) => format(day, 'yyyy-MM-dd')
const localTime = (instant: Date) => format(instant, "yyyy-MM-dd'T'HH:mm")

export default function DemoCalendar({ state, date, onDate, onAdd, onBooking, busy, error, mutate }: Props) {
  const [timeline, setTimeline] = useState(false)
  const [blocking, setBlocking] = useState(false)
  const [filter, setFilter] = useState('')
  const day = parseISO(date)
  const events: Event[] = state.bookings.map(booking => {
    const client = DEMO_CLIENTS.find(item => item.id === booking.clientId)!
    const service = DEMO_SERVICES.find(item => item.id === booking.serviceId)!
    const start = parseISO(booking.date + 'T' + booking.time)
    return {
      id: booking.id, title: service.name, start, end: addMinutes(start, service.duration),
      status: booking.status, channel: 'MANUAL', serviceId: service.id, serviceName: service.name,
      customerId: client.id, customerName: client.name, customerPhone: client.phone,
    }
  })
  const blocks: BlockedEvent[] = state.blocks.map(block => ({
    id: block.id, title: block.reason || 'Interval blocat', isBlocked: true,
    start: parseISO(block.start), end: parseISO(block.end),
    allDay: block.start.endsWith('T00:00') && block.end.endsWith('T00:00'),
  }))

  async function saveBlock(start: Date, end: Date, reason: string) {
    // The shared dialog returns Bucharest midnights for whole days, local wall times for hours.
    const interval = calendarBlock(start, end)
    if (reason.length > 120) return 'Motivul poate avea cel mult 120 de caractere.'
    const saved = await mutate({ type: 'block', start: localTime(interval.start), end: localTime(interval.end), reason })
    if (!saved) return error || 'Nu am putut bloca intervalul. Verifică dacă perioada este liberă.'
    onDate(dateKey(interval.start))
    if (interval.allDay) setTimeline(false)
  }

  function unblock(block: BlockedEvent) {
    const label = block.allDay ? 'întreaga perioadă ' + blockLabel(block.start, block.end) : 'acest interval'
    if (!busy && window.confirm('Deblochezi ' + label + '?')) void mutate({ type: 'unblock', id: block.id })
  }

  return (
    <div className="demo-calendar flex min-w-0 flex-col">
      {!timeline ? (
        <MobileCalendar
          date={day} today={parseISO(demoToday())} loading={busy}
          events={events.filter(event => !filter || event.serviceId === filter)}
          serviceColors={colors} blockedEvents={blocks} breaks={[]}
          bookingSingular="programare" bookingPlural="programări"
          hasFilters={!!filter}
          filters={
            <select className="input-field" aria-label="Filtrează după serviciu" value={filter} onChange={event => setFilter(event.target.value)}>
              <option value="">Toate serviciile</option>
              {DEMO_SERVICES.map(service => <option key={service.id} value={service.id}>{service.name}</option>)}
            </select>
          }
          onSelectDate={value => onDate(dateKey(value))}
          onChangeMonth={direction => onDate(dateKey(addMonths(day, direction)))}
          onSelectBooking={event => onBooking(event.id)}
          onAddBooking={() => onAdd()} onOpenTimeline={() => setTimeline(true)}
          onBlock={() => setBlocking(true)} onUnblock={unblock}
        />
      ) : (
        <section className="card p-3 sm:p-5" aria-label="Calendar pe ore">
          <div className="calendar-mobile-management">
            <button type="button" className="btn-secondary" onClick={() => setTimeline(false)}><CalendarDays size={16} /> Lună și agendă</button>
            <button type="button" className="btn-secondary" onClick={() => setBlocking(true)}><Lock size={16} /> Blochează</button>
          </div>
          <div className="my-3 flex items-center justify-between gap-2">
            <button type="button" className="calendar-mobile-icon" aria-label="Ziua anterioară" onClick={() => onDate(dateKey(addDays(day, -1)))}><ChevronLeft /></button>
            <h2 className="text-center text-sm font-semibold" aria-live="polite">{format(day, 'EEEE, d MMMM yyyy', { locale: ro })}</h2>
            <button type="button" className="calendar-mobile-icon" aria-label="Ziua următoare" onClick={() => onDate(dateKey(addDays(day, 1)))}><ChevronRight /></button>
          </div>
          <p className="mb-3 text-center text-sm text-gray-600">Alege o oră liberă pentru o programare.</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {DEMO_TIMES.map(time => {
              const start = parseISO(date + 'T' + time)
              const end = addMinutes(start, 30)
              const free = slotFree(state, date, time, 30)
              // Filtering the agenda must never make an occupied slot appear available.
              const booking = events.find(item => item.status !== 'CANCELLED' && item.start < end && item.end > start)
              const block = blocks.find(item => item.start < end && item.end > start)
              const label = free ? 'Liber' : booking ? booking.customerName : block ? 'Blocat' : 'Ocupat'
              const tone = free ? 'border-teal-100 bg-teal-50 text-teal-900 hover:bg-teal-100'
                : booking ? 'border-blue-100 bg-blue-50 text-blue-900' : 'border-gray-200 bg-gray-50 text-gray-600'
              return (
                <button key={time} type="button" disabled={busy || (!free && !booking && !block)}
                  className={`min-w-0 rounded-xl border p-2 text-sm ${tone}`}
                  onClick={() => free ? onAdd(time) : booking ? onBooking(booking.id) : block && unblock(block)}
                >
                  <strong className="block tabular-nums">{time}</strong>
                  <span className="block truncate text-xs">{label}</span>
                </button>
              )
            })}
          </div>
        </section>
      )}
      {blocking && (
        <CalendarBlockDialog initialStart={parseISO(date + 'T08:00')} stepMinutes={30} busy={busy}
          onClose={() => setBlocking(false)} onSave={saveBlock} />
      )}
    </div>
  )
}
