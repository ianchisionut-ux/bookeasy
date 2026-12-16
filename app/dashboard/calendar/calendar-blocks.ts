import { addDays, format, isSameDay, isSameMonth, isSameYear, parseISO, subDays } from 'date-fns'
import { ro } from 'date-fns/locale'

const bucharest = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Bucharest',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

function bucharestParts(instant: Date) {
  const parts = bucharest.formatToParts(instant)
  const part = (type: string) => parts.find(item => item.type === type)?.value ?? ''
  return {
    date: `${part('year')}-${part('month')}-${part('day')}`,
    time: `${part('hour')}:${part('minute')}`,
  }
}

function bucharestInstant(date: string, time: string) {
  const utc = Date.parse(`${date}T${time}:00Z`)
  for (const offset of [180, 120]) {
    const instant = new Date(utc - offset * 60_000)
    const parts = bucharestParts(instant)
    if (parts.date === date && parts.time === time) return instant
  }
  throw new Error(`Ora ${time} nu există în data de ${date} din cauza schimbării orei.`)
}

// The form includes the last day. The stored interval ends at the next midnight.
export function wholeDayBlock(firstDay: string, lastDay: string) {
  const afterLast = format(addDays(parseISO(lastDay), 1), 'yyyy-MM-dd')
  return { start: bucharestInstant(firstDay, '00:00'), end: bucharestInstant(afterLast, '00:00') }
}

export function calendarBlock(start: Date, end: Date) {
  // A full day can last 23 hours when the clocks change.
  if (+end - +start < 23 * 60 * 60_000 || +start % 60_000 || +end % 60_000) {
    return { start, end, allDay: false }
  }
  const first = bucharestParts(start)
  const afterLast = bucharestParts(end)
  if (first.time !== '00:00' || afterLast.time !== '00:00') return { start, end, allDay: false }
  return { start: parseISO(first.date), end: parseISO(afterLast.date), allDay: true }
}

export function blockLabel(start: Date, end: Date) {
  const last = subDays(end, 1)
  const label = (day: Date, pattern: string) => format(day, pattern, { locale: ro })
  if (isSameDay(start, last)) return label(start, 'd MMMM yyyy')
  const firstFormat = isSameMonth(start, last) ? 'd' : isSameYear(start, last) ? 'd MMM' : 'd MMM yyyy'
  return label(start, firstFormat) + '–' + label(last, isSameMonth(start, last) ? 'd MMMM yyyy' : 'd MMM yyyy')
}
