const bucharestDateFormatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Bucharest',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

// Booking days are calendar dates in Romania, not instants in the visitor's timezone.
export function bucharestDateKey(instant: Date = new Date()): string {
  const parts = bucharestDateFormatter.formatToParts(instant)
  const part = (type: 'year' | 'month' | 'day') => parts.find((item) => item.type === type)?.value ?? ''
  return `${part('year')}-${part('month')}-${part('day')}`
}

export function bookingDateKey(day: Date): string {
  return day.toISOString().slice(0, 10)
}

export function nextBucharestBookingDays(count: number, now: Date = new Date()): Date[] {
  const firstDay = new Date(`${bucharestDateKey(now)}T00:00:00.000Z`)
  return Array.from({ length: count }, (_, index) => {
    const day = new Date(firstDay)
    day.setUTCDate(day.getUTCDate() + index)
    return day
  })
}

export function isPastBucharestDate(dateKey: string, now: Date = new Date()): boolean {
  return dateKey < bucharestDateKey(now)
}
