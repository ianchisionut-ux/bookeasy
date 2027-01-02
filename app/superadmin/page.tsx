import Link from 'next/link'
import { redirect } from 'next/navigation'
import { ArrowRight, ArrowUpRight, BarChart3, CheckCircle2, ChevronRight, MailPlus } from 'lucide-react'
import { WorkspaceHeader } from '@/components/ui/workspace-header'
import { auth } from '@/lib/auth'
import { getAdminOverview } from '@/lib/superadmin-overview'
import styles from './overview.module.css'

export const dynamic = 'force-dynamic'
export const metadata = { title: 'Prezentare generală | BookEasy' }

const day = new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest' })
const reasons = {
  overdue: 'Factură restantă',
  trial: 'Sfârșitul perioadei de probă',
  setup: 'Configurare incompletă',
}

export default async function SuperAdminPage() {
  const session = await auth()
  if (!(session as { isSuperAdmin?: boolean } | null)?.isSuperAdmin) redirect('/dashboard')
  const now = new Date()
  const data = await getAdminOverview(now)
  const directory = '/superadmin/afaceri'
  const metrics = [
    { label: 'Total afaceri', value: data.businesses, href: directory },
    { label: 'Afaceri publice', value: data.publicBusinesses, href: directory + '?phase=public' },
    { label: 'Programări în următoarele 7 zile', value: data.upcomingBookings },
    { label: 'Cereri noi', value: data.unhandledRequests, href: '/superadmin/cereri?status=NEW' },
  ]
  const tasks = [
    { label: 'Facturi restante', value: data.overdue, phase: 'overdue' },
    { label: 'Final de probă în 7 zile', value: data.expiringTrials, phase: 'expiring' },
    { label: 'În configurare', value: data.incomplete, phase: 'onboarding' },
  ]
  return (
    <div className="dashboard-page">
      <WorkspaceHeader title="Prezentare generală"
        description={<><span>Activitatea platformei</span> · <time dateTime={now.toISOString()}>{day.format(now)}</time></>}
        actions={<>
          <Link className="btn-secondary" href="/superadmin/inscrieri" prefetch={false}><BarChart3 size={16} aria-hidden />Înscrieri și statistici</Link>
          <Link className="btn-primary" href="/superadmin/invitatii" prefetch={false}><MailPlus size={16} aria-hidden />Invită prin email</Link>
        </>}
      />
      <section className={styles.metrics} aria-label="Activitatea platformei">
        {metrics.map(({ label, value, href }) => {
          const content = <><span>{label}</span><strong>{value.toLocaleString('ro-RO')}</strong></>
          return href
            ? <Link key={label} href={href} prefetch={false}>{content}<ArrowUpRight size={16} aria-hidden /></Link>
            : <div key={label}>{content}</div>
        })}
      </section>
      <div className={styles.columns}>
        <section className={styles.panel} aria-labelledby="needs-attention">
          <h2 id="needs-attention">De urmărit</h2>
          <div className={styles.tasks}>
            {tasks.map(({ label, value, phase }) =>
              <Link key={phase} href={directory + '?phase=' + phase} prefetch={false} data-alert={value > 0 && phase === 'overdue'}>
                <span>{label}</span><strong>{value}</strong><ChevronRight size={16} aria-hidden />
              </Link>
            )}
          </div>
          {data.attention.length === 0
            ? <p className={styles.empty}><CheckCircle2 size={18} aria-hidden />Nu sunt afaceri care necesită intervenție.</p>
            : data.attention.map(item =>
              <Link key={item.id} className={styles.row} href={directory + '/' + item.id} prefetch={false}>
                <span><strong translate="no">{item.name}</strong><small>{reasons[item.kind]}</small></span>
                <time dateTime={item.date.toISOString()}>{day.format(item.date)}</time>
                <ChevronRight size={16} aria-hidden />
              </Link>
            )}
        </section>
        <section className={styles.panel} aria-labelledby="recent-accounts">
          <header>
            <h2 id="recent-accounts">Ultimele înscrieri</h2>
            <Link href={directory} prefetch={false}>Toate afacerile <ArrowRight size={14} aria-hidden /></Link>
          </header>
          {data.recent.length === 0 && <p className={styles.empty}>Nicio afacere înscrisă încă.</p>}
          {data.recent.map(item =>
            <Link key={item.id} className={styles.row} href={directory + '/' + item.id} prefetch={false}>
              <span>
                <strong translate="no">{item.name}</strong>
                <small>{item.city && <span translate="no">{item.city} · </span>}<time dateTime={item.createdAt.toISOString()}>{day.format(item.createdAt)}</time></small>
              </span>
              <span className={styles.state} data-complete={item.onboardingDone}>{item.onboardingDone ? 'Configurată' : 'În configurare'}</span>
              <ChevronRight size={16} aria-hidden />
            </Link>
          )}
        </section>
      </div>
    </div>
  )
}
