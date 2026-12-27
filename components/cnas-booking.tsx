import Link from 'next/link'
import { requestLabels, type CnasConfigFields } from '@/lib/cnas-types'

export type CnasBookingOptions = Pick<CnasConfigFields, 'serviceIds' | 'referralServiceIds'> | null

export function CnasBookingChoice({ checked, onChange, referral, recurring = false }: {
  checked: boolean
  onChange: (value: boolean) => void
  referral: boolean
  recurring?: boolean
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-xl bg-[var(--accent-soft)] p-3 text-sm">
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-[var(--accent)]" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="font-semibold">{recurring ? 'Cerere CNAS pentru fiecare programare din serie' : 'Cerere CNAS'}</span>
        {checked && <span className="mt-1 block text-xs leading-5">
          {referral && 'Verifică biletul de trimitere. '}
          Cererea se verifică separat în clinică. Decontarea nu este confirmată automat.
        </span>}
      </span>
    </label>
  )
}

export function CnasBookingLink({ bookingId, status }: { bookingId: string; status: string }) {
  const label = requestLabels[status as keyof typeof requestLabels] ?? requestLabels.REQUESTED
  return (
    <Link href={`/dashboard/cnas?booking=${encodeURIComponent(bookingId)}`} prefetch={false}
      className="block w-fit py-1 text-xs font-semibold text-[var(--accent)] underline underline-offset-2 print:hidden">
      CNAS · {label} →
    </Link>
  )
}
