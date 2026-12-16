import { useEffect, useRef, useState, type FormEvent } from 'react'
import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns'
import { Lock, X } from 'lucide-react'
import { wholeDayBlock } from './calendar-blocks'

const modes = [
  ['hours', 'Ore'],
  ['day', 'Zi întreagă'],
  ['days', 'Mai multe zile'],
] as const

type BlockDialogProps = {
  initialStart: Date
  stepMinutes: number
  busy: boolean
  onClose: () => void
  onSave: (start: Date, end: Date, reason: string) => Promise<string | null | void>
}

function suggestedEnd(start: string, stepMinutes: number) {
  if (!start) return ''
  const [hours, minutes] = start.split(':').map(Number)
  const total = Math.min(1439, hours * 60 + minutes + stepMinutes)
  return String(Math.floor(total / 60)).padStart(2, '0') + ':' + String(total % 60).padStart(2, '0')
}

export default function CalendarBlockDialog({ initialStart, stepMinutes, busy, onClose, onSave }: BlockDialogProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [mode, setMode] = useState<(typeof modes)[number][0]>('hours')
  const [firstDay, setFirstDay] = useState(() => format(initialStart, 'yyyy-MM-dd'))
  const [lastDay, setLastDay] = useState('')
  const minLastDay = firstDay ? format(addDays(parseISO(firstDay), 1), 'yyyy-MM-dd') : ''
  const dayCount = firstDay && lastDay ? differenceInCalendarDays(parseISO(lastDay), parseISO(firstDay)) + 1 : 0
  const [from, setFrom] = useState(() => format(initialStart, 'HH:mm'))
  const [to, setTo] = useState(() => suggestedEnd(from, stepMinutes))
  const [error, setError] = useState('')

  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    if (mode === 'days' && dayCount < 2) {
      setError('Alege o ultimă zi după prima zi.')
      return
    }
    let start: Date
    let end: Date
    if (mode === 'hours') {
      start = new Date(`${firstDay}T${from}`)
      end = new Date(`${firstDay}T${to}`)
      if (!Number.isFinite(+start) || !Number.isFinite(+end) || format(start, 'HH:mm') !== from || format(end, 'HH:mm') !== to) {
        setError('Verifică data și orele alese.')
        return
      }
      if (end <= start) {
        setError('Ora de sfârșit trebuie să fie după ora de început.')
        return
      }
    } else {
      try {
        const interval = wholeDayBlock(firstDay, mode === 'days' ? lastDay : firstDay)
        start = interval.start
        end = interval.end
      } catch {
        setError('Verifică zilele alese.')
        return
      }
    }
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim()
    setError('')
    const message = await onSave(start, end, reason)
    if (message) setError(message)
    else onClose()
  }

  return (
    <dialog
      ref={dialog}
      className="calendar-block-dialog screen-only"
      aria-labelledby="block-interval-title"
      onCancel={event => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <form className="grid gap-4" onSubmit={submit} onChange={() => setError('')}>
        <div className="flex items-center justify-between gap-2">
          <h2 id="block-interval-title" className="text-lg font-semibold">Blochează intervalul</h2>
          <button type="button" className="calendar-icon-button" disabled={busy} onClick={onClose} aria-label="Închide"><X size={18} /></button>
        </div>
        <div className="calendar-block-modes" role="group" aria-label="Durata blocării">
          {modes.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={mode === key} disabled={busy} onClick={() => { setMode(key); setError('') }}>
              {label}
            </button>
          ))}
        </div>
        <label>
          {mode === 'days' ? 'Prima zi' : 'Data'}
          <input
            type="date"
            className="input-field"
            value={firstDay}
            onChange={event => {
              const value = event.target.value
              setFirstDay(value)
              if (value >= lastDay) setLastDay('')
            }}
            required
            disabled={busy}
          />
        </label>
        {mode === 'days' && (
          <label>
            Ultima zi (inclusiv)
            <input type="date" className="input-field" min={minLastDay} required disabled={busy} value={lastDay} onChange={event => setLastDay(event.target.value)} />
          </label>
        )}
        {mode === 'hours' && (
          <div className="grid gap-3 min-[375px]:grid-cols-2">
            <label>
              De la
              <input
                type="time"
                className="input-field"
                value={from}
                required
                disabled={busy}
                onChange={event => {
                  const value = event.target.value
                  if (!to || to <= value || to === suggestedEnd(from, stepMinutes)) setTo(suggestedEnd(value, stepMinutes))
                  setFrom(value)
                }}
              />
            </label>
            <label>
              Până la
              <input type="time" className="input-field" value={to} onChange={event => setTo(event.target.value)} required disabled={busy} />
            </label>
          </div>
        )}
        <label>
          Motiv (opțional)
          <input type="text" name="reason" className="input-field" autoComplete="off" disabled={busy} />
        </label>
        <p className="text-sm text-slate-600" aria-live="polite">
          {mode === 'days' && dayCount > 1 && <strong>Se blochează {dayCount} zile întregi. </strong>}
          Blocarea se aplică întregii afaceri. Programările existente se păstrează.
        </p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <div className="flex gap-2">
          <button type="button" className="btn-secondary" disabled={busy} onClick={onClose}>Anulează</button>
          <button type="submit" className="btn-primary flex-1 gap-2" disabled={busy}>
            <Lock size={16} aria-hidden="true" />
            {busy ? 'Se salvează…' : 'Blochează'}
          </button>
        </div>
      </form>
    </dialog>
  )
}
