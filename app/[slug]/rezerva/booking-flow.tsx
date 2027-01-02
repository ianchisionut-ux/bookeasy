'use client'

import { useState, useEffect, useMemo, useRef, useCallback } from 'react'
import Link from 'next/link'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { hasFunctionalConsent, readCookieConsent } from '@/lib/cookie-consent'
import { trackBookingConversion } from '@/lib/analytics-conversion'
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock3, ShieldCheck, UserRound } from 'lucide-react'
import { bookingTerminology, isAppointmentCategory, offerLabel, practitionerLabel, type BusinessCategory } from '@/lib/business-categories'
import type { ClientArrival } from '@/lib/client-arrival'
import ArrivalOptIn from '@/components/arrival-opt-in'
import { bookingDateKey, bucharestDateKey, nextBucharestBookingDays } from '@/lib/public-booking-dates'

type Service = {
  id: string
  resourceId?: string | null
  name: string
  durationMin: number | null
  price: number | null
}

type DaySlot = { time: string; available: boolean }
type Practitioner = { id: string; name: string; specialization: string | null }

const STORAGE_KEY = 'bookeasy_customer_info'

export default function BookingFlow({
  businessId,
  businessSlug,
  reschedule,
  confirmPrivateTransfer = false,
  category,
  isMultiPractitioner,
  services,
  cnasOptions,
  accentColor,
  accentSoftColor,
  initialServiceId,
  initialSlot,
  variant = 'page',
}: {
  businessId: string
  businessSlug: string
  reschedule?: { bookingId: string; token: string }
  confirmPrivateTransfer?: boolean
  category: BusinessCategory
  isMultiPractitioner: boolean
  services: Service[]
  cnasOptions?: { serviceIds: string[]; referralServiceIds: string[] } | null
  accentColor: string
  accentSoftColor: string
  // A time picked on a Descoperă card: the form opens on that day with it selected.
  initialServiceId?: string
  initialSlot?: string
  // 'panel' is the narrow column on the business page.
  variant?: 'page' | 'panel'
}) {
  const panel = variant === 'panel'
  const isAppointment = isAppointmentCategory(category)
  const isVenue = category === 'EVENT_VENUE'
  const staff = practitionerLabel(category)
  const offer = offerLabel(category)
  const booking = bookingTerminology(category)
  const bookingDefinite = category === 'FITNESS' ? 'ședința' : category === 'CURSURI' ? 'înscrierea' : booking.singular === 'rezervare' ? 'rezervarea' : 'programarea'
  const bookingGenitive = category === 'FITNESS' ? 'ședinței' : category === 'CURSURI' ? 'înscrierii' : booking.singular === 'rezervare' ? 'rezervării' : 'programării'
  const days = useMemo(() => nextBucharestBookingDays(30), [])
  const initialDay = useMemo(() => {
    if (!initialSlot || Number.isNaN(Date.parse(initialSlot))) return days[0]
    const key = bucharestDateKey(new Date(initialSlot))
    return days.find((day) => bookingDateKey(day) === key) ?? days[0]
  }, [days, initialSlot])
  const pendingSlotRef = useRef<string | null>(initialSlot ?? null)
  const [slotTaken, setSlotTaken] = useState(false)

  const [service, setService] = useState<Service | null>(services.find((item) => item.id === initialServiceId) ?? services[0] ?? null)
  const [requestCnas, setRequestCnas] = useState<boolean | null>(reschedule ? null : false)
  const coverage = category === 'CLINICA' ? cnasOptions : null
  const canChooseCnas = Boolean(service && coverage?.serviceIds.includes(service.id))
  const cnas = canChooseCnas && requestCnas === true
  const privateTransfer = category === 'CLINICA' && !!reschedule && confirmPrivateTransfer && !canChooseCnas
  const needsCoverageChoice = privateTransfer ? requestCnas !== false : canChooseCnas && requestCnas === null
  const requiresReferral = Boolean(cnas && service && coverage?.referralServiceIds.includes(service.id))
  const [practitioners, setPractitioners] = useState<Practitioner[]>([])
  const [practitionerServiceId, setPractitionerServiceId] = useState<string | null>(null)
  const [availabilityError, setAvailabilityError] = useState(false)
  const [rescheduleExpired, setRescheduleExpired] = useState(false)
  const [retryAvailability, setRetryAvailability] = useState(0)
  const [retryPractitioners, setRetryPractitioners] = useState(0)
  const [practitionerId, setPractitionerId] = useState<string | null>(null)
  const practitionerRequired = isMultiPractitioner && (!practitionerId || practitionerServiceId !== service?.id)
  const [selectedDate, setSelectedDate] = useState<Date>(initialDay)
  const [daySlots, setDaySlots] = useState<DaySlot[]>([])
  const [selectedSlot, setSelectedSlot] = useState<string | null>(null)
  const [venueDurationHours, setVenueDurationHours] = useState(1)
  const [loadingSlots, setLoadingSlots] = useState(false)
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState<{ service: Service; slot: string | null; cnas: boolean; requiresReferral: boolean } | null>(null)
  const [arrival, setArrival] = useState<ClientArrival | null>(null)
  const [walletUrl, setWalletUrl] = useState<string | null>(null)
  const daysScrollRef = useRef<HTMLDivElement>(null)

  function scrollDays(direction: 'left' | 'right') {
    daysScrollRef.current?.scrollBy({ left: direction === 'left' ? -220 : 220, behavior: 'smooth' })
  }

  const selectService = useCallback((next: Service) => {
    if (service?.id !== next.id) setRequestCnas(reschedule ? null : false)
    setService(next)
  }, [service?.id, reschedule])

  // The service cards on the business page pick the offer in this panel.
  useEffect(() => {
    const onSelect = (event: Event) => {
      const next = services.find((item) => item.id === (event as CustomEvent<string>).detail)
      if (next) selectService(next)
    }
    window.addEventListener('bookeasy-select-service', onSelect)
    return () => window.removeEventListener('bookeasy-select-service', onSelect)
  }, [services, selectService])

  useEffect(() => {
    if (!hasFunctionalConsent()) return
    try {
      const saved = localStorage.getItem(STORAGE_KEY)
      if (saved) {
        const { name: savedName, phone: savedPhone } = JSON.parse(saved)
        setName(savedName ?? '')
        setPhone(savedPhone ?? '')
      }
    } catch {
      // localStorage indisponibil (mod privat etc.) — pornim de la câmpuri goale
    }
  }, [])

  // când businessul are mai multe persoane, la schimbarea serviciului reîncărcăm lista
  // de persoane eligibile pentru acel serviciu
  useEffect(() => {
    if (!isMultiPractitioner || !service) return
    const controller = new AbortController()
    setPractitioners([])
    setPractitionerId(null)
    setPractitionerServiceId(null)
    setAvailabilityError(false)
    fetchWithTimeout(`/api/public/practitioners?businessId=${businessId}&serviceId=${service.id}`, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error('practitioner_request_failed')
        return res.json()
      })
      .then((data) => {
        if (controller.signal.aborted) return
        const list: Practitioner[] = data.practitioners ?? []
        setPractitioners(list)
        setPractitionerId(list[0]?.id ?? null)
        setPractitionerServiceId(service.id)
      })
      .catch(() => { if (!controller.signal.aborted) setAvailabilityError(true) })
    return () => controller.abort()
  }, [service, isMultiPractitioner, businessId, retryPractitioners])

  useEffect(() => {
    if ((!isAppointment && !isVenue) || !service) return
    // așteptăm explicit ca lista de persoane să se termine de încărcat, altfel cererea
    // de ore ar cădea greșit pe programul general, nu pe cel al persoanei alese
    setDaySlots([])
    setSelectedSlot(null)
    setError('')
    if (practitionerRequired) {
      setLoadingSlots(false)
      return
    }
    const controller = new AbortController()
    setLoadingSlots(true)
    setAvailabilityError(false)
    setRescheduleExpired(false)

    const practitionerParam = isAppointment && isMultiPractitioner && practitionerId ? `&practitionerId=${practitionerId}` : ''
    const venueParam = isVenue && service.resourceId ? `&resourceId=${service.resourceId}&durationMinutes=${venueDurationHours * 60}` : ''
    fetchWithTimeout(`/api/public/availability?businessId=${businessId}&serviceId=${service.id}&date=${bookingDateKey(selectedDate)}${practitionerParam}${venueParam}`, {
      signal: controller.signal,
      ...(reschedule && {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reschedule),
      }),
    })
      .then((res) => {
        if (reschedule && res.status === 409 && !controller.signal.aborted) {
          setRescheduleExpired(true)
          return { allSlots: [] }
        }
        if (!res.ok) throw new Error('availability_request_failed')
        return res.json()
      })
      .then((data) => {
        if (controller.signal.aborted) return
        const slots: DaySlot[] = data.allSlots ?? []
        setDaySlots(slots)
        const wanted = pendingSlotRef.current
        if (wanted) {
          pendingSlotRef.current = null
          const match = slots.find((slot) => slot.available && new Date(slot.time).getTime() === new Date(wanted).getTime())
          if (match) setSelectedSlot(match.time)
          else setSlotTaken(true)
        }
      })
      .catch(() => { if (!controller.signal.aborted) setAvailabilityError(true) })
      .finally(() => { if (!controller.signal.aborted) setLoadingSlots(false) })
    return () => controller.abort()
  }, [service, selectedDate, businessId, isAppointment, isVenue, isMultiPractitioner, practitionerId, practitionerRequired, venueDurationHours, retryAvailability, reschedule])

  async function submitBooking() {
    if (practitionerRequired || rescheduleExpired) return
    if (!service) {
      setError('Alege un serviciu.')
      return
    }
    if (needsCoverageChoice) {
      setError(privateTransfer ? 'Confirmă reprogramarea în regim privat sau alege alt serviciu.' : 'Alege tipul programării pentru noul interval.')
      return
    }
    if ((isAppointment || isVenue) && !daySlots.some(slot => slot.available && slot.time === selectedSlot)) {
      setError('Alege o oră disponibilă.')
      return
    }
    if (!name.trim() || !/^\d{7,15}$/.test(phone.replace(/[^\d]/g, ''))) {
      setError('Completează numele și un număr de telefon valid.')
      return
    }

    setSubmitting(true)
    setError('')

    if (hasFunctionalConsent()) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify({ name, phone }))
      } catch {
        // ignorăm dacă localStorage nu e disponibil
      }
    }

    const startAt = isAppointment || isVenue ? selectedSlot! : `${bookingDateKey(selectedDate)}T00:00:00.000Z`

    try {
      const res = await fetchWithTimeout('/api/public/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessId,
          serviceId: service.id,
          ...(cnas || (reschedule && (privateTransfer || canChooseCnas)) ? { cnas } : {}),
          practitionerId: isMultiPractitioner ? practitionerId ?? undefined : undefined,
          resourceId: isVenue ? service.resourceId : undefined,
          durationMinutes: isVenue ? venueDurationHours * 60 : undefined,
          startAt,
          customerName: name,
          customerPhone: phone,
          googleAnalyticsConsent: readCookieConsent()?.googleAnalytics === true,
          reschedule,
        }),
      })
      const data = await res.json()

      if (!res.ok) {
        setError(data.error ?? 'A apărut o eroare. Te rugăm încearcă din nou.')
        return
      }

      if (data.arrival?.token && data.bookingId && (isAppointment || isVenue)) {
        setArrival({ bookingId: data.bookingId, token: data.arrival.token, startAt: data.arrival.startAt })
      }
      setWalletUrl(typeof data.walletUrl === 'string' ? data.walletUrl : null)
      setDone({ service, slot: selectedSlot, cnas, requiresReferral })
      if (!reschedule) void trackBookingConversion(category)
    } catch {
      setError('Conexiune eșuată. Încearcă din nou.')
    } finally {
      setSubmitting(false)
    }
  }

  if (done) {
    return (
      <div className="py-10 text-center">
        <div className="mx-auto mb-5 grid size-16 place-items-center rounded-[20px] text-[var(--brand-ink)]" style={{ background: accentSoftColor }}><Check size={28} /></div>
        <h2 className="text-2xl font-bold tracking-tight">{reschedule ? 'Reprogramare înregistrată!' : category === 'FITNESS' ? 'Ședință înregistrată!' : category === 'CURSURI' ? 'Înscriere înregistrată!' : booking.singular === 'rezervare' ? 'Rezervare înregistrată!' : 'Programare înregistrată!'}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm ui-muted">{reschedule ? 'Noua oră a fost rezervată, iar intervalul vechi a fost eliberat.' : 'Afacerea vede cererea ta în BookEasy și te poate contacta la numărul indicat.'}</p>
        {done.slot && (
          <div className="mx-auto mt-5 max-w-sm break-words rounded-xl border border-[var(--border-soft)] bg-[var(--surface-muted)] p-4 text-sm leading-6">
            <p className="font-semibold">{done.service.name}</p>
            <time dateTime={done.slot}>{new Date(done.slot).toLocaleString('ro-RO', {
              dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Bucharest',
            })}</time>
          </div>
        )}
        {done.cnas && (
          <p className="mx-auto mt-4 max-w-md rounded-xl bg-teal-50 p-3 text-sm text-teal-900">
            Solicitarea CNAS a fost trimisă clinicii. Decontarea urmează să fie verificată.
            {done.requiresReferral && ' Adu biletul de trimitere la consultație.'}
          </p>
        )}
        {walletUrl && <a href={walletUrl} target="_blank" rel="noopener noreferrer" className="btn-primary mx-auto mt-5 inline-flex min-h-11 items-center justify-center">Adaugă rezervarea în Google Wallet</a>}
        {arrival && <ArrivalOptIn arrival={arrival} />}
        <div className="public-flow-actions mt-6">{panel
          ? <button type="button" className="btn-secondary" onClick={() => { setDone(null); setRequestCnas(false); setSelectedSlot(null); setArrival(null); setWalletUrl(null); setRetryAvailability((value) => value + 1) }}>Fă încă o {booking.singular}</button>
          : <a href={`/${businessSlug}`} className="btn-secondary">Înapoi la pagina afacerii</a>}</div>
      </div>
    )
  }

  if (services.length === 0) {
    return <div role="status" className="rounded-2xl bg-[var(--surface-muted)] p-5"><h2 className="font-semibold">{booking.heading} online nu sunt disponibile momentan.</h2><p className="mt-2 text-sm ui-muted">Revino mai târziu sau contactează direct afacerea pentru detalii.</p><div className="public-flow-actions mt-4"><a href={`/${businessSlug}`} className="btn-secondary">Înapoi la pagina afacerii</a></div></div>
  }

  return (
    <div className="flex min-w-0 max-w-full flex-col gap-6 sm:gap-8">
      <div>
        <h2 className="text-xl font-bold tracking-tight sm:text-2xl">Alege detaliile {bookingGenitive}</h2>
        <ol className="mt-4 grid min-w-0 grid-cols-3 gap-1.5 sm:gap-2">
          {[
            { label: offer.heading, icon: CalendarDays, complete: !!service },
            { label: 'Data și ora', icon: Clock3, complete: !!selectedSlot },
            { label: 'Datele tale', icon: UserRound, complete: !!name.trim() && phone.trim().length >= 6 },
          ].map(({ label, icon: Icon, complete }) => (
            <li
              key={label}
              className="flex min-w-0 flex-col items-center justify-center gap-1.5 rounded-lg px-1 py-2.5 text-center text-[11px] font-semibold sm:flex-row sm:gap-2 sm:text-xs"
              style={{
                background: complete ? accentSoftColor : 'var(--surface-muted)',
                color: complete ? 'var(--brand-ink)' : 'var(--foreground-muted)',
              }}
            >
              {complete ? <Check size={16} aria-label="Completat" /> : <Icon size={16} aria-hidden />}
              <span className="max-w-full truncate">{label}</span>
            </li>
          ))}
        </ol>
      </div>
      {/* Alege serviciul */}
      <div>
        <h2 className="font-semibold mb-3">Alege din {offer.plural}</h2>
        <div className={'grid min-w-0 grid-cols-1 gap-2' + (panel ? '' : ' sm:grid-cols-2')}>
          {services.map((s) => {
            const active = service?.id === s.id
            const offersCnas = coverage?.serviceIds.includes(s.id)
            const showPrice = offersCnas ? s.price !== null : Boolean(s.price)
            return (
              <button
                key={s.id}
                aria-pressed={active}
                onClick={() => selectService(s)}
                className={'relative min-w-0 max-w-full rounded-xl border p-3 pr-10 text-left transition-colors hover:bg-[var(--surface-muted)] sm:p-4 sm:pr-10' + (panel ? '' : ' sm:min-h-[82px]')}
                style={{
                  borderColor: active ? accentColor : 'var(--border-soft)',
                  background: active ? accentSoftColor : 'white',
                }}
              >
                <p className="break-words text-sm font-semibold sm:text-base">{s.name}</p>
                <p className="text-sm ui-muted mt-0.5">
                  {isAppointment && s.durationMin ? `${s.durationMin} min` : ''}
                  {isAppointment && s.durationMin && showPrice ? ' · ' : ''}
                  {showPrice ? `${s.price} lei` : ''}
                  {offersCnas && showPrice ? ' (tarif privat)' : ''}
                </p>
                {offersCnas && <p className="mt-1 text-xs font-medium text-teal-800">CNAS la cerere</p>}
                {active && <span className="absolute right-3 top-3 grid size-5 place-items-center rounded-full bg-[var(--brand-ink)] text-white"><Check size={12} /></span>}
              </button>
            )
          })}
          {services.length === 0 && <p className="text-sm ui-muted">Momentan nu există {offer.plural} disponibile.</p>}
        </div>
      </div>

      {privateTransfer && (
        <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
          <p>Acest serviciu poate fi reprogramat online doar în regim privat. Pentru decontare, contactează clinica înainte de a confirma.</p>
          <label className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
            <input type="checkbox" className="size-4 shrink-0" style={{ accentColor }} disabled={submitting}
              checked={requestCnas === false} onChange={event => { setRequestCnas(event.target.checked ? false : null); setError('') }} />
            Confirm reprogramarea în regim privat
          </label>
        </div>
      )}
      {canChooseCnas && (
        <fieldset className="min-w-0" disabled={submitting}>
          <legend className="mb-2 font-semibold">{reschedule ? 'Alege din nou tipul programării' : 'Tipul programării'}</legend>
          <div className="grid grid-cols-2 gap-2">
            {[false, true].map((throughCnas) => (
              <label key={String(throughCnas)}
                className="flex min-h-11 cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium"
                style={requestCnas === throughCnas ? { borderColor: accentColor, background: accentSoftColor } : { borderColor: 'var(--border-soft)' }}
              >
                <input type="radio" name="booking-coverage" style={{ accentColor }} checked={requestCnas === throughCnas}
                  onChange={() => { setRequestCnas(throughCnas); setError('') }} />
                {throughCnas ? 'Prin CNAS' : 'Regim privat'}
              </label>
            ))}
          </div>
          <p aria-live="polite" className="mt-2 text-sm leading-relaxed ui-muted">
            {cnas ? <>Clinica verifică dacă serviciul poate fi decontat. Programarea nu garantează decontarea.
              {requiresReferral && <strong className="block text-gray-800">Adu biletul de trimitere la consultație.</strong>}
            </> : 'Alege „Prin CNAS” dacă dorești să soliciți decontarea.'}
          </p>
        </fieldset>
      )}

      {/* Alege medicul/persoana — doar dacă businessul are mai multe persoane */}
      {isMultiPractitioner && practitioners.length > 0 && (
        <div>
          <h2 className="font-semibold mb-3">Alege {staff.definite}</h2>
          <div className="flex flex-wrap gap-2">
            {practitioners.map((p) => {
              const active = practitionerId === p.id
              return (
                <button
                  key={p.id}
                  aria-pressed={active}
                  onClick={() => setPractitionerId(p.id)}
                  className="min-h-11 min-w-0 max-w-full break-words rounded-xl border px-3.5 py-2 text-left transition"
                  style={{
                    borderColor: active ? accentColor : 'var(--border-soft)',
                    background: active ? accentSoftColor : 'white',
                  }}
                >
                  <p className="text-sm font-medium">{p.name}</p>
                  {p.specialization && <p className="text-xs ui-muted">{p.specialization}</p>}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* Alege data — carusel orizontal de zile */}
      <div>
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-semibold">Alege data</h2>
          <time dateTime={bookingDateKey(selectedDate)} className="ui-muted text-sm font-medium">
            {selectedDate.toLocaleDateString('ro-RO', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}
          </time>
        </div>
        <div className="relative flex items-center gap-1">
          <button
            onClick={() => scrollDays('left')}
            aria-label="Zile anterioare"
            className="hidden size-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-soft)] bg-white hover:bg-[var(--surface-muted)] sm:flex"
          >
            <ChevronLeft size={17} />
          </button>
          <div ref={daysScrollRef} className="min-w-0 flex-1 flex gap-2 overflow-x-auto no-scrollbar pb-1 scroll-smooth">
            {days.map((d) => {
              const active = bookingDateKey(d) === bookingDateKey(selectedDate)
              const dayName = d.toLocaleDateString('ro-RO', { weekday: 'short', timeZone: 'UTC' })
              const dayNum = d.getUTCDate()
              return (
                <button
                  key={d.toISOString()}
                  aria-label={d.toLocaleDateString('ro-RO', { dateStyle: 'full', timeZone: 'UTC' })}
                  aria-pressed={active}
                  onClick={() => setSelectedDate(d)}
                  className="w-14 shrink-0 rounded-xl border py-2.5 text-center transition-colors focus-visible:-outline-offset-2 sm:w-16"
                  style={{
                    borderColor: active ? accentColor : 'var(--border-soft)',
                    background: active ? 'var(--brand-ink)' : 'white',
                    color: active ? 'white' : 'var(--foreground)',
                  }}
                >
                  <p className="text-xs font-medium uppercase" style={{ opacity: active ? 0.9 : 0.76 }}>
                    {dayName.replace('.', '')}
                  </p>
                  <p className="text-lg font-semibold leading-tight">{dayNum}</p>
                </button>
              )
            })}
          </div>
          <button
            onClick={() => scrollDays('right')}
            aria-label="Zile următoare"
            className="hidden size-10 shrink-0 items-center justify-center rounded-lg border border-[var(--border-soft)] bg-white hover:bg-[var(--surface-muted)] sm:flex"
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>

      {isVenue && (
        <div>
          <h2 className="font-semibold mb-3">Durata închirierii</h2>
          <select
            value={venueDurationHours}
            onChange={(event) => setVenueDurationHours(Number(event.target.value))}
            className="input-field w-full"
          >
            {Array.from({ length: 12 }, (_, index) => index + 1).map((hours) => (
              <option key={hours} value={hours}>{hours} {hours === 1 ? 'oră' : 'ore'}</option>
            ))}
          </select>
        </div>
      )}

      {/* Alege ora */}
      {(isAppointment || isVenue) && (
        <div>
          <h2 className="font-semibold mb-3">Alege ora</h2>
          {slotTaken && <p role="status" className="mb-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">Ora aleasă tocmai s-a ocupat. Alege altă oră din listă.</p>}
          {rescheduleExpired ? (
            <p role="alert" className="text-sm text-gray-700">Linkul de reprogramare nu mai este valabil. Contactează direct afacerea.</p>
          ) : availabilityError ? (
            <p role="alert" className="text-sm text-gray-700">Nu am putut încărca disponibilitatea. <button type="button" className="min-h-11 font-semibold text-[var(--accent)] underline" onClick={() => {
              setAvailabilityError(false)
              if (isAppointment && isMultiPractitioner && practitionerServiceId !== service?.id) {
                setRetryPractitioners(value => value + 1)
              } else {
                setRetryAvailability(value => value + 1)
              }
            }}>Încearcă din nou</button></p>
          ) : loadingSlots || (isAppointment && isMultiPractitioner && practitionerServiceId !== service?.id) ? (
            <p role="status" className="text-sm ui-muted">Se încarcă orele...</p>
          ) : practitionerRequired ? (
            <p role="status" className="text-sm ui-muted">Momentan nimeni din echipă nu este disponibil pentru acest serviciu. Alege alt serviciu sau contactează afacerea.</p>
          ) : !daySlots.some(slot => slot.available) ? (
            <p className="text-sm ui-muted">Nicio oră disponibilă în această zi. Alege altă dată.</p>
          ) : (
            <div className={'grid gap-2 ' + (panel ? 'grid-cols-3 sm:grid-cols-4 lg:grid-cols-3' : 'grid-cols-3 sm:grid-cols-4')}>
              {daySlots.map((slot) => {
                const time = new Date(slot.time).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Europe/Bucharest' })
                const active = selectedSlot === slot.time
                if (!slot.available) {
                  return (
                    <span
                      key={slot.time}
                      className="py-2.5 rounded-lg text-center text-sm tabular-nums ui-muted bg-[var(--surface-muted)] border border-[var(--border-soft)] line-through select-none"
                    >
                      {time}
                    </span>
                  )
                }
                return (
                  <button
                    key={slot.time}
                    aria-pressed={active}
                    onClick={() => { setSelectedSlot(slot.time); setSlotTaken(false) }}
                    className="min-h-11 rounded-lg border py-2.5 text-center text-sm font-semibold tabular-nums transition-colors"
                    style={{
                      borderColor: active ? accentColor : 'var(--border-soft)',
                      background: active ? 'var(--brand-ink)' : 'white',
                      color: active ? 'white' : 'var(--foreground)',
                    }}
                  >
                    {time}
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}

      {/* Detaliile tale */}
      <div>
        {reschedule && !rescheduleExpired && <p className="mb-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-900">Programarea actuală rămâne valabilă până când confirmi o nouă oră aici.</p>}
        <h2 className="font-semibold mb-3">Detaliile tale</h2>
        <div className={'grid gap-3' + (panel ? '' : ' sm:grid-cols-2')}>
          <label className="ui-form-field">
            <span className="ui-form-label">Numele tău</span>
            <Input aria-label="Numele tău" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </label>
          <label className="ui-form-field">
            <span className="ui-form-label">Telefon</span>
            <Input aria-label="Telefon" type="tel" inputMode="tel" autoComplete="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
          </label>
        </div>
        <p className="ui-muted mt-2.5 flex items-start gap-1.5 text-xs leading-relaxed"><ShieldCheck size={15} className="mt-0.5 shrink-0" /> Afacerea te poate contacta la numărul introdus.</p>
      </div>

      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

      <div className="border-t border-[var(--border-soft)] pt-5">
        {service && selectedSlot && <p className="mb-2 break-words text-center text-xs ui-muted">{service.name} · {new Date(selectedSlot).toLocaleString('ro-RO', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' })}</p>}
        {(canChooseCnas || privateTransfer) && !needsCoverageChoice && <p className="mb-2 text-center text-sm font-medium">{cnas ? 'Solicit decontare prin CNAS' : 'Programare în regim privat'}</p>}
        <p className="mb-3 text-center text-xs leading-relaxed ui-muted">
          Serviciul este prestat de afacerea aleasă. Consultă <Link href="/legal/termeni#rezervari-clienti" target="_blank" rel="noopener noreferrer" className="underline">regulile rezervării</Link> și <Link href="/legal/confidentialitate" target="_blank" rel="noopener noreferrer" className="underline">politica de confidențialitate</Link>.
        </p>
        <Button
          onClick={submitBooking}
          disabled={submitting || practitionerRequired || rescheduleExpired}
          className="block min-h-11 w-full min-w-0 whitespace-normal px-4 py-3 text-sm sm:py-3.5 sm:text-base"
        >
          {submitting ? 'Se trimite...' : `Confirmă ${bookingDefinite}`}
        </Button>
      </div>
    </div>
  )
}
