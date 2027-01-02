import type { AccessRequestStatus, Prisma } from '@prisma/client'
import { ChevronLeft, ChevronRight, Mail, Phone } from 'lucide-react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { Pill } from '@/components/ui/input'
import { WorkspaceHeader } from '@/components/ui/workspace-header'
import { auth } from '@/lib/auth'
import { CATEGORY_LABEL } from '@/lib/business-categories'
import { prisma } from '@/lib/prisma'
import RequestActions from './request-actions'

export const metadata = { title: 'Cereri de la afaceri | BookEasy' }
const path = '/superadmin/cereri'
const pageSize = 25
const filters = [
  { value: '', label: 'Toate' },
  { value: 'NEW', label: 'Noi' },
  { value: 'CONTACTED', label: 'Contactate' },
  { value: 'CONVERTED', label: 'Convertite' },
  { value: 'DISMISSED', label: 'Respinse' },
] as const

const statuses = {
  NEW: { label: 'Nouă', tone: 'warning' },
  CONTACTED: { label: 'Contactată', tone: 'neutral' },
  CONVERTED: { label: 'Convertită', tone: 'success' },
  DISMISSED: { label: 'Respinsă', tone: 'danger' },
} as const

type Query = { q?: string; status?: string; page?: string }

function matchingRequests(search: string): Prisma.AccessRequestWhereInput {
  if (!search) return {}
  // Escape SQL LIKE wildcards in names and addresses, including email underscores.
  const text = search.replace(/[\\%_]/g, '\\$&')
  const literal = { contains: text, mode: 'insensitive' as const }
  const OR: Prisma.AccessRequestWhereInput[] = [
    { name: literal }, { businessName: literal }, { email: literal }, { phone: literal }, { message: literal },
  ]
  if (/^[+\d\s().-]+$/.test(search)) {
    const digits = search.replace(/\D/g, '').replace(/^(?:0040|40|0)(?=\d{9}$)/, '')
    if (digits.length >= 3 && digits !== text) OR.push({ phone: { contains: digits } })
    if (digits.length === 9) {
      // The public form accepts Romanian numbers with or without separators.
      const groups = [digits.slice(0, 3), digits.slice(3, 6), digits.slice(6)]
      for (const separator of [' ', '-', '.']) OR.push({ phone: { contains: groups.join(separator) } })
    }
  }
  return { OR }
}

