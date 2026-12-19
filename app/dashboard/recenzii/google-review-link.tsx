'use client'

import { useState } from 'react'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { Copy, ExternalLink } from 'lucide-react'

// Lets the owner save the Google review link and copy a ready message for
// clients. Real Google reviews are a trust signal for search and AI answers.
export default function GoogleReviewLink({ initialUrl, canEdit, businessName }: { initialUrl: string | null; canEdit: boolean; businessName: string }) {
  const [url, setUrl] = useState(initialUrl)
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)
  const request = `Mulțumim că ai venit la ${businessName}! Dacă ți-a plăcut, ne ajută mult o recenzie pe Google: ${url ?? ''}`

  async function save(next: string) {
    setSaving(true)
    setMessage(null)
    try {
      const res = await fetchWithTimeout('/api/business/google-review-link', { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ value: next }) })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) { setMessage(data.error ?? 'Nu am putut salva linkul.'); return }
      setUrl(data.reviewUrl ?? null)
      setValue('')
      setMessage(data.reviewUrl ? 'Linkul a fost salvat. Apare și pe pagina ta publică.' : 'Linkul a fost șters.')
    } catch {
      setMessage('Conexiune eșuată. Încearcă din nou.')
    } finally {
      setSaving(false)
    }
  }

  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); setMessage('Copiat.') } catch { setMessage('Copiază manual textul de mai sus.') }
  }

  return (
    <section aria-labelledby="google-review-link" className="mb-6 rounded-2xl border border-[var(--border-soft)] bg-white p-4 sm:p-5">
      <h2 id="google-review-link" className="font-semibold">Cere recenzii pe Google</h2>
      <p className="mt-1 text-sm text-gray-600">Recenziile reale pe Google te ajută să apari mai sus în căutări și în răspunsurile asistenților AI. Trimite linkul clienților după vizită.</p>
      {url ? <>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a href={url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 break-all text-sm font-medium text-[var(--brand-teal-dark)] hover:underline">{url} <ExternalLink size={14} aria-hidden="true" /></a>
          <button type="button" onClick={() => copy(url)} className="btn-secondary inline-flex min-h-11 items-center gap-1.5 text-sm"><Copy size={14} aria-hidden="true" />Copiază linkul</button>
        </div>
        <p className="mt-3 rounded-xl bg-gray-50 p-3 text-sm text-gray-700">{request}</p>
        <button type="button" onClick={() => copy(request)} className="btn-secondary mt-2 inline-flex min-h-11 items-center gap-1.5 text-sm"><Copy size={14} aria-hidden="true" />Copiază mesajul pentru clienți</button>
      </> : <p className="mt-3 text-sm text-gray-600">Încă nu ai salvat linkul de recenzii Google.</p>}
      {canEdit && <div className="mt-4">
        <label htmlFor="google-place" className="text-sm font-medium">{url ? 'Schimbă linkul' : 'Adaugă linkul'}: Place ID sau link Google care conține „placeid”</label>
        <div className="mt-1 flex flex-wrap gap-2">
          <input id="google-place" value={value} onChange={(event) => setValue(event.target.value)} placeholder="ChIJ… sau https://search.google.com/local/writereview?placeid=…" className="input min-h-11 min-w-0 flex-1" />
          <button type="button" disabled={saving || !value.trim()} onClick={() => save(value)} className="btn-primary min-h-11 px-4 text-sm disabled:opacity-50">{saving ? 'Se salvează…' : 'Salvează'}</button>
          {url && <button type="button" disabled={saving} onClick={() => save('')} className="min-h-11 px-3 text-sm text-red-700">Șterge</button>}
        </div>
        <p className="mt-1 text-xs text-gray-500">Place ID-ul afacerii îl găsești cu „Place ID Finder” de la Google sau în linkul de recenzii din Google Business Profile.</p>
      </div>}
      {message && <p role="status" className="mt-2 text-sm text-gray-600">{message}</p>}
    </section>
  )
}
