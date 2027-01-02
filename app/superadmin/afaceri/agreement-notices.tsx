'use client'

import Link from 'next/link'
import { useInterfaceLanguage } from '@/lib/interface-language'

type NoticeProps = {
  pending: boolean
  outdated: boolean
  override: boolean
  canReview: boolean
}

export function DashboardAgreementNotice({ pending, outdated, override, canReview }: NoticeProps) {
  const { english } = useInterfaceLanguage()
  const message = override
    ? english
      ? 'New bookings are allowed by exception. Your data processing agreement still needs validation.'
      : 'Programările noi sunt permise prin excepție. Acordul GDPR trebuie în continuare validat.'
    : pending
      ? english
        ? 'New bookings are paused until BookEasy countersigns the data processing agreement.'
        : 'Programările noi sunt oprite până la contrasemnarea acordului GDPR de către BookEasy.'
      : english
        ? 'New bookings are paused until the data processing agreement is validated. Existing bookings remain accessible.'
        : 'Programările noi sunt oprite până la validarea acordului GDPR. Cele existente rămân accesibile.'

  return <div translate="no" role="status" className="mx-3 my-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950 sm:mx-6">
    <span className="min-w-0 flex-1 basis-80 break-words">
      {outdated ? <>
        {english ? 'The previous agreement lists Vercel. ' : 'Acordul anterior menționează Vercel. '}
        {pending ? (english ? 'The new agreement awaits BookEasy’s countersignature. ' : 'Noul acord așteaptă contrasemnarea BookEasy. ')
          : canReview ? (english
            ? 'Review and sign the updated agreement for Cloudflare in Settings → Contracts. '
            : 'În Setări → Contracte, verifică și semnează acordul actualizat pentru Cloudflare. ')
          : (english ? 'The owner can sign the updated agreement for Cloudflare. ' : 'Titularul poate semna acordul actualizat pentru Cloudflare. ')}
        {english ? 'Send objections to ' : 'Pentru obiecții, scrie la '}<a href="mailto:contact@bookeasy.ro" className="underline">contact@bookeasy.ro</a>.
      </> : message}
    </span>
    {canReview && <Link className="font-semibold underline" href="/dashboard/setari#acord-gdpr">
      {english ? 'Review agreement' : 'Verifică acordul'}
    </Link>}
  </div>
}

export function ExceptionLabel() {
  const { english } = useInterfaceLanguage()
  return <span translate="no">{english ? 'DPA · booking exception active' : 'DPA · excepție de rezervare activă'}</span>
}

export function CloudflareNoticeRead({ at }: { at: string }) {
  const { english } = useInterfaceLanguage()
  return <span translate="no">
    {english ? 'Cloudflare notice read on ' : 'Informare Cloudflare citită la '}
    <time dateTime={at}>{new Date(at).toLocaleDateString(english ? 'en-GB' : 'ro-RO', { timeZone: 'Europe/Bucharest' })}</time>
    {english ? ' · previous agreement' : ' · acord anterior'}
  </span>
}
