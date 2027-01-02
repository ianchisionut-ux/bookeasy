'use client'

import { useInterfaceLanguage } from '@/lib/interface-language'
import { useId, useState, type KeyboardEvent } from 'react'
import type { SignupReport, SignupTotals } from '@/lib/signup-report'

const labels: Record<keyof SignupTotals, string> = {
  created: 'Conturi create',
  view: 'Vizualizări',
  start: 'Formulare începute',
  submit: 'Formulare trimise',
  blocked: 'Validări blocate',
  rejected: 'Înscrieri respinse',
  connection_error: 'Erori de conexiune',
}
const dateFor = (locale: string) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
const numbers = new Intl.NumberFormat('ro-RO')


export default function SignupTrend({ daily }: { daily: SignupReport['daily'] }) {
  const { t, english } = useInterfaceLanguage()
  const date = dateFor(english ? 'en-GB' : 'ro-RO')
  const formatDay = (day: string) => date.format(new Date(day))
  const titleId = useId()
  const [metric, setMetric] = useState<keyof SignupTotals>('created')
  const [selection, setSelection] = useState('')
  // Consecutive buckets start at the filter's first day. Keep the final partial bucket.
  const span = daily.length <= 31 ? 1 : daily.length <= 217 ? 7 : 14
  const points: Array<{ start: string; label: string; value: number }> = []
  for (let i = 0; i < daily.length; i += span) {
    const days = daily.slice(i, i + span)
    const start = days[0].day
    const end = days[days.length - 1].day
    const label = start === end ? formatDay(start) : `${formatDay(start)} – ${formatDay(end)}`
    points.push({ start, label, value: days.reduce((sum, day) => sum + day[metric], 0) })
  }
  const max = Math.max(1, ...points.map(point => point.value))
  const selected = points.find(point => point.start === selection) ?? points[0]

  function navigate(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? points.length - 1
      : event.key === 'ArrowLeft' ? index - 1 : event.key === 'ArrowRight' ? index + 1 : null
    if (next === null) return
    event.preventDefault()
    if (next < 0 || next >= points.length) return
    setSelection(points[next].start)
    event.currentTarget.parentElement?.querySelectorAll('button')[next]?.focus()
  }

  return (
    <section className="card min-w-0 p-4 sm:p-6" aria-labelledby={titleId}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id={titleId} className="text-lg font-semibold tracking-tight">Evoluția înscrierilor</h2>
        <select
          className="input-field w-full min-w-0 sm:w-auto"
          aria-label="Indicator afișat"
          value={metric}
          onChange={event => setMetric(event.target.value as keyof SignupTotals)}
        >
          {Object.entries(labels).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </div>
      {selected ? (
        <>
          <p role="status" aria-atomic="true" className="mt-4 flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm tabular-nums">
            <strong className="text-[var(--brand-ink)]">{t(labels[metric])} · {numbers.format(selected.value)}</strong>
            <span className="text-[var(--foreground-muted)]">{selected.label}</span>
          </p>
          <div className="mt-5 flex min-w-0 gap-2 text-xs tabular-nums">
            <div aria-hidden="true" className="flex h-40 shrink-0 flex-col justify-between text-right text-[var(--foreground-muted)]">
              <span>{numbers.format(max)}</span>
              <span>0</span>
            </div>
            <div className="min-w-0 flex-1 overflow-x-auto overscroll-x-contain pb-2">
              <div role="group" aria-label={t(labels[metric])} className="flex min-w-full">
                {points.map(({ start, label, value }, i) => {
                  const active = selected.start === start
                  const description = `${label} · ${t(labels[metric])} · ${numbers.format(value)}`
                  return (
                    <button
                      key={start}
                      type="button"
                      aria-label={description}
                      aria-pressed={active}
                      tabIndex={active ? 0 : -1}
                      title={description}
                      onClick={() => setSelection(start)}
                      onKeyDown={event => navigate(event, i)}
                      className="group min-w-8 flex-1 cursor-pointer rounded-sm text-center focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#007a80]"
                    >
                      <span className="relative flex h-40 items-end justify-center border-y border-[var(--border-soft)] group-hover:bg-[var(--surface-muted)]">
                        <span aria-hidden="true" className="absolute inset-x-0 top-1/2 border-t border-dashed border-[var(--border-soft)]" />
                        <span
                          aria-hidden="true"
                          className={`relative w-3/5 max-w-10 rounded-t-sm ${active ? 'bg-[#0f2942]' : 'bg-[#007a80]'}`}
                          style={{ height: value ? `max(3px, ${100 * value / max}%)` : 0 }}
                        />
                      </span>
                      <span className={`mt-1 inline-block rounded px-1 py-1 ${active ? 'bg-[#0f2942] font-semibold text-white' : 'text-[var(--foreground-muted)]'}`}>
                        {start.slice(8)}
                        <span className="block text-[10px]">{['ian', 'feb', 'mar', 'apr', 'mai', 'iun', 'iul', 'aug', 'sep', 'oct', 'nov', 'dec'][Number(start.slice(5, 7)) - 1]}</span>
                      </span>
                    </button>
                  )
                })}
              </div>
            </div>
          </div>
          <p className="mt-1 text-xs leading-5 text-[var(--foreground-muted)]">
            {span === 1 ? 'Cifrele de sub coloane indică ziua lunii.' : `Totaluri pe intervale de ${span} zile, până la data de final. Cifrele indică ziua de început.`}{' '}
            Selectează o coloană sau folosește săgețile pentru detalii.
          </p>
        </>
      ) : <p className="mt-4 text-sm text-[var(--foreground-muted)]">Nu există date pentru perioada aleasă.</p>}
    </section>
  )
}
