import type { SignupFunnelStep } from './signup-funnel'

export type SignupReportFilters = { from?: string; to?: string; promo?: string; campaign?: string }
export type SignupTotals = Record<SignupFunnelStep, number>
type ReportRange = {
  from: string
  to: string
  days: number
  minDate: string
  maxDate: string
  promo: string
  campaign: string
}
export type SignupReport = ReportRange & {
  firstTrackedDate: string | null
  totals: SignupTotals
  daily: Array<SignupTotals & { day: string }>
  pairs: Array<SignupTotals & { promoCode: string; utmCampaign: string }>
  pairCount: number
  previous: { from: string; to: string; totals: SignupTotals } | null
  options: { promos: string[]; campaigns: string[] }
}

// The server returns aggregates only. Postgres SUM(int) and COUNT(*) are bigint.
export type SignupReportRow = {
  kind: 'first' | 'day' | 'pair' | 'pairCount' | 'promo' | 'campaign'
  label: string | null
  campaign: string | null
  step: SignupFunnelStep | null
  count: bigint | number | string
}

const bucharest = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit',
})
const dayMs = 86_400_000

// Day keys are civil dates, not timestamps. Use UTC arithmetic after selecting
// today's key in Bucharest so the two DST changes do not alter period lengths.
export function shiftReportDate(day: string, delta: number) {
  return new Date(Date.parse(day) + delta * dayMs).toISOString().slice(0, 10)
}

function dateKey(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && shiftReportDate(value, 0) === value
}

function dimension(value: unknown) {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,64}$/.test(value) ? value.toUpperCase() : ''
}

export function normalizeSignupFilters(filters: SignupReportFilters = {}, now = new Date()): ReportRange {
  const maxDate = bucharest.format(now)
  const minDate = shiftReportDate(maxDate, -365)
  const clamp = (day: string) => day < minDate ? minDate : day > maxDate ? maxDate : day
  let to = dateKey(filters.to) ? clamp(filters.to) : maxDate
  let from = clamp(dateKey(filters.from) ? filters.from : shiftReportDate(to, -29))
  if (from > to) [from, to] = [to, from]
  return {
    from, to, minDate, maxDate,
    days: (Date.parse(to) - Date.parse(from)) / dayMs + 1,
    promo: dimension(filters.promo), campaign: dimension(filters.campaign),
  }
}

function emptyTotals(): SignupTotals {
  return { view: 0, start: 0, blocked: 0, submit: 0, rejected: 0, connection_error: 0, created: 0 }
}

export function buildSignupReport(range: ReportRange, rows: SignupReportRow[]): SignupReport {
  const daily = Array.from({ length: range.days }, (_, i) => ({
    day: shiftReportDate(range.from, i), ...emptyTotals(),
  }))
  const byDay = new Map(daily.map(day => [day.day, day]))
  const byPair = new Map<string, SignupReport['pairs'][number]>()
  const totals = emptyTotals()
  const priorTotals = emptyTotals()
  const priorStart = shiftReportDate(range.from, -range.days)
  const promos = new Set(['DIRECT'])
  const campaigns = new Set(['NONE'])
  if (range.promo) promos.add(range.promo)
  if (range.campaign) campaigns.add(range.campaign)
  let pairCount = 0
  let firstTrackedDate: string | null = null

  for (const { kind, label, campaign, step, count } of rows) {
    const n = Number(count)
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError('Număr de evenimente invalid.')
    if (kind === 'first') firstTrackedDate = label
    if (kind === 'pairCount') pairCount = n
    if (kind === 'promo' && label) promos.add(label)
    if (kind === 'campaign' && label) campaigns.add(label)
    if (!label || !step || !Object.prototype.hasOwnProperty.call(totals, step)) continue
    if (kind === 'day') {
      const current = byDay.get(label)
      if (current) {
        current[step] += n
        totals[step] += n
      } else if (label >= priorStart && label < range.from) {
        priorTotals[step] += n
      }
    } else if (kind === 'pair' && campaign) {
      const key = label + ':' + campaign
      const pair = byPair.get(key) ?? { promoCode: label, utmCampaign: campaign, ...emptyTotals() }
      pair[step] += n
      byPair.set(key, pair)
    }
  }

  const pairs = [...byPair.values()].sort((a, b) => b.created - a.created || b.view - a.view
    || a.promoCode.localeCompare(b.promoCode) || a.utmCampaign.localeCompare(b.utmCampaign))
  const previous = firstTrackedDate && priorStart >= range.minDate && priorStart >= firstTrackedDate
    ? { from: priorStart, to: shiftReportDate(range.from, -1), totals: priorTotals }
    : null
  return {
    ...range, firstTrackedDate, daily, totals, pairs, pairCount, previous,
    options: { promos: [...promos].sort(), campaigns: [...campaigns].sort() },
  }
}
