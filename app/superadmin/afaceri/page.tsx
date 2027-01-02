import { WorkspaceHeader } from '@/components/ui/workspace-header'
import { prisma } from '@/lib/prisma'
import { adminBusinessWhere } from '@/lib/superadmin-overview'
import type { Prisma } from '@prisma/client'
import { BarChart3, CheckCircle2, ChevronLeft, ChevronRight, Mail, Search } from 'lucide-react'
import styles from './business-list.module.css'
import { getDpaStates } from '@/lib/dpa-status'
import Link from 'next/link'
import BusinessRowActions from './business-row-actions'
import CreateBusinessButton from './create-business-button'
import { CATEGORY_LABEL } from '@/lib/business-categories'
import BusinessOverview from './business-overview'
import { LAUNCH_STAGE_LABEL, launchView, launchAdminSummary, isCurrentLaunchOffer } from '@/lib/launch-policy'
import { BusinessListRefresh } from '@/components/admin/business-list-refresh'
import { CloudflareNoticeRead, ExceptionLabel } from './agreement-notices'

const STATUS_LABEL: Record<string, string> = { GRATUIT: 'Gratuit', NEPLATIT: 'Neplătit', PLATIT: 'Plătit', RESTANT: 'Restant' }
const STATUS_TONE = { GRATUIT: 'neutral', NEPLATIT: 'warning', PLATIT: 'success', RESTANT: 'danger' } as const
const registrationDate = new Intl.DateTimeFormat('ro-RO', { timeZone: 'Europe/Bucharest' })
const PAGE_SIZE = 25

