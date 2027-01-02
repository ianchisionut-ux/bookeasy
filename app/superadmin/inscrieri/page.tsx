import { WorkspaceHeader } from '@/components/ui/workspace-header'
import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowUpRight, ChevronRight } from 'lucide-react'
import { auth } from '@/lib/auth'
import { getSignupReport } from '@/lib/signup-report-server'
import { shiftReportDate, type SignupReportFilters, type SignupTotals } from '@/lib/signup-report'
import BusinessOutcomes from './business-outcomes'
import SignupTrend from './signup-trend'
import ReportTables from './report-tables'
import styles from './report.module.css'

export const metadata: Metadata = { title: 'Înscrieri și statistici | BookEasy', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'
const path = '/superadmin/inscrieri'
const fmt = (n: number) => n.toLocaleString('ro-RO')
const date = (key: string) => key.split('-').reverse().join('.')
const stages = [['view', 'Afișări formular'], ['start', 'Formulare începute'], ['submit', 'Trimiteri'], ['created', 'Conturi create']] as const
const issues = [
  ['blocked', 'Blocări în formular', 'Câmpuri incomplete sau verificare nereușită a codului.'],
  ['rejected', 'Trimiteri respinse', 'Serverul a răspuns fără să confirme înscrierea.'],
  ['connection_error', 'Erori de conexiune', 'Browserul nu a primit răspunsul. Contul poate exista.'],
] as const

function ratio(values: SignupTotals) {
  if (!values.view) return '—'
  return (values.created / values.view).toLocaleString('ro-RO', { style: 'percent', maximumFractionDigits: 1 })
}

export default async function SignupsPage({ searchParams }: { searchParams: Promise<SignupReportFilters> }) {
  // The page can run in parallel with its layout. Authorize before querying.
  const session = await auth()
  if (!(session as { isSuperAdmin?: boolean } | null)?.isSuperAdmin) redirect('/dashboard')
  const report = await getSignupReport(await searchParams)
  const { totals, previous, minDate, maxDate, from, to, promo, campaign, firstTrackedDate } = report
  const filtered = Boolean(promo || campaign)
  const hasData = report.pairCount > 0
  const max = Math.max(1, ...stages.map(([id]) => totals[id]))
  const query = new URLSearchParams()
  if (promo) query.set('promo', promo)
  if (campaign) query.set('campaign', campaign)
  const dateQuery = new URLSearchParams({from, to})
  return (
    <div className="dashboard-page">
      <WorkspaceHeader title="Înscrieri și statistici"
        description="Formularul de înscriere pentru afaceri · ora României"
        actions={<>
          <Link href="/incepe" target="_blank" rel="noopener noreferrer" prefetch={false} className="btn-primary inline-flex items-center gap-2 text-sm">Formular de înscriere <ArrowUpRight aria-hidden size={16} /></Link>
          <Link href="/superadmin/coduri-promotionale" className="btn-secondary inline-flex items-center gap-2 text-sm">Coduri promoționale <ArrowUpRight aria-hidden size={16} /></Link>
        </>}
      />
      <div className={styles.page}>
        <section className="card p-4 sm:p-5" aria-label="Filtre raport">
          <nav className={styles.periods} aria-label="Perioade rapide">
            {[1, 7, 30, 90].map(days => {
              const start = shiftReportDate(maxDate, 1 - days)
              const params = new URLSearchParams(query)
              params.set('from', start)
              params.set('to', maxDate)
              return <Link key={days} href={path + '?' + params} prefetch={false} aria-current={start === from && maxDate === to ? 'page' : undefined}>
                {days === 1 ? 'Azi' : days + ' zile'}
              </Link>
            })}
            <Link href={path} prefetch={false} className="ml-auto">Resetează</Link>
          </nav>
          <form key={JSON.stringify([from,to,promo,campaign])} action={path} method="get" className={styles.filters}>
            <label>De la<input type="date" name="from" min={minDate} max={maxDate} defaultValue={from} required /></label>
            <label>Până la<input type="date" name="to" min={minDate} max={maxDate} defaultValue={to} required /></label>
            <label>Cod promoțional<select name="promo" defaultValue={promo}>
              <option value="">Toate codurile</option>
              {report.options.promos.map(p => <option value={p} key={p}>{p === 'DIRECT' ? 'Fără cod' : p}</option>)}
            </select></label>
            <label>Campanie UTM<select name="campaign" defaultValue={campaign}>
              <option value="">Toate campaniile</option>
              {report.options.campaigns.map(c => <option value={c} key={c}>{c === 'NONE' ? 'Fără campanie' : c}</option>)}
            </select></label>
            <button type="submit" className="btn-primary">Aplică</button>
          </form>
        </section>
        <section className="card p-4 sm:p-6" aria-labelledby="signup-flow-title">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold tracking-tight" id="signup-flow-title">Traseul înscrierilor</h2>
              <p className="ui-muted mt-1 text-sm">{date(from)} – {date(to)}</p>
            </div>
            {previous && <p className="ui-muted text-xs">Variație față de {date(previous.from)} – {date(previous.to)}</p>}
          </div>
          <div className={styles.metrics}>
            {stages.map(([id,label]) => {
              const value = totals[id]
              const delta = previous ? value - previous.totals[id] : 0
              return <div key={id} className={styles.metric}>
                <h3>{label}</h3>
                <div><strong>{fmt(value)}</strong>{previous && <span title={'Anterior ' + fmt(previous.totals[id])}>{delta > 0 ? '+' : ''}{fmt(delta)}</span>}</div>
                <div className={styles.track} aria-hidden><div style={{width: value / max * 100 + '%'}} /></div>
              </div>
            })}
            <div className={styles.ratio}><h3>Conturi / afișări</h3><strong>{ratio(totals)}</strong>{previous && <div>Anterior {ratio(previous.totals)}</div>}</div>
          </div>
          {!hasData && <p role="status" className="mt-4 rounded-lg bg-[var(--surface-muted)] p-3 text-sm">Niciun eveniment în selecția curentă. Încearcă alt interval sau elimină filtrele.</p>}
          <p className="ui-muted mt-4 text-xs leading-5">Contoarele înregistrează evenimente. Aceeași persoană poate încerca de mai multe ori și poate adăuga un cod după deschiderea formularului. Raportul conturi / afișări este orientativ. {firstTrackedDate && from < firstTrackedDate ? 'Prima zi cu date păstrate este ' + date(firstTrackedDate) + '.' : ''}</p>
        </section>
        <div className={styles.middle}>
          <SignupTrend key={[from,to,promo,campaign].join('/')} daily={report.daily} />
          <section className="card min-w-0 p-4 sm:p-6" aria-labelledby="failure-title">
            <h2 className="text-lg font-bold tracking-tight" id="failure-title">Probleme la înscriere</h2>
            <dl className={styles.issues}>
              {issues.map(([id, label, detail]) => <div key={id}>
                <dt>{label}</dt><dd className={totals[id] ? 'text-amber-800' : ''}>{fmt(totals[id])}</dd>
                <dd>{detail}</dd>
              </div>)}
            </dl>
          </section>
        </div>
        <ReportTables key={[from,to,promo,campaign].join('/')} daily={report.daily} pairs={report.pairs} pairCount={report.pairCount} from={from} to={to} />
        {filtered ? <Link className="card flex flex-wrap items-center justify-between gap-3 p-5 text-sm" href={path + '?' + dateQuery} prefetch={false}>
          <span>Starea afacerilor se verifică separat, pentru toate canalele de înscriere.</span>
          <span className="inline-flex items-center font-semibold text-[var(--accent)]">Vezi afacerile din această perioadă <ChevronRight size={16} aria-hidden /></span>
        </Link> : <BusinessOutcomes from={from} to={to} />}
      </div>
    </div>
  )
}
