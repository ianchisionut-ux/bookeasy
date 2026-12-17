import { z } from 'zod'
import { bucharestDateKey } from './public-booking-dates'

export const DEMO_LIMIT = 10
export const demoToday = bucharestDateKey
export const DEMO_SERVICES = [
  { id: 'hair', name: 'Tuns și coafat', duration: 60, price: 130, color: '#117c7e' },
  { id: 'style', name: 'Coafat', duration: 30, price: 80, color: '#7762b4' },
  { id: 'colour', name: 'Vopsit și coafat', duration: 120, price: 280, color: '#b35871' },
  { id: 'treatment', name: 'Tratament pentru păr', duration: 60, price: 150, color: '#98631b' },
]
export const DEMO_CLIENTS = [
  'Ana Marin', 'Bianca Pop', 'Carmen Ionescu', 'Daria Luca', 'Elena Mureșan', 'Florin Matei',
  'Ioana Radu', 'Maria Stan', 'Oana Dinu', 'Paul Pavel', 'Radu Tudor', 'Sofia Neagu',
].map((name, index) => ({ id: 'client-' + index, name, phone: '07•• ••• ' + String(index + 1).padStart(3, '0') }))

export const DEMO_STATUS = {
  PENDING: 'În așteptare',
  CONFIRMED: 'Confirmată',
  COMPLETED: 'Finalizată',
  NO_SHOW: 'Neprezentare',
  CANCELLED: 'Anulată',
}
export type DemoStatus = keyof typeof DEMO_STATUS

function clock(minutes: number) {
  return String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')
}
export const DEMO_TIMES = Array.from({ length: 24 }, (_, i) => clock(480 + i * 30))
const day = z.string().regex(/^20\d\d-\d\d-\d\d$/).refine(value => {
  const date = new Date(value + 'T00:00:00Z')
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value
})
const moment = z.string().regex(/^20\d\d-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/)
  .refine(value => day.safeParse(value.slice(0, 10)).success)
const id = z.string().uuid()
const booking = z.object({
  clientId: z.string().refine(value => DEMO_CLIENTS.some(item => item.id === value)),
  serviceId: z.string().refine(value => DEMO_SERVICES.some(item => item.id === value)),
  date: day,
  time: z.string().refine(value => DEMO_TIMES.includes(value)),
  status: z.enum(['PENDING', 'CONFIRMED', 'COMPLETED', 'NO_SHOW', 'CANCELLED']),
}).strict()
const block = z.object({ start: moment, end: moment, reason: z.string().trim().max(120) }).strict()
const command = z.discriminatedUnion('type', [
  z.object({ type: z.literal('create'), booking }).strict(),
  z.object({ type: z.literal('edit'), booking: booking.extend({ id }) }).strict(),
  z.object({ type: z.literal('block'), ...block.shape }).strict(),
  z.object({ type: z.literal('unblock'), id }).strict(),
  z.object({ type: z.literal('sms'), id, kind: z.enum(['confirmation', 'reminder']) }).strict(),
])
export type DemoAction = z.infer<typeof command>
export type DemoBooking = z.infer<typeof booking> & { id: string }
export type DemoBlock = z.infer<typeof block> & { id: string }
export type DemoState = {
  revision: number
  bookings: DemoBooking[]
  blocks: DemoBlock[]
  sms: { bookingId: string; clientId: string; kind: 'confirmation' | 'reminder'; at: string }[]
}

export class DemoError extends Error {}

export function emptyDemo(): DemoState {
  return { revision: 0, bookings: [], blocks: [], sms: [] }
}

function endTime(time: string, duration: number) {
  const [hours, minutes] = time.split(':').map(Number)
  return clock(hours * 60 + minutes + duration)
}

function clashes(state: DemoState, start: string, end: string, exceptId?: string) {
  return state.blocks.some(b => b.start < end && start < b.end) || state.bookings.some(b => {
    if (b.id === exceptId || b.status === 'CANCELLED') return false
    const service = DEMO_SERVICES.find(s => s.id === b.serviceId)!
    return b.date + 'T' + b.time < end && start < b.date + 'T' + endTime(b.time, service.duration)
  })
}

export function slotFree(state: DemoState, date: string, time: string, duration: number, exceptId?: string) {
  const end = endTime(time, duration)
  return DEMO_TIMES.includes(time) && end <= '20:00' && !clashes(state, date + 'T' + time, date + 'T' + end, exceptId)
}

// These records never enter the booking table, reminder queue or messaging integrations.
export function applyDemoAction(state: DemoState, input: unknown): DemoState {
  const parsed = command.safeParse(input)
  if (!parsed.success) throw new DemoError('Verifică datele introduse în demo.')
  const action = parsed.data
  const next = { ...state, revision: state.revision + 1 }
  switch (action.type) {
    case 'create':
    case 'edit': {
      if (action.type === 'create' && state.bookings.length >= DEMO_LIMIT) {
        throw new DemoError('Ai creat deja 10 programări în demo. Poți modifica programările existente.')
      }
      const item = action.type === 'edit' ? action.booking : { ...action.booking, id: crypto.randomUUID() }
      if (action.type === 'edit' && !state.bookings.some(b => b.id === item.id)) throw new DemoError('Programare inexistentă.')
      const service = DEMO_SERVICES.find(s => s.id === item.serviceId)!
      if (item.status !== 'CANCELLED' && !slotFree(state, item.date, item.time, service.duration, item.id)) {
        throw new DemoError('Interval indisponibil. Alege o altă oră între 08:00 și 20:00.')
      }
      // Cancelled rows stay in the account and still count toward the ten creations.
      next.bookings = action.type === 'create' ? [...state.bookings, item] : state.bookings.map(b => b.id === item.id ? item : b)
      return next
    }
    case 'block': {
      const { start, end, reason } = action
      if (state.blocks.length >= 20) throw new DemoError('Deblochează un interval înainte de a adăuga altul.')
      if (start >= end || clashes(state, start, end)) throw new DemoError('Interval invalid sau deja ocupat.')
      next.blocks = [...state.blocks, { id: crypto.randomUUID(), start, end, reason }]
      return next
    }
    case 'unblock':
      next.blocks = state.blocks.filter(b => b.id !== action.id)
      if (next.blocks.length === state.blocks.length) throw new DemoError('Intervalul nu mai este blocat.')
      return next
    case 'sms': {
      const item = state.bookings.find(b => b.id === action.id)
      if (!item || item.status === 'CANCELLED') throw new DemoError('Alege o programare care nu este anulată.')
      const entry = { bookingId: item.id, clientId: item.clientId, kind: action.kind, at: new Date().toISOString() }
      next.sms = [entry, ...state.sms].slice(0, 30)
      return next
    }
  }
}