export default async function AccessRequestsPage({ searchParams }: { searchParams: Promise<Query> }) {
  const session = await auth()
  if (!(session as { isSuperAdmin?: boolean } | null)?.isSuperAdmin) redirect('/dashboard')

  const query = await searchParams
  const search = typeof query.q === 'string' ? query.q.trim().slice(0, 254) : ''
  const status = filters.find(filter => filter.value === query.status)?.value ?? ''
  const where = matchingRequests(search)
  const totals = await prisma.accessRequest.groupBy({ by: ['status'], where, _count: { _all: true } })
  const counts = new Map(totals.map(row => [row.status, row._count._all]))
  const total = totals.reduce((sum, row) => sum + row._count._all, 0)
  const count = status ? counts.get(status) ?? 0 : total
  const pages = Math.max(1, Math.ceil(count / pageSize))
  const requested = Number(query.page)
  const page = Number.isSafeInteger(requested) ? Math.min(pages, Math.max(1, requested)) : 1
  const requests = count ? await prisma.accessRequest.findMany({
    where: status ? { ...where, status } : where,
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    skip: (page - 1) * pageSize,
    take: pageSize,
  }) : []

  function href(nextStatus: AccessRequestStatus | '', nextPage = 1) {
    const params = new URLSearchParams()
    if (search) params.set('q', search)
    if (nextStatus) params.set('status', nextStatus)
    if (nextPage > 1) params.set('page', String(nextPage))
    return params.size ? path + '?' + params.toString() : path
  }

  return (
    <div className="dashboard-page">
      <WorkspaceHeader
        title="Cereri de la afaceri"
        description="Urmărește solicitările primite și actualizează stadiul fiecărei discuții."
      />

      <form method="get" action={path} role="search" className="mb-4 flex flex-wrap items-center gap-2">
        {status && <input type="hidden" name="status" value={status} />}
        <input key={search} className="input-field min-w-0 flex-[1_1_16rem]" type="search" name="q" maxLength={254}
          defaultValue={search} aria-label="Nume, afacere, email sau telefon" placeholder="Nume, afacere, email sau telefon" />
        <button type="submit" className="btn-primary min-h-11">Caută</button>
        {(search || status) && <Link href={path} prefetch={false} className="inline-flex min-h-11 items-center px-3 text-sm font-medium text-[var(--accent)] hover:underline">Resetează</Link>}
      </form>

      <nav aria-label="Stadiul cererii" className="mb-5 flex flex-wrap gap-2">
        {filters.map(({ value, label }) => (
          <Link key={value} href={href(value)} prefetch={false} aria-current={status === value ? 'page' : undefined}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border-soft)] bg-white px-3 text-sm font-medium text-[var(--brand-ink)] hover:border-[var(--accent)] aria-[current=page]:bg-[var(--brand-ink)] aria-[current=page]:text-white">
            {label}<span className="text-xs tabular-nums">{value ? counts.get(value) ?? 0 : total}</span>
          </Link>
        ))}
      </nav>

      <div className="grid gap-3 xl:grid-cols-2">
        {requests.map(r => (
          <Card key={r.id} className="flex min-w-0 flex-col [overflow-wrap:anywhere]">
            <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 flex-[1_1_12rem]">
                <h2 className="font-semibold" translate="no">{r.businessName}</h2>
                <p className="mt-1 text-xs text-[var(--foreground-muted)]">
                  {r.category ? CATEGORY_LABEL[r.category] : '—'} ·{' '}
                  <time dateTime={r.createdAt.toISOString()}>{r.createdAt.toLocaleDateString('ro-RO', { dateStyle: 'medium', timeZone: 'Europe/Bucharest' })}</time>
                </p>
              </div>
              <Pill tone={statuses[r.status].tone}>{statuses[r.status].label}</Pill>
            </div>
            <p className="text-sm font-medium" translate="no">{r.name}</p>
            <div translate="no" className="mb-2 flex flex-wrap gap-x-4 text-sm text-[var(--accent)]">
              <a href={'mailto:' + r.email} className="inline-flex min-h-9 min-w-0 items-center gap-1.5 hover:underline"><Mail size={14} className="shrink-0" aria-hidden />{r.email}</a>
              <a href={'tel:' + r.phone.replace(/[^+0-9]/g, '')} className="inline-flex min-h-9 items-center gap-1.5 hover:underline"><Phone size={14} className="shrink-0" aria-hidden />{r.phone}</a>
            </div>
            {r.message && <p translate="no" className="mb-3 whitespace-pre-wrap text-sm text-[var(--foreground-muted)]">{r.message}</p>}
            <div className="mt-auto border-t border-[var(--border-soft)] [&>div]:flex-wrap [&_button]:min-h-11">
              <RequestActions id={r.id} status={r.status} />
            </div>
          </Card>
        ))}
      </div>
      {!requests.length && <Card className="text-sm text-[var(--foreground-muted)]">
        {search || status ? 'Nicio cerere nu corespunde filtrelor alese.' : 'Nicio cerere încă.'}
      </Card>}

      {pages > 1 && <nav aria-label="Paginare" className="mt-5 flex flex-wrap items-center justify-between gap-2 text-sm">
        <span className="tabular-nums text-[var(--foreground-muted)]">{`Pagina ${page} din ${pages}`}</span>
        <div className="flex flex-wrap gap-2">
          {page > 1 && <Link href={href(status, page - 1)} prefetch={false} className="btn-secondary inline-flex min-h-11 items-center gap-1"><ChevronLeft size={16} aria-hidden />Înapoi</Link>}
          {page < pages && <Link href={href(status, page + 1)} prefetch={false} className="btn-secondary inline-flex min-h-11 items-center gap-1">Înainte<ChevronRight size={16} aria-hidden /></Link>}
        </div>
      </nav>}
    </div>
  )
}