export default async function SuperAdminBusinesses({ searchParams }: { searchParams: Promise<{ neplatite?: string; q?: string; phase?: string; page?: string }> }) {
  const query = await searchParams
  const onlyUnpaid = query.neplatite === '1', search = query.q?.trim().slice(0, 150) || '', phase = query.phase || ''
  const now = new Date()
  const where: Prisma.BusinessWhereInput = {
    ...adminBusinessWhere(phase, now, onlyUnpaid),
    ...(search ? { OR: [{ name: { contains: search, mode: 'insensitive' } }, { slug: { contains: search, mode: 'insensitive' } }, { users: { some: { role: 'OWNER', email: { contains: search, mode: 'insensitive' } } } }] } : {}),
  }
  const count = await prisma.business.count({ where })
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE))
  const page = Math.min(totalPages, Math.max(1, Number.parseInt(query.page || '1', 10) || 1))
  const businesses = await prisma.business.findMany({ where, select: {
    users: { where: { role: 'OWNER' }, select: { email: true }, orderBy: { id: 'asc' } }, contactPhone: true,
    id: true, name: true, city: true, slug: true, category: true, teamSize: true, billingStatus: true, planName: true, publicListed: true,
    onboardingDone: true, onboardingStep: true, createdAt: true, accountActive: true, launchEnrollment: true,
    subscriptionTrialEndsAt: true, professionalLimit: true,
    _count: { select: { bookings: true } },
  }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE })
  const agreements = await getDpaStates(businesses.map(b => b.id))
  function pageLink(nextPage: number) {
    const params = new URLSearchParams()
    if (search) params.set('q', search)
    if (phase) params.set('phase', phase)
    if (onlyUnpaid) params.set('neplatite', '1')
    params.set('page', String(nextPage))
    return `/superadmin/afaceri?${params}`
  }
  const firstItem = count ? (page - 1) * PAGE_SIZE + 1 : 0
  const lastItem = Math.min(page * PAGE_SIZE, count)
  return (
    <div className="dashboard-page">
      <WorkspaceHeader title="Afaceri"
        description={<>{count} {count === 1 ? 'afacere' : 'afaceri'} în selecție · Pagina {page} din {totalPages}</>}
        actions={<>
          <Link href="/superadmin/inscrieri" prefetch={false} className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-[var(--accent)] hover:underline">
            <BarChart3 size={16} aria-hidden />Înscrieri și statistici
          </Link>
          <div className={styles.headerActions}>
          <Link href="/superadmin/invitatii" className="btn-secondary"><Mail size={16} aria-hidden="true" />Invită prin email</Link>
          <CreateBusinessButton />
        </div>
        </>}
      />
      <div className={styles.directory}>
        <BusinessOverview />
        <div className={styles.listArea}>
          <form method="get" role="search" aria-label="Filtrează afacerile" className={styles.filters}>
            <label className={styles.search}>
              <span className="sr-only">Caută afacere, adresă publică sau email</span>
              <Search size={17} aria-hidden="true" />
              <input type="search" name="q" defaultValue={search} maxLength={150} className="input-field" placeholder="Nume, adresă publică sau email" />
            </label>
            <label className={styles.phase}>
              <span className="sr-only">Etapă</span>
              <select name="phase" defaultValue={phase} className="input-field">
                <option value="">Toate etapele</option>
                <option value="public">Afaceri publice</option>
                <option value="onboarding">În configurare</option>
                <option value="expiring">Final de probă în 7 zile</option>
                <option value="overdue">Facturi restante</option>
                <option value="free">Perioadă gratuită</option>
                <option value="promo">Ofertă anterioară</option>
                <option value="standard">Standard</option>
              </select>
            </label>
            <label className={styles.unpaid}>
              <input type="checkbox" name="neplatite" value="1" defaultChecked={onlyUnpaid} />Doar neplătite
            </label>
            <div className={styles.filterActions}>
              <button type="submit" className="btn-primary">Aplică</button>
              <Link href="/superadmin/afaceri" className={styles.reset}>Resetează</Link>
            </div>
            <div className={styles.refresh}><BusinessListRefresh /></div>
          </form>

          <table className={`printable ${styles.table}`} aria-label="Lista afacerilor" role="table">
            <thead role="rowgroup">
              <tr role="row">
                <th scope="col" role="columnheader" className={styles.identity}>Afacere</th>
                <th scope="col" role="columnheader" className={styles.contact}>Contact</th>
                <th scope="col" role="columnheader" className={styles.profile}>Profil</th>
                <th scope="col" role="columnheader" className={styles.setup}>Configurare</th>
                <th scope="col" role="columnheader">Campanie</th>
                <th scope="col" role="columnheader" className={styles.payment}>Plată</th>
                <th scope="col" role="columnheader" className={styles.bookings}>Programări</th>
                <th scope="col" role="columnheader" className={styles.actions}>Vizibilitate</th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {businesses.map((b) => {
                const agreement = agreements.get(b.id)
                const offer = b.launchEnrollment ? launchView(b.launchEnrollment, now) : null
                const trialEnd = b.subscriptionTrialEndsAt && b.subscriptionTrialEndsAt > now ? b.subscriptionTrialEndsAt : null
                const trialPending = b.professionalLimit != null && !b.onboardingDone
                const isPrevious = b.launchEnrollment && !b.launchEnrollment.freeUntilNotice && !isCurrentLaunchOffer(b.launchEnrollment)
                return (
                  <tr role="row" key={b.id}>
                    <th scope="row" role="rowheader" className={styles.identity}>
                      <Link href={`/superadmin/afaceri/${b.id}`} className={styles.name}>{b.name}</Link>
                      <Link href={`/superadmin/afaceri/${b.id}#${agreement?.allowed && !agreement.pending ? 'acord-date' : 'documente-b2b'}`} className={`block text-xs font-medium hover:underline ${agreement?.allowed && !agreement.outdated ? 'text-emerald-800' : 'text-amber-900'}`}>
                        {agreement?.outdated && agreement.noticeReadAt ? <CloudflareNoticeRead at={agreement.noticeReadAt} />
                          : agreement?.outdated ? 'DPA · verifică migrarea'
                          : !agreement?.allowed && agreement?.overrideEnabled ? <ExceptionLabel />
                          : agreement?.external ? 'DPA · verificat extern' : agreement?.internal ? 'DPA · contrasemnat' : agreement?.pending ? 'DPA · contrasemnează' : agreement?.needsReview ? 'DPA · verifică datele' : 'DPA · programări noi oprite'}
                        {agreement?.pending && (agreement.allowed || agreement.overrideEnabled) && <span className="block text-amber-900">DPA · contrasemnează</span>}
                      </Link>
                      {!b.accountActive && <span className={styles.suspended}>Suspendată</span>}
                      <span className={styles.hint}>{b.city || 'Oraș necompletat'} · /{b.slug}</span>
                    </th>
                    <td role="cell" className={styles.contact}>
                      {b.users.length ? b.users.map(({ email }) => (
                        <a key={email} href={`mailto:${email}`}>{email}</a>
                      )) : <span className={styles.hint}>Email necompletat</span>}
                      {b.contactPhone?.trim() ? (
                        <a href={`tel:${b.contactPhone.replace(/[^+0-9]/g, '')}`}>{b.contactPhone}</a>
                      ) : <span className={styles.hint}>Telefon necompletat</span>}
                    </td>
                    <td role="cell" className={styles.profile}>
                      <span className={styles.mobileLabel} aria-hidden="true">Profil</span>
                      {CATEGORY_LABEL[b.category]}
                      <span className={styles.hint}>{b.category === 'FITNESS' ? '1 instructor' : b.teamSize > 1 ? 'Echipă' : 'Individual'}</span>
                    </td>
                    <td role="cell" className={styles.setup}>
                      <span className={styles.mobileLabel} aria-hidden="true">Configurare</span>
                      {b.onboardingDone
                        ? <span className={styles.complete}><CheckCircle2 size={14} aria-hidden="true" />Finalizată</span>
                        : <span className={styles.inProgress}>Pasul {Math.min(b.onboardingStep, 4)}/4</span>}
                      <span className={styles.hint}>Înscrisă {registrationDate.format(b.createdAt)}</span>
                    </td>
                    <td role="cell" className={styles.campaign}>
                      <span className={styles.mobileLabel} aria-hidden="true">Campanie</span>
                      {offer && b.launchEnrollment ? (
                        <>
                          {isPrevious && offer.stage !== 'PROMO' ? 'Ofertă anterioară · ' : ''}{LAUNCH_STAGE_LABEL[offer.stage]}
                          {offer.stage !== 'MANUAL' && <span className={styles.hint}>{launchAdminSummary(b.launchEnrollment, now)}</span>}
                        </>
                      ) : <span className={styles.hint}>Fără campanie</span>}
                    </td>
                    <td role="cell" className={styles.payment}>
                      <span className={styles.mobileLabel} aria-hidden="true">Plată</span>
                      {trialEnd || trialPending ? <>
                        <span className={styles.status} data-tone="success">Perioadă de probă</span>
                        <span className={styles.hint}>{trialEnd
                          ? <>Până la <time dateTime={trialEnd.toISOString()}>{registrationDate.format(trialEnd)}</time></>
                          : 'După configurare'}</span>
                      </> : <span className={styles.status} data-tone={STATUS_TONE[b.billingStatus]}>{STATUS_LABEL[b.billingStatus]}</span>}
                      <span className={styles.hint}>{b.planName || '—'}</span>
                    </td>
                    <td role="cell" className={styles.bookings}>
                      <span className={styles.mobileLabel} aria-hidden="true">Programări</span>
                      {b._count.bookings}
                    </td>
                    <td role="cell" className={styles.actions}>
                      <BusinessRowActions businessId={b.id} businessName={b.name} publicListed={b.publicListed} />
                    </td>
                  </tr>
                )
              })}
              {!businesses.length && (
                <tr role="row" className={styles.empty}>
                  <td role="cell" colSpan={8}>Nicio afacere pentru filtrele alese.</td>
                </tr>
              )}
            </tbody>
          </table>
          <nav aria-label="Paginare afaceri" className={styles.pagination}>
            <span>{firstItem}–{lastItem} din {count}</span>
            {page > 1 && <Link href={pageLink(page - 1)}><ChevronLeft size={16} aria-hidden="true" />Înapoi</Link>}
            {page < totalPages && <Link href={pageLink(page + 1)}>Înainte<ChevronRight size={16} aria-hidden="true" /></Link>}
          </nav>
        </div>
      </div>
    </div>
  )
}
