'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { checkLabel, cnasTime, resultLabels, type CnasCheckInfo } from '@/lib/cnas-types'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'

export default function PatientCnas({ customerId, recordVersion, check }: {
  customerId: string
  recordVersion: string | null
  check: CnasCheckInfo | null
}) {
  const router = useRouter()
  const [refreshing, startTransition] = useTransition()
  const [saving, setSaving] = useState(false)
  const [result, setResult] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const busy = saving || refreshing

  async function save(next: string) {
    if (busy || !next) return
    if (next === 'CLEAR' && !confirm('Ștergi rezultatul ultimei verificări pentru acest pacient?')) return
    setSaving(true)
    setError('')
    setNotice('')
    try {
      const response = await fetchWithTimeout('/api/business/cnas', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'check', customerId, result: next, recordVersion, lastCheck: check?.checkedAt ?? null }),
      })
      if (!response.ok) {
        const data = await response.json().catch(() => ({}))
        setError(data.error ?? 'Rezultatul nu a putut fi salvat.')
        if (response.status === 409) {
          setResult('')
          startTransition(() => router.refresh())
        }
        return
      }
      setResult('')
      setNotice(next === 'CLEAR' ? 'Rezultatul a fost șters.' : 'Verificarea a fost salvată.')
      startTransition(() => router.refresh())
    } catch {
      setError('Conexiune întreruptă. Reîncarcă pagina înainte de a încerca din nou.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="screen-only max-w-2xl space-y-4 text-sm">
      <div>
        <h2 className="text-lg font-semibold">Calitatea de asigurat</h2>
        <p className="mt-1 text-gray-600">Verificare manuală în portalul CNAS. Rezultatul consemnat aici nu garantează decontarea.</p>
      </div>
      <div className="rounded-xl bg-[var(--surface-muted)] p-3" aria-live="polite">
        <p className="font-semibold">{check ? checkLabel(check.result) : 'Fără verificare salvată'}</p>
        {check && <p className="mt-1 text-xs text-gray-600">Înregistrat manual la <time dateTime={check.checkedAt}>{cnasTime(check.checkedAt)}</time> · ora României</p>}
      </div>
      <p>Introdu datele pacientului direct în portal. BookEasy deschide pagina fără să îi trimită CNP-ul.</p>
      <a href="https://siui.casan.ro/asigurati/" target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer"
        className="btn-secondary inline-flex min-h-11 items-center gap-2">
        Deschide portalul CNAS <ExternalLink size={16} aria-hidden />
      </a>
      <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); void save(result) }}>
        <label className="block font-medium">
          Rezultatul verificării
          <select className="input-field mt-1 w-full" value={result} disabled={busy} required
            onChange={(event) => { setResult(event.target.value); setError(''); setNotice('') }}>
            <option value="">Alege rezultatul</option>
            {Object.entries(resultLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <p className="text-xs text-gray-600">Se păstrează doar ultima verificare. Modificarea CNP-ului în fișă șterge rezultatul.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy || !result}>{saving ? 'Se salvează…' : 'Salvează verificarea'}</Button>
          {check && <Button type="button" variant="secondary" disabled={busy} onClick={() => save('CLEAR')}>Șterge rezultatul</Button>}
        </div>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        {notice && <p role="status" className="text-teal-800">{notice}</p>}
      </form>
    </Card>
  )
}
