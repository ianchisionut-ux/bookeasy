import type { Prisma } from '@prisma/client'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ExternalLink, ShieldCheck } from 'lucide-react'
import { clinicAccess } from '@/lib/cnas-access'
import { checkLabel, cnasTime, matchesPatient, requestLabels } from '@/lib/cnas-types'
import { prisma } from '@/lib/prisma'
import { CnasSettings, ReviewRequest } from './cnas-controls'

const PAGE_SIZE = 20
const filters = { REQUESTED: 'De verificat', ACCEPTED: 'Acceptate', DECLINED: 'Refuzate', ALL: 'Toate' }

export default async function CnasPage({ searchParams }: {
  searchParams: Promise<{ booking?: string; status?: string; page?: string }>
}) {
  const access = await clinicAccess()
  if (!access) notFound()
  const { businessId, canConfigure } = access
  const params = await searchParams
  const bookingId = typeof params.booking === 'string' && params.booking ? params.booking : undefined
  const status = (bookingId ? 'ALL' : typeof params.status === 'string' && Object.hasOwn(filters, params.status)
    ? params.status : 'REQUESTED') as keyof typeof filters
  const page = bookingId ? 1 : Math.max(1, Math.min(10000, Math.floor(Number(params.page)) || 1))
  const where: Prisma.CnasRequestWhereInput = {
    businessId, bookingId, status: status === 'ALL' ? undefined : status,
    booking: {
      businessId, business: { category: 'CLINICA', accountActive: true },
      customer: { businessId, archivedAt: null }, service: { businessId },
      status: { in: ['PENDING', 'CONFIRMED', 'COMPLETED'] },
    },
  }
  const [config, services, rows] = await Promise.all([
    prisma.cnasConfig.findUnique({
      where: { businessId },
      select: { enabled: true, serviceIds: true, referralServiceIds: true, casName: canConfigure, contractNumber: canConfigure },
    }),
    canConfigure ? prisma.service.findMany({
      where: { businessId, active: true, type: 'APPOINTMENT' },
      orderBy: { name: 'asc' }, select: { id: true, name: true },
    }) : [],
    prisma.cnasRequest.findMany({
      where, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE + 1,
      orderBy: [{ booking: { startAt: status === 'REQUESTED' ? 'asc' : 'desc' } }, { bookingId: 'asc' }],
      select: {
        bookingId: true, status: true, reviewedAt: true,
        booking: { select: {
          startAt: true, contactName: true, serviceId: true, service: { select: { name: true } },
          practitioner: { select: { name: true, businessId: true } },
          customer: { select: { id: true, name: true, cnasCheck: { select: { result: true, checkedAt: true, businessId: true } } } },
        } },
      },
    }),
  ])
  const activeServices = new Set(services.map(service => service.id))
  const settings = {
    enabled: config?.enabled ?? false, casName: config?.casName ?? '', contractNumber: config?.contractNumber ?? '',
    serviceIds: config?.serviceIds.filter(id => activeServices.has(id)) ?? [],
    referralServiceIds: config?.referralServiceIds.filter(id => activeServices.has(id)) ?? [],
  }
  return (
    <div className="dashboard-page space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold"><ShieldCheck aria-hidden className="text-[var(--accent)]" /> CNAS</h1>
          <p className="mt-1 text-sm text-slate-600">Solicitări pentru programări și verificarea asigurării</p>
        </div>
        {canConfigure && <a className="btn-secondary" href="#configurare">Configurează serviciile</a>}
      </header>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(19rem,1fr)]">
        <section className="card min-w-0 p-4 sm:p-5">
          <h2 className="text-lg font-semibold">Solicitări CNAS</h2>
          <p className="mt-1 text-sm leading-relaxed text-slate-600">Decizia clinicii se salvează intern. Nu modifică programarea sau plata și nu trimite mesaje. Comunică pacientului rezultatul separat.</p>
          <nav aria-label="Filtre solicitări" className="my-4 flex flex-wrap gap-2">
            {Object.entries(filters).map(([id, label]) => (
              <Link key={id} href={'/dashboard/cnas?status=' + id} prefetch={false}
                aria-current={!bookingId && status === id ? 'page' : undefined}
                className={'inline-flex min-h-11 items-center rounded-full border px-3 py-2 text-sm font-medium ' +
                  (!bookingId && status === id ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-200 text-slate-700 hover:bg-slate-50')}>
                {label}
              </Link>
            ))}
          </nav>
          {!rows.length && <div className="rounded-2xl bg-slate-50 p-5 text-sm text-slate-600">
            <p className="font-medium text-slate-800">{bookingId ? 'Solicitarea nu este disponibilă.' : 'Nu ai solicitări în această listă.'}</p>
            <p className="mt-1">Programările anulate, neprezentările și pacienții arhivați sunt excluși.</p>
          </div>}
          <div className="divide-y divide-slate-200">
            {rows.slice(0, PAGE_SIZE).map(row => {
              const { customer, contactName, service, startAt, practitioner, serviceId } = row.booking
              const matched = matchesPatient(contactName, customer.name)
              const check = matched && customer.cnasCheck?.businessId === businessId ? customer.cnasCheck : null
              return (
                <article key={row.bookingId} className="space-y-3 break-words py-4">
                  <div className="flex flex-wrap justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="font-semibold">{contactName || customer.name || 'Pacient fără nume'}</h3>
                      <p className="text-sm">{service.name}{practitioner?.businessId === businessId && ' · ' + practitioner.name}</p>
                      <time className="text-sm text-slate-600" dateTime={startAt.toISOString()}>{cnasTime(startAt)}</time>
                    </div>
                    {matched && <Link prefetch={false} href={'/dashboard/clienti/' + encodeURIComponent(customer.id) + '?tab=cnas'}
                      className="inline-flex min-h-11 items-center self-center py-2 text-sm font-semibold text-[var(--accent)] underline underline-offset-4">Verifică asigurarea</Link>}
                  </div>
                  <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-sm text-slate-700">
                    {!matched ? <p className="font-medium text-amber-900">Numele nu corespunde fișei asociate telefonului. Clarifică identitatea cu pacientul și folosește fișa corectă înainte de acceptare.</p>
                      : <p>{check ? 'Verificare manuală · ' + checkLabel(check.result) + ' · ' + cnasTime(check.checkedAt) : 'Asigurare neverificată'}</p>}
                    {config?.referralServiceIds.includes(serviceId) && <p>Verifică biletul de trimitere.</p>}
                    <p className="font-medium">{requestLabels[row.status as keyof typeof requestLabels]}{row.reviewedAt && ' · ' + cnasTime(row.reviewedAt)}</p>
                  </div>
                  <ReviewRequest key={row.status + startAt.toISOString() + matched} startAt={startAt.toISOString()} matched={matched} previous={row.status} bookingId={row.bookingId} />
                </article>
              )
            })}
          </div>
          {(page > 1 || rows.length > PAGE_SIZE) && <nav aria-label="Paginare" className="mt-4 flex flex-wrap items-center justify-between gap-2">
            {page > 1 && <Link className="btn-secondary" href={'/dashboard/cnas?status=' + status + '&page=' + (page - 1)}>Înapoi</Link>}
            <span className="text-sm">Pagina {page}</span>
            {rows.length > PAGE_SIZE && <Link className="btn-secondary" href={'/dashboard/cnas?status=' + status + '&page=' + (page + 1)}>Înainte</Link>}
          </nav>}
        </section>
        <aside className="min-w-0 space-y-5">
          <section className="card space-y-3 p-4 sm:p-5">
            <h2 className="font-semibold">Verificare manuală</h2>
            <p className="text-sm leading-relaxed text-slate-600">Deschide fișa pacientului și alege fila CNAS. Verifică asigurarea în portalul oficial, apoi notează rezultatul în fișă. Calitatea de asigurat nu garantează decontarea serviciului.</p>
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/dashboard/clienti" className="btn-secondary">Pacienți</Link>
              <a className="inline-flex items-center gap-1 py-2 text-sm font-semibold text-[var(--accent)]" href="https://siui.casan.ro/asigurati/" target="_blank" rel="noopener noreferrer">
                Portal CNAS <ExternalLink size={15} aria-hidden />
              </a>
            </div>
          </section>
          <section id="configurare" className="card scroll-mt-24 space-y-4 p-4 sm:p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-semibold">Solicitări noi</h2>
              <span className={'rounded-full px-3 py-1 text-xs font-medium ' + (settings.enabled ? 'bg-teal-50 text-teal-800' : 'bg-slate-100 text-slate-600')}>
                {settings.enabled ? 'Active' : 'Oprite'}
              </span>
            </div>
            {canConfigure ? <CnasSettings key={businessId} initial={settings} services={services} />
              : <p className="text-sm text-slate-600">Administratorul clinicii poate configura serviciile disponibile prin CNAS.</p>}
          </section>
        </aside>
      </div>
    </div>
  )
}
