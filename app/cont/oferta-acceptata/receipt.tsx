'use client'

import Link from 'next/link'
import { useInterfaceLanguage } from '@/lib/interface-language'
import type { SignupReceipt } from '@/lib/signup-acceptance'

type ReceiptData = Pick<SignupReceipt, 'businessId' | 'businessName' | 'ownerEmail' | 'offer' | 'termsText' | 'statement' | 'checksum' | 'source'> & { acceptedAt: string }

export default function Receipt({ data, invalid }: { data: ReceiptData | null; invalid?: boolean }) {
  const { english } = useInterfaceLanguage()
  const title = english ? 'Signup confirmation' : 'Confirmarea înscrierii'
  const labels = english
    ? ['Business', 'Account email', 'Accepted on', 'Channel', 'Business ID']
    : ['Afacere', 'Email titular', 'Data acceptării', 'Canal', 'ID afacere']
  const values = data ? [
    data.businessName, data.ownerEmail,
    new Intl.DateTimeFormat(english ? 'en-GB' : 'ro-RO', { timeZone: 'Europe/Bucharest', dateStyle: 'long', timeStyle: 'medium' }).format(new Date(data.acceptedAt)) + ' (Europe/Bucharest)',
    data.source === 'DIRECT' ? (english ? 'Direct signup' : 'Înscriere directă') : (english ? 'Invitation' : 'Invitație'),
    data.businessId,
  ] : []
  const exportText = () => {
    if (!data) return
    const text = [
      title + ' · BookEasy', labels.map((label, index) => label + ' · ' + values[index]).join('\n'),
      data.offer.text, data.statement, data.termsText, 'SHA-256 · ' + data.checksum,
    ].join('\n\n')
    const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'BookEasy-' + data.acceptedAt.slice(0,10) + '.txt'
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 10000)
  }
  return <main className="ui-safe-inline ui-stack mx-auto max-w-3xl py-8 text-sm leading-relaxed [overflow-wrap:anywhere] print:block print:py-0 print:text-black" translate="no">
    <header className="flex flex-wrap items-center justify-between gap-4">
      <h1 className="ui-page-title">BookEasy · {title}</h1>
      {data && <div className="flex flex-wrap gap-2 print:hidden">
        <button className="btn-primary" onClick={exportText}>{english ? 'Save text' : 'Salvează textul'}</button>
        <button className="btn-secondary" onClick={() => window.print()}>{english ? 'Print / PDF' : 'Tipărește / PDF'}</button>
      </div>}
    </header>
    {!data ? <p role="status">{invalid
      ? english ? 'The receipt could not be verified. Please contact support.' : 'Confirmarea nu a putut fi verificată. Contactează echipa de suport.'
      : english ? 'No signup receipt is available for this account.' : 'Pentru acest cont nu există o confirmare arhivată a înscrierii.'}</p>
    : <>
      <dl className="divide-y divide-[var(--border-soft)]">
        {labels.map((label,index) => <div key={label} className="grid gap-1 py-2 sm:grid-cols-[10rem_1fr]"><dt className="ui-muted">{label}</dt><dd className="font-medium">{values[index]}</dd></div>)}
      </dl>
      <section className="space-y-3 print:my-5" lang={data.offer.locale}>
        <h2 className="ui-section-title">{english ? 'Original offer at signup' : 'Oferta inițială de la înscriere'}</h2>
        <p>{data.offer.text}</p>
        <p className="whitespace-pre-line">{data.statement}</p>
      </section>
      <article lang="ro" className="whitespace-pre-line border-t border-[var(--border-soft)] py-5">{data.termsText}</article>
      <p className="ui-muted text-xs">SHA-256 · {data.checksum}</p>
    </>}
    <Link href="/dashboard" className="inline-flex min-h-11 items-center underline print:hidden">{english ? 'Back to BookEasy' : 'Înapoi în BookEasy'}</Link>
  </main>
}
