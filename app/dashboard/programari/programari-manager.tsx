'use client'

import BookingSmsHistory from '@/components/booking-sms-history'
import { useSmsAllowances } from '@/components/use-sms-allowances'
import { useSmsAvailability } from '@/components/use-sms-availability'
import { useState, useEffect, Fragment } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button'

import { PrintButton } from '@/components/print-button'
import { CheckCircle2, Clock } from 'lucide-react'
import { WorkingRange } from '@/components/working-date-time-picker'
import { bookingTerminology, isAppointmentCategory, isPatientCategory, offerLabel, practitionerLabel, type BusinessCategory } from '@/lib/business-categories'
import { CnasBookingChoice, CnasBookingLink, type CnasBookingOptions } from '@/components/cnas-booking'
import Link from 'next/link'

type Booking = {
  id: string
  sequenceNumber: number | null
  customerName: string
  customerPhone: string
  customerId: string
  serviceName: string
  serviceId: string
  resourceName: string | null
  practitionerName: string | null
  startAt: string
  endAt: string
  status: string
  channel: string
  cnasStatus?: string
  confirmationRequestSent: boolean
  customerConfirmed: boolean | null
  seriesId: string | null
}

const STATUS_LABEL: Record<string, string> = {
  PENDING: 'În așteptare',
  CONFIRMED: 'Confirmată',
  CANCELLED: 'Anulată',
  COMPLETED: 'Finalizată',
  NO_SHOW: 'Neprezentare',
}

const CHANNEL_LABEL: Record<string, string> = {
  SMS: 'SMS',
  INSTAGRAM: 'Instagram',
  FACEBOOK: 'Facebook',
  GOOGLE_BUSINESS: 'Google',
  WEB: 'Site',
  MANUAL: 'Manual',
}

const STATUS_COLOR: Record<string, string> = {
  CONFIRMED: '#16a34a',
  PENDING: '#eab308',
  CANCELLED: '#ef4444',
  COMPLETED: '#6b7280',
  NO_SHOW: '#ef4444',
}

// Saloanele și clinicile au servicii cu durată fixă (Telefon), spațiile de evenimente
// au săli/resurse (Sală) — dimensiune independentă de teamSize
function isAppointmentBased(category: string) {
  return isAppointmentCategory(category)
}

function SortableHeader({
  label,
  column,
  sortColumn,
  sortAsc,
  onClick,
}: {
  label: string
  column: SortColumn
  sortColumn: SortColumn | null
  sortAsc: boolean
  onClick: () => void
}) {
  const active = sortColumn === column
  return (
    <th
      onClick={onClick}
      className="font-medium text-gray-500 cursor-pointer select-none hover:text-[var(--foreground)]"
    >
      {label} {active && (sortAsc ? '↑' : '↓')}
    </th>
  )
}

