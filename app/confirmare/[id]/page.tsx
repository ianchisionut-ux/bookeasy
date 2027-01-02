import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'
import { Briefcase, CalendarDays, Clock3, MapPin, Tag, UserRound } from 'lucide-react'
import { prisma } from '@/lib/prisma'
import { PublicHeader } from '@/components/ui/public-header'
import ConfirmationActions from './confirmation-actions'
import { expandConfirmationToken } from '@/lib/confirmation-link'

export const dynamic = 'force-dynamic'

export default async function SmsConfirmationPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ token?: string }> }) {
  const [{ id }, query] = await Promise.all([params, searchParams])
  const token = query.token || expandConfirmationToken(id)
  if (!token) notFound()
  const include = { business: true, service: true, practitioner: true, staff: true, resource: true } as const
  const booking = query.token ? await prisma.booking.findUnique({ where: { id }, include }) : await prisma.booking.findFirst({ where: { confirmationRequestToken: token }, include })
  if (!booking || booking.confirmationRequestToken !== token || !booking.confirmationRequestSent) notFound()
  const accent = booking.business.brandColor || 'var(--brand-teal)'
  const accentSoft = booking.business.brandColor ? `${booking.business.brandColor}1a` : 'var(--accent-soft)'
  const initials = booking.business.name.split(' ').map((word) => word[0]).join('').slice(0, 2).toUpperCase()
  const date = booking.startAt.toLocaleDateString('ro-RO', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: booking.business.timezone })
  const time = booking.startAt.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: booking.business.timezone })
  const endTime = booking.endAt.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', timeZone: booking.business.timezone })
  const duration = Math.round((booking.endAt.getTime() - booking.startAt.getTime()) / 60_000)

  return <div className="min-h-dvh bg-[var(--surface-muted)]">
    <PublicHeader />
    <main className="mx-auto max-w-xl px-3 py-5 sm:px-6 sm:py-10">
      <div className="overflow-hidden rounded-[20px] border border-[var(--border-soft)] bg-white shadow-sm">
        <div className="flex items-center gap-3 bg-[var(--brand-ink)] p-5 text-white sm:gap-4 sm:p-7">
          <div className="grid size-12 shrink-0 place-items-center rounded-xl border-2 bg-white/10 text-lg font-bold sm:size-14" style={{ borderColor: accent }}>{initials}</div>
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/80">Confirmare programare</p>
            <h1 className="mt-1 break-words text-xl font-bold tracking-tight sm:text-2xl">{booking.business.name}</h1>
          </div>
        </div>
        <div className="p-4 sm:p-7">
          <h2 className="text-lg font-bold tracking-tight">Detaliile programării</h2>
          <div className="mt-3 divide-y divide-[var(--border-soft)]">
            <Detail icon={<Briefcase size={18} />} label="Serviciu" value={booking.service.name} soft={accentSoft} />
            {booking.practitioner && <Detail icon={<UserRound size={18} />} label="Specialist" value={booking.practitioner.name} soft={accentSoft} />}
            {booking.staff && <Detail icon={<UserRound size={18} />} label="Personal" value={booking.staff.name} soft={accentSoft} />}
            {booking.resource && <Detail icon={<MapPin size={18} />} label="Resursă" value={booking.resource.name} soft={accentSoft} />}
            <Detail icon={<CalendarDays size={18} />} label="Data" value={date} soft={accentSoft} />
            <Detail icon={<Clock3 size={18} />} label="Interval și durată" value={`${time} – ${endTime} · ${duration} min`} soft={accentSoft} />
            {booking.business.showServicePrices && booking.service.price !== null && <Detail icon={<Tag size={18} />} label="Preț" value={`${booking.service.price.toString()} RON`} soft={accentSoft} />}
            {booking.business.address && <Detail icon={<MapPin size={18} />} label="Locație" value={booking.business.address} soft={accentSoft} />}
          </div>
          <div className="mt-5">
            {booking.customerConfirmed !== null ? (
              <div className="rounded-xl bg-[var(--surface-muted)] p-4 text-center">
                <p className="font-semibold">Răspunsul a fost deja înregistrat.</p>
                <p className="ui-muted mt-1 text-sm">{booking.customerConfirmed ? 'Programarea este confirmată.' : 'Programarea este anulată.'}</p>
              </div>
            ) : <ConfirmationActions bookingId={booking.id} token={token} />}
          </div>
        </div>
      </div>
    </main>
  </div>
}

function Detail({ icon, label, value, soft }: { icon: ReactNode; label: string; value: string; soft: string }) {
  return <div className="flex items-center gap-3 py-2.5">
    <span className="grid size-9 shrink-0 place-items-center rounded-lg" style={{ background: soft }}>{icon}</span>
    <div className="min-w-0">
      <p className="ui-muted text-xs">{label}</p>
      <p className="break-words text-sm font-semibold sm:text-base">{value}</p>
    </div>
  </div>
}
