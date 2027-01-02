'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { HOSTING_NOTICE, HOSTING_NOTICE_VERSION } from '@/lib/dpa-hosting-notice'
import { useInterfaceLanguage } from '@/lib/interface-language'

export function HostingNotice({ contractId, readAt }: { contractId: string; readAt: string | null }) {
  const { english } = useInterfaceLanguage()
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(false)
  const [saved, setSaved] = useState(false)
  async function markAsRead() {
    setSaving(true)
    setError(false)
    try {
      const response = await fetch('/api/business/contracts/hosting-notice', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contractId, version: HOSTING_NOTICE_VERSION, read: true }),
      })
      if (!response.ok || !(await response.json()).success) throw new Error()
      setSaved(true)
      router.refresh()
    } catch { setError(true) } finally { setSaving(false) }
  }
  return <section className="mt-4 rounded-xl border border-[var(--border-soft)] bg-slate-50 p-4 text-sm leading-6" translate="no">
    <h4 className="font-semibold">{english ? 'Hosting change to Cloudflare' : 'Schimbarea găzduirii la Cloudflare'}</h4>
    <p className="my-2">{english ? 'BookEasy moved hosting from Vercel to Cloudflare Workers. Files are stored in Cloudflare R2. Neon hosts the database. You can ask questions or object at contact@bookeasy.ro. Acknowledging this notice only records that you have read it. It does not amend the signed agreement or waive your right to object.' : HOSTING_NOTICE}</p>
    <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
      {readAt || saved
        ? <p role="status" className="font-semibold text-teal-800">{english ? 'Notice read' : 'Informare citită'}{readAt && ' · ' + new Date(readAt).toLocaleString(english ? 'en-GB' : 'ro-RO', { timeZone:'Europe/Bucharest' })}</p>
        : <button type="button" className="btn-secondary" disabled={saving} onClick={markAsRead}>
          {saving ? '…' : english ? 'I have read this notice' : 'Am citit informarea'}
        </button>}
      <a className="font-medium underline" href="mailto:contact@bookeasy.ro?subject=Cloudflare%20DPA">{english ? 'Questions or objections' : 'Întrebări sau obiecții'}</a>
      <a className="font-medium underline" href={`/contracte/${contractId}`} target="_blank" rel="noopener noreferrer">{english ? 'Previous agreement' : 'Acordul anterior'}</a>
    </div>
    {error && <p role="alert" className="text-red-800">{english ? 'Unable to save. Reload the page and try again.' : 'Confirmarea nu a fost salvată. Reîncarcă pagina și încearcă din nou.'}</p>}
  </section>
}