export default function ProgramariManager({
  category,
  cnasOptions,
  canUseStandard,
  smsReconfirmationEnabled,
  initialSmsAvailable,
  messengerReconfirmationEnabled,
  isMultiPractitioner,
  bookings,
  customers,
  services,
  blockedSlots,
  practitioners,
  workingHours,
  slotIntervalMinutes,
  filters,
  newlyConfirmedIds,
}: {
  category: BusinessCategory
  cnasOptions?: CnasBookingOptions
  canUseStandard: boolean
  smsReconfirmationEnabled: boolean
  initialSmsAvailable: boolean
  messengerReconfirmationEnabled: boolean
  isMultiPractitioner: boolean
  bookings: Booking[]
  customers: { id: string; name: string }[]
  services: { id: string; name: string; durationMin: number | null }[]
  blockedSlots: { startAt: string; endAt: string }[]
  practitioners: { id: string; name: string }[]
  workingHours: WorkingRange[]
  slotIntervalMinutes: number
  filters: { status: string; q: string }
  newlyConfirmedIds: string[]
}) {
  const router = useRouter()
  const smsAvailable = useSmsAvailability(initialSmsAvailable)
  const sms = useSmsAllowances(bookings.map(b => b.id), smsAvailable)
  const searchParams = useSearchParams()
  const [adding, setAdding] = useState(searchParams.get('add') === '1')
  const [sendingConfirmId, setSendingConfirmId] = useState<string | null>(null)
  const [sendingReminderId, setSendingReminderId] = useState<string | null>(null)
  const [sortColumn, setSortColumn] = useState<SortColumn | null>(null)
  const [sortAsc, setSortAsc] = useState(true)

  function toggleSort(column: SortColumn) {
    if (sortColumn === column) {
      setSortAsc((v) => !v)
    } else {
      setSortColumn(column)
      setSortAsc(true)
    }
  }
  const isClinic = isPatientCategory(category)
  const appointmentBased = isAppointmentBased(category)
  const { singular: bookingSingular, plural: bookingPlural, heading: bookingHeading } = bookingTerminology(category)
  const customerSingular = isClinic ? 'pacient' : 'client'
  // 8 coloane (fără Sală/Medic) sau 9 (cu Sală sau Medic)
  const colCount = appointmentBased && !isMultiPractitioner ? 8 : 9

  async function changeStatus(id: string, status: string) {
    try {
      const res = await fetchWithTimeout(`/api/business/bookings/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        alert(data.error ?? 'Nu am putut actualiza statusul.')
        return
      }
      router.refresh()
    } catch {
      alert('Conexiune eșuată. Încearcă din nou.')
    }
  }

  async function cancelBooking(id: string) {
    if (!confirm(`Anulezi această ${bookingSingular}${bookings.find((booking) => booking.id === id)?.seriesId ? ' din serie? Celelalte date rămân programate' : ''}?`)) return
    try {
      await fetchWithTimeout(`/api/business/bookings/${id}`, { method: 'DELETE' })
      router.refresh()
    } catch {
      alert('Conexiune eșuată. Încearcă din nou.')
    }
  }

  async function deletePermanently(id: string) {
    if (!confirm(`Ștergi definitiv această ${bookingSingular}? Nu se mai poate anula acțiunea — dispare complet, inclusiv din istoric.`)) return
    try {
      const res = await fetchWithTimeout(`/api/business/bookings/${id}/delete-permanently`, { method: 'DELETE' }, 60_000)
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        if (data.cancelled || res.status === 409) router.refresh()
        alert(data.error ?? 'Nu am putut șterge.')
        return
      }
      router.refresh()
    } catch {
      router.refresh()
      alert('Conexiunea s-a întrerupt. Verifică dacă programarea a fost anulată sau ștearsă înainte de a reîncerca.')
    }
  }

  async function sendConfirmationRequest(id: string, channel: 'SMS' | 'FACEBOOK' | 'INSTAGRAM' = 'SMS') {
    setSendingConfirmId(id)
    try {
      const res = await fetchWithTimeout(`/api/business/bookings/${id}/send-confirmation-request`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ channel }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error ?? 'Nu am putut trimite cererea de confirmare.')
        return
      }
      alert(channel === 'INSTAGRAM' ? 'Cererea de reconfirmare a fost trimisă pe Instagram.' : channel === 'FACEBOOK' ? 'Cererea de reconfirmare a fost trimisă pe Messenger.' : data.message || 'Cererea SMS a fost înregistrată.')
      router.refresh()
    } catch {
      alert('Conexiune eșuată. Încearcă din nou.')
    } finally {
      sms.refresh()
      setSendingConfirmId(null)
    }
  }

  async function sendReminder(id: string) {
    setSendingReminderId(id)
    try {
      const res = await fetchWithTimeout(`/api/business/bookings/${id}/send-reminder`, { method: 'POST' })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error ?? 'Nu am putut trimite reminderul SMS.')
        return
      }
      alert(data.message || 'Cererea SMS a fost înregistrată.')
    } catch {
      alert('Conexiune eșuată. Încearcă din nou.')
    } finally {
      sms.refresh()
      setSendingReminderId(null)
    }
  }

  function renderRow(b: Booking) {
    const isNewlyConfirmed = newlyConfirmedIds.includes(b.id)
    return (
      <tr
        key={b.id}
        className="border-b border-[var(--border-soft)] last:border-0 hover:bg-[var(--surface-muted)]"
        style={isNewlyConfirmed ? { background: 'rgba(34, 197, 94, 0.07)' } : {}}
      >
        <td className="py-3 px-5 text-gray-400 text-xs">
          {b.sequenceNumber ? `#${String(b.sequenceNumber).padStart(3, '0')}` : '—'}
        </td>
        <td className="font-medium">
          <a translate="no" href={`/dashboard/clienti/${b.customerId}`} className="text-[var(--accent)] hover:underline">
            {b.customerName}
          </a>
        </td>
        <td>
          {b.serviceName}{b.seriesId && <span title="Programare dintr-o serie recurentă" className="ml-2 rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-xs text-[var(--accent)]">↻</span>}
          {category === 'CLINICA' && b.cnasStatus && <CnasBookingLink bookingId={b.id} status={b.cnasStatus} />}
        </td>
        <td className="text-gray-500">{new Date(b.startAt).toLocaleString('ro-RO', { dateStyle: 'short', timeStyle: 'short', hour12: false, timeZone: 'Europe/Bucharest' })}</td>
        {isMultiPractitioner ? (
          <>
            <td className="text-gray-500">{b.practitionerName ?? '—'}</td>
            <td className="text-gray-500">{b.customerPhone}</td>
          </>
        ) : appointmentBased ? (
          <td className="text-gray-500">{b.customerPhone}</td>
        ) : (
          <>
            <td className="text-gray-500">{b.resourceName ?? '—'}</td>
            <td className="text-gray-500">{b.customerPhone}</td>
          </>
        )}
        <td className="text-gray-500">{CHANNEL_LABEL[b.channel] ?? b.channel}</td>
        <td>
          <div className="flex items-center gap-1.5">
            <select
              value={b.status}
              onChange={(e) => changeStatus(b.id, e.target.value)}
              className="text-xs py-1 px-2 rounded-full font-medium border-0"
              style={{ backgroundColor: `${STATUS_COLOR[b.status]}20`, color: STATUS_COLOR[b.status] }}
            >
              {Object.entries(STATUS_LABEL).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {b.confirmationRequestSent && b.status === 'CONFIRMED' && (
              <span title={b.customerConfirmed ? 'Confirmată de client' : 'Așteaptă confirmare de la client'}>
                {b.customerConfirmed ? <CheckCircle2 size={13} color="#16a34a" /> : <Clock size={13} color="#eab308" />}
              </span>
            )}
          </div>
        </td>
        <td className="pr-5 text-right whitespace-nowrap">{smsAvailable && <BookingSmsHistory allowance={sms.allowances[b.id]} />}
          {(b.status === 'PENDING' || b.status === 'CONFIRMED') &&
            new Date(b.startAt).getTime() > Date.now() &&
            b.customerConfirmed !== true && (
            <>{smsAvailable && canUseStandard && smsReconfirmationEnabled && (sms.allowances[b.id]?.reconfirmationsLeft ?? 0) > 0 && <button
              onClick={() => sendConfirmationRequest(b.id)} disabled={sendingConfirmId === b.id || sendingReminderId === b.id || !sms.allowances[b.id]?.canReconfirm}
              className="text-xs text-[var(--accent)] font-medium mr-3 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sendingConfirmId === b.id
                ? 'Se trimite...'
                : 'Reconfirmare SMS'}
            </button>}{canUseStandard && (b.channel === 'INSTAGRAM' || messengerReconfirmationEnabled) && <button type="button" onClick={() => sendConfirmationRequest(b.id, b.channel === 'INSTAGRAM' ? 'INSTAGRAM' : 'FACEBOOK')} disabled={sendingConfirmId === b.id || sendingReminderId === b.id} className="mr-3 text-xs font-medium text-[var(--accent)]">{b.channel === 'INSTAGRAM' ? 'Cere reconfirmare pe Instagram' : 'Cere reconfirmare pe Messenger'}</button>}</>
          )}
          {smsAvailable && canUseStandard && (b.status === 'PENDING' || b.status === 'CONFIRMED') && new Date(b.startAt).getTime() > Date.now() && (sms.allowances[b.id]?.remindersLeft ?? 0) > 0 && (
            <button
              onClick={() => sendReminder(b.id)} disabled={sendingReminderId === b.id || sendingConfirmId === b.id || !sms.allowances[b.id]?.canRemind}
              className="text-xs text-[var(--accent)] font-medium mr-3 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {sendingReminderId === b.id ? 'Se trimite...' : 'SMS reminder'}
            </button>
          )}
          {b.status !== 'CANCELLED' && (
            <button onClick={() => cancelBooking(b.id)} className="text-xs text-red-600 font-medium mr-3">
              Anulează
            </button>
          )}
          <button onClick={() => deletePermanently(b.id)} className="text-xs text-gray-400 font-medium">
            Șterge definitiv
          </button>
        </td>
      </tr>
    )
  }

  function renderMobileCard(b: Booking) {
    const date = new Date(b.startAt)
    const canReconfirm = (b.status === 'PENDING' || b.status === 'CONFIRMED') && date.getTime() > Date.now() && b.customerConfirmed !== true
    return (
      <article key={b.id} className="rounded-2xl border border-[var(--border-soft)] bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              {date.toLocaleDateString('ro-RO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Bucharest' })} · {date.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Bucharest' })}
            </p>
            <a translate="no" href={'/dashboard/clienti/' + b.customerId} className="mt-1 block truncate text-lg font-semibold text-[var(--accent)]">
              {b.customerName}
            </a>
          </div>
          {b.sequenceNumber && <span className="shrink-0 text-xs text-gray-400">#{String(b.sequenceNumber).padStart(3, '0')}</span>}
        </div>
        <p className="mt-1 text-sm font-medium text-[var(--foreground)]">{b.serviceName}{b.seriesId && <span className="ml-2 text-xs text-[var(--accent)]">↻ Recurentă</span>}</p>
        {category === 'CLINICA' && b.cnasStatus && <CnasBookingLink bookingId={b.id} status={b.cnasStatus} />}
        {(b.practitionerName || b.resourceName) && <p className="mt-1 text-sm text-gray-500">{b.practitionerName ?? b.resourceName}</p>}
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <select
            aria-label={'Status pentru ' + b.customerName}
            value={b.status}
            onChange={(e) => changeStatus(b.id, e.target.value)}
            className="min-h-11 rounded-full border-0 px-3 text-sm font-semibold"
            style={{ backgroundColor: (STATUS_COLOR[b.status] ?? '#6b7280') + '20', color: STATUS_COLOR[b.status] ?? '#6b7280' }}
          >
            {Object.entries(STATUS_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {b.confirmationRequestSent && b.status === 'CONFIRMED' && <span className="flex items-center gap-1 text-xs text-gray-500">
            {b.customerConfirmed ? <CheckCircle2 size={15} color="#16a34a" /> : <Clock size={15} color="#eab308" />}
            {b.customerConfirmed ? 'Confirmată de client' : 'Așteaptă clientul'}
          </span>}
        </div>
        {smsAvailable && <BookingSmsHistory allowance={sms.allowances[b.id]} />}
        {(canReconfirm || ((b.status === 'PENDING' || b.status === 'CONFIRMED') && date.getTime() > Date.now())) && <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {smsAvailable && canUseStandard && canReconfirm && smsReconfirmationEnabled && (sms.allowances[b.id]?.reconfirmationsLeft ?? 0) > 0 && <button type="button" onClick={() => sendConfirmationRequest(b.id)} disabled={sendingConfirmId === b.id || sendingReminderId === b.id || !sms.allowances[b.id]?.canReconfirm} className="min-h-11 w-full rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-center font-medium text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50">
            {sendingConfirmId === b.id ? 'Se trimite...' : b.confirmationRequestSent ? 'Retrimite SMS de reconfirmare' : 'Cere SMS de reconfirmare'}
          </button>}
          {canUseStandard && canReconfirm && (b.channel === 'INSTAGRAM' || messengerReconfirmationEnabled) && <button type="button" onClick={() => sendConfirmationRequest(b.id, b.channel === 'INSTAGRAM' ? 'INSTAGRAM' : 'FACEBOOK')} disabled={sendingConfirmId === b.id || sendingReminderId === b.id} className="min-h-11 w-full rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-center font-medium text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50">{b.channel === 'INSTAGRAM' ? 'Cere reconfirmare pe Instagram' : 'Cere reconfirmare pe Messenger'}</button>}
          {smsAvailable && canUseStandard && (b.status === 'PENDING' || b.status === 'CONFIRMED') && date.getTime() > Date.now() && (sms.allowances[b.id]?.remindersLeft ?? 0) > 0 && <button type="button" onClick={() => sendReminder(b.id)} disabled={sendingReminderId === b.id || sendingConfirmId === b.id || !sms.allowances[b.id]?.canRemind} className="min-h-11 w-full rounded-xl bg-[var(--accent-soft)] px-3 py-2 text-center font-medium text-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-50">
            {sendingReminderId === b.id ? 'Se trimite...' : 'SMS reminder'}
          </button>}
        </div>}
        <details className="mt-3 border-t border-[var(--border-soft)] pt-2">
          <summary className="cursor-pointer py-2 text-sm font-semibold text-[var(--accent)]">Detalii și acțiuni</summary>
          <div className="flex flex-col gap-2 pb-1 text-sm">
            <a href={'tel:' + b.customerPhone} className="py-2 text-[var(--accent)]">Sună: {b.customerPhone}</a>
            <span className="text-gray-500">Canal: {CHANNEL_LABEL[b.channel] ?? b.channel}</span>
            {b.status !== 'CANCELLED' && <button type="button" onClick={() => cancelBooking(b.id)} className="min-h-11 rounded-xl bg-red-50 px-3 text-left font-medium text-red-700">Anulează {bookingSingular}a</button>}
            <button type="button" onClick={() => deletePermanently(b.id)} className="min-h-11 px-3 text-left text-gray-500">Șterge definitiv</button>
          </div>
        </details>
      </article>
    )
  }

  return (
    <div className="dashboard-page">
      {!canUseStandard && <Link href="/dashboard/planuri" className="mb-4 flex items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-sm text-teal-950"><span><strong>Reconfirmări și remindere</strong> pentru programări</span><span className="shrink-0 rounded-full bg-white px-3 py-1 text-xs font-bold text-teal-800">STANDARD ↗</span></Link>}
      <div className="flex flex-col gap-3 mb-4 md:flex-row md:flex-wrap md:items-center md:gap-2 md:mb-5">
        <h1 className="text-2xl font-semibold mr-1">{bookingHeading}</h1>
        <span className="text-sm text-gray-500 mr-1 whitespace-nowrap">{bookings.length} {bookingPlural}</span>
        <form method="get" className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 md:contents">
          <Input name="q" defaultValue={filters.q} placeholder={`Caută ${customerSingular}...`} className="col-span-2 w-full md:col-auto md:w-40" />
          <select name="status" defaultValue={filters.status} className="input-field">
            <option value="">Toate statusurile</option>
            {Object.entries(STATUS_LABEL).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
          <button type="submit" className="btn-secondary min-h-11 whitespace-nowrap">
            Filtrează
          </button>
        </form>
        <div className="hidden md:block"><PrintButton /></div>
        <Button className="w-full min-h-11 md:w-auto" onClick={() => setAdding((v) => !v)}>{adding ? 'Anulează' : `+ Adaugă ${bookingSingular}`}</Button>
      </div>

      {adding && (
        <NewBookingForm
          initialCustomerId={customers.some((customer) => customer.id === searchParams.get('customerId')) ? searchParams.get('customerId')! : ''}
          category={category}
          cnasOptions={cnasOptions}
          isMultiPractitioner={isMultiPractitioner}
          customers={customers}
          services={services}
          blockedSlots={blockedSlots}
          practitioners={practitioners}
          workingHours={workingHours}
          slotIntervalMinutes={slotIntervalMinutes}
          onDone={() => {
            setAdding(false)
            router.refresh()
          }}
        />
      )}

      <div className="space-y-4 md:hidden screen-only" aria-label={bookingPlural}>
        {sortColumn
          ? sortBookings(bookings, sortColumn, sortAsc).map(renderMobileCard)
          : groupByWeek(bookings).map((group) => <section key={'mobile-week-' + group.year + '-' + group.week} className="space-y-2">
              <h2 className="px-1 text-sm font-semibold text-gray-600">Săptămâna {group.week} · {group.rangeLabel} ({group.bookings.length})</h2>
              {group.bookings.map(renderMobileCard)}
            </section>)}
        {bookings.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-gray-500">Nicio {bookingSingular} găsită.</p>}
      </div>

      <Card className="hidden md:block print:block p-0 overflow-hidden printable booking-table-print">
        <div className="overflow-x-auto">
        <table className="w-full text-sm min-w-[760px]">
          <thead>
            <tr className="text-left border-b border-[var(--border-soft)]">
              <SortableHeader label="#" column="sequenceNumber" sortColumn={sortColumn} sortAsc={sortAsc} onClick={() => toggleSort('sequenceNumber')} />
              <SortableHeader label={isClinic ? 'Pacient' : 'Client'} column="customerName" sortColumn={sortColumn} sortAsc={sortAsc} onClick={() => toggleSort('customerName')} />
              <SortableHeader label={offerLabel(category).heading} column="serviceName" sortColumn={sortColumn} sortAsc={sortAsc} onClick={() => toggleSort('serviceName')} />
              <SortableHeader label="Data" column="startAt" sortColumn={sortColumn} sortAsc={sortAsc} onClick={() => toggleSort('startAt')} />
              {isMultiPractitioner ? (
                <>
                  <SortableHeader label={practitionerLabel(category).singular} column="practitionerName" sortColumn={sortColumn} sortAsc={sortAsc} onClick={() => toggleSort('practitionerName')} />
                  <SortableHeader label="Telefon" column="customerPhone" sortColumn={sortColumn} sortAsc={sortAsc} onClick={() => toggleSort('customerPhone')} />
                </>
              ) : appointmentBased ? (
                <SortableHeader label="Telefon" column="customerPhone" sortColumn={sortColumn} sortAsc={sortAsc} onClick={() => toggleSort('customerPhone')} />
              ) : (
                <>
                  <th className="font-medium text-gray-500">Sală</th>
                  <SortableHeader label="Telefon" column="customerPhone" sortColumn={sortColumn} sortAsc={sortAsc} onClick={() => toggleSort('customerPhone')} />
                </>
              )}
              <SortableHeader label="Canal" column="channel" sortColumn={sortColumn} sortAsc={sortAsc} onClick={() => toggleSort('channel')} />
              <SortableHeader label="Status" column="status" sortColumn={sortColumn} sortAsc={sortAsc} onClick={() => toggleSort('status')} />
              <th className="font-medium text-gray-500"></th>
            </tr>
          </thead>
          <tbody>
            {sortColumn
              ? sortBookings(bookings, sortColumn, sortAsc).map((b) => renderRow(b))
              : groupByWeek(bookings).map((group) => (
                  <Fragment key={`week-${group.year}-${group.week}`}>
                    <tr key={`week-${group.week}-${group.year}`} className="bg-[var(--surface-muted)]">
                      <td colSpan={colCount} className="px-5 py-2 text-xs font-semibold text-gray-500">
                        Săptămâna {group.week} · {group.rangeLabel} ({group.bookings.length} {bookingPlural})
                      </td>
                    </tr>
                    {group.bookings.map((b) => renderRow(b))}
                  </Fragment>
                ))}
            {bookings.length === 0 && (
              <tr>
                <td colSpan={colCount} className="text-center text-gray-500 py-8">
                  Nicio {bookingSingular} găsită.
                </td>
              </tr>
            )}
          </tbody>
        </table>
        </div>
      </Card>
    </div>
  )
}

type SortColumn = 'sequenceNumber' | 'customerName' | 'serviceName' | 'startAt' | 'practitionerName' | 'customerPhone' | 'channel' | 'status'

function sortBookings(bookings: Booking[], column: SortColumn, asc: boolean): Booking[] {
  const sorted = [...bookings].sort((a, b) => {
    let av: string | number = ''
    let bv: string | number = ''
    if (column === 'sequenceNumber') {
      av = a.sequenceNumber ?? 0
      bv = b.sequenceNumber ?? 0
    } else if (column === 'startAt') {
      av = new Date(a.startAt).getTime()
      bv = new Date(b.startAt).getTime()
    } else if (column === 'practitionerName') {
      av = a.practitionerName ?? ''
      bv = b.practitionerName ?? ''
    } else {
      av = (a[column] ?? '') as string
      bv = (b[column] ?? '') as string
    }
    if (av < bv) return asc ? -1 : 1
    if (av > bv) return asc ? 1 : -1
    return 0
  })
  return sorted
}

function groupByWeek(bookings: Booking[]) {
  const groups = new Map<string, { year: number; week: number; bookings: Booking[] }>()
  for (const b of bookings) {
    const d = new Date(b.startAt)
    const week = getISOWeekNumber(d)
    const year = d.getFullYear()
    const key = `${year}-${week}`
    if (!groups.has(key)) groups.set(key, { year, week, bookings: [] })
    groups.get(key)!.bookings.push(b)
  }
  return Array.from(groups.values())
    .sort((a, b) => (b.year - a.year) || (b.week - a.week))
    .map((g) => ({ ...g, rangeLabel: weekRangeLabel(g.bookings) }))
}

function getISOWeekNumber(date: Date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
}

function weekRangeLabel(bookings: Booking[]) {
  const dates = bookings.map((b) => new Date(b.startAt).getTime())
  const min = new Date(Math.min(...dates))
  const max = new Date(Math.max(...dates))
  const fmt = (d: Date) => d.toLocaleDateString('ro-RO', { day: 'numeric', month: 'short', timeZone: 'Europe/Bucharest' })
  return `${fmt(min)} – ${fmt(max)}`
}

function NewBookingForm({
  initialCustomerId,
  category,
  cnasOptions,
  isMultiPractitioner,
  customers,
  services,
  blockedSlots,
  practitioners,
  workingHours,
  slotIntervalMinutes,
  onDone,
}: {
  initialCustomerId: string
  category: BusinessCategory
  cnasOptions?: CnasBookingOptions
  isMultiPractitioner: boolean
  customers: { id: string; name: string }[]
  services: { id: string; name: string; durationMin: number | null }[]
  blockedSlots: { startAt: string; endAt: string }[]
  practitioners: { id: string; name: string }[]
  workingHours: WorkingRange[]
  slotIntervalMinutes: number
  onDone: () => void
}) {
  const isClinic = isPatientCategory(category)
  const { singular: bookingSingular, plural: bookingPlural } = bookingTerminology(category)
  const [customerId, setCustomerId] = useState(initialCustomerId)
  const [newCustomerMode, setNewCustomerMode] = useState(false)
  const [newCustomerName, setNewCustomerName] = useState('')
  const [newCustomerPhone, setNewCustomerPhone] = useState('')
  const [serviceId, setServiceId] = useState('')
  const [cnas, setCnas] = useState(false)
  const cnasEligible = category === 'CLINICA' && cnasOptions && cnasOptions.serviceIds.includes(serviceId)
  const [practitionerId, setPractitionerId] = useState(practitioners.length === 1 ? practitioners[0].id : '')
  const [slotDate, setSlotDate] = useState(() => {
    const d = new Date()
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  })
  const [daySlots, setDaySlots] = useState<{ time: string; available: boolean }[]>([])
  const [selectedSlot, setSelectedSlot] = useState('')
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [frequency, setFrequency] = useState<'NONE' | 'WEEKLY' | 'BIWEEKLY' | 'MONTHLY'>('NONE')
  const [untilDate, setUntilDate] = useState('')

  useEffect(() => {
    if (!serviceId || !slotDate || (isMultiPractitioner && !practitionerId)) {
      setDaySlots([])
      return
    }
    setLoadingSlots(true)
    setSelectedSlot('')
    fetchWithTimeout(
      `/api/business/practitioner-availability?serviceId=${serviceId}&date=${slotDate}${practitionerId ? `&practitionerId=${practitionerId}` : ''}`
    )
      .then((res) => res.json())
      .then((data) => setDaySlots(data.allSlots ?? []))
      .catch(() => setDaySlots([]))
      .finally(() => setLoadingSlots(false))
  }, [isMultiPractitioner, serviceId, practitionerId, slotDate])

  async function submit() {
    const hasCustomer = newCustomerMode ? !!newCustomerName.trim() && newCustomerPhone.trim().length >= 6 : !!customerId
    const hasDateInfo = !!selectedSlot

    if (!hasCustomer || !serviceId || !hasDateInfo) {
      setError(
        newCustomerMode
          ? 'Completează numele, telefonul, serviciul și data.'
          : isMultiPractitioner
            ? `Completează ${isClinic ? 'pacient' : 'client'}, serviciu, persoană și oră.`
            : `Completează ${isClinic ? 'pacient' : 'client'}, serviciu și dată.`
      )
      return
    }
    if (isMultiPractitioner && !practitionerId) {
      setError('Alege persoana.')
      return
    }
    if (frequency !== 'NONE' && !untilDate) {
      setError('Alege data până la care se repetă programarea.')
      return
    }

    const service = services.find((s) => s.id === serviceId)
    const start = new Date(selectedSlot)
    const end = new Date(start.getTime() + (service?.durationMin ?? 30) * 60000)

    if (start < new Date()) {
      setError(`Nu poți crea o ${bookingSingular} într-un interval din trecut.`)
      return
    }

    if (!isMultiPractitioner) {
      const overlapsBlocked = blockedSlots.some((b) => start < new Date(b.endAt) && new Date(b.startAt) < end)
      if (overlapsBlocked) {
        setError(`Intervalul ales e blocat pentru ${bookingPlural} — modifică-l direct din calendar dacă e nevoie.`)
        return
      }
    }

    setSaving(true)
    setError('')

    try {
      const res = await fetchWithTimeout('/api/business/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(newCustomerMode
            ? { customerName: newCustomerName.trim(), customerPhone: newCustomerPhone.trim() }
            : { customerId }),
          serviceId,
          ...(cnasEligible && cnas ? { cnas: true } : {}),
          practitionerId: isMultiPractitioner ? practitionerId : undefined,
          startAt: start.toISOString(),
          endAt: end.toISOString(),
          recurrence: frequency === 'NONE' ? undefined : { frequency, untilDate },
        }),
      }, frequency === 'NONE' ? 20_000 : 90_000)

      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        setError(data.error ?? 'A apărut o eroare. Verifică datele.')
        return
      }

      if (frequency !== 'NONE') {
        const data = await res.json()
        alert(`${data.count} programări recurente au fost create și confirmate.`)
      }
      onDone()
    } catch {
      setError('Conexiune eșuată. Încearcă din nou.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="mb-5 max-w-2xl">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="text-sm text-gray-500">{isClinic ? 'Pacient' : 'Client'}</label>
            <button
              type="button"
              onClick={() => { setNewCustomerMode((v) => !v); setCnas(false) }}
              className="text-xs text-[var(--accent)] font-medium"
            >
              {newCustomerMode ? `← Alege ${isClinic ? 'pacient' : 'client'} existent` : `+ ${isClinic ? 'Pacient' : 'Client'} nou`}
            </button>
          </div>
          {newCustomerMode ? (
            <div className="flex flex-col gap-2">
              <Input placeholder={isClinic ? 'Nume pacient' : 'Nume client'} value={newCustomerName} onChange={(e) => setNewCustomerName(e.target.value)} />
              <Input
                placeholder="Telefon"
                type="tel"
                inputMode="tel"
                value={newCustomerPhone}
                onChange={(e) => setNewCustomerPhone(e.target.value)}
              />
            </div>
          ) : (
            <select value={customerId} onChange={(e) => { setCustomerId(e.target.value); setCnas(false) }} className="input-field w-full">
              <option value="">{isClinic ? 'Alege pacient' : 'Alege client'}</option>
              {customers.map((c) => (
                <option translate="no" key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <div>
          <label className="text-sm text-gray-500 block mb-1.5">Serviciu</label>
          <select value={serviceId} onChange={(e) => { setServiceId(e.target.value); setCnas(false) }} className="input-field w-full">
            <option value="">Alege serviciu</option>
            {services.map((s) => (
              <option translate="no" key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {cnasEligible && <div className="mb-3">
        <CnasBookingChoice checked={cnas} onChange={setCnas} recurring={frequency !== 'NONE'} referral={cnasOptions.referralServiceIds.includes(serviceId)} />
      </div>}

      {isMultiPractitioner ? (
        <div className="mb-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
            {practitioners.length > 1 && (
              <div>
                <label className="text-sm text-gray-500 block mb-1.5">Persoana</label>
                <select value={practitionerId} onChange={(e) => setPractitionerId(e.target.value)} className="input-field w-full">
                  <option value="">Alege persoana</option>
                  {practitioners.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {practitioners.length === 0 && (
              <p className="text-sm text-amber-600 sm:col-span-2">
                Nicio persoană activă — adaugă una din{' '}
                <Link href="/dashboard/medici" className="underline">
                  {practitionerLabel(category).plural}
                </Link>{' '}
                ca să poți programa.
              </p>
            )}
            <div>
              <label className="text-sm text-gray-500 block mb-1.5">Data</label>
              <input
                type="date"
                value={slotDate}
                onChange={(e) => setSlotDate(e.target.value)}
                min={(() => {
                  const d = new Date()
                  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
                })()}
                className="input-field w-full"
              />
            </div>
          </div>

          {practitionerId && serviceId && (
            <div>
              <label className="text-sm text-gray-500 block mb-2">
                Oră disponibilă {services.find((s) => s.id === serviceId)?.durationMin ? `(pas de ${services.find((s) => s.id === serviceId)?.durationMin} min, după durata serviciului)` : ''}
              </label>
              {loadingSlots ? (
                <p className="text-sm text-gray-400">Se încarcă orele...</p>
              ) : daySlots.length === 0 ? (
                <p className="text-sm text-gray-500">Niciun program setat pentru această persoană în ziua aleasă.</p>
              ) : (
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {daySlots.filter((slot) => slot.available).map((slot) => {
                    const time = new Date(slot.time).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Bucharest' })
                    if (!slot.available) {
                      return (
                        <span key={slot.time} className="py-2 rounded-lg text-center text-sm text-gray-300 border border-[var(--border-soft)] line-through select-none">
                          {time}
                        </span>
                      )
                    }
                    const active = selectedSlot === slot.time
                    return (
                      <button
                        key={slot.time}
                        type="button"
                        onClick={() => setSelectedSlot(slot.time)}
                        className="min-h-11 rounded-lg border py-2 text-center text-sm font-medium transition"
                        style={active ? { background: 'var(--accent)', color: 'white', borderColor: 'var(--accent)' } : {}}
                      >
                        {time}
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="mb-3">
          <label className="text-sm text-gray-500 block mb-1.5">Data</label>
          <input type="date" value={slotDate} onChange={(e) => setSlotDate(e.target.value)} min={new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0,10)} className="input-field w-full max-w-xs" />
          {serviceId && <div className="mt-3"><label className="text-sm text-gray-500 block mb-2">Ore disponibile</label>{loadingSlots ? <p className="text-sm text-gray-400">Se încarcă orele...</p> : daySlots.filter(s=>s.available).length === 0 ? <p className="text-sm text-gray-500">Nu mai sunt ore disponibile în această zi.</p> : <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">{daySlots.filter(s=>s.available).map(slot=>{const time=new Date(slot.time).toLocaleTimeString('ro-RO',{hour:'2-digit',minute:'2-digit',hour12:false,timeZone:'Europe/Bucharest'});const active=selectedSlot===slot.time;return <button key={slot.time} type="button" onClick={()=>setSelectedSlot(slot.time)} className="min-h-11 rounded-lg border py-2 text-sm font-medium" style={active?{background:'var(--accent)',color:'white',borderColor:'var(--accent)'}:{}}>{time}</button>})}</div>}</div>}
        </div>
      )}

      <div className="mb-4 rounded-xl border border-[var(--border-soft)] p-3">
        <label htmlFor="booking-frequency" className="mb-2 block text-sm font-medium">Repetare</label>
        <select id="booking-frequency" value={frequency} onChange={(event) => { setFrequency(event.target.value as typeof frequency); setUntilDate('') }} className="input-field w-full max-w-xs">
          <option value="NONE">O singură dată</option>
          <option value="WEEKLY">Săptămânal, în aceeași zi și la aceeași oră</option>
          <option value="BIWEEKLY">La 2 săptămâni</option>
          <option value="MONTHLY">Lunar, în aceeași zi a lunii</option>
        </select>
        {frequency !== 'NONE' && <div className="mt-3">
          <label htmlFor="booking-until-date" className="mb-1 block text-sm text-gray-600">Repetă până la data (inclusiv)</label>
          <input id="booking-until-date" type="date" min={slotDate} value={untilDate} onChange={(event) => setUntilDate(event.target.value)} className="input-field w-full max-w-xs" />
          <p className="mt-2 text-xs text-gray-500">Se creează cel mult 53 de programări, pe maximum un an. Dacă o dată este ocupată sau în afara programului, nu se creează nimic. În lunile fără ziua aleasă, se folosește ultima zi a lunii.</p>
        </div>}
      </div>

      {error && <p role="alert" className="text-sm text-red-600 mb-2">{error}</p>}

      <Button variant="secondary" className="min-h-11 w-full sm:w-auto" onClick={submit} disabled={saving}>
        {saving ? 'Se salvează...' : `Salvează ${bookingSingular}a`}
      </Button>
    </Card>
  )
}
