'use client'

import { useState } from 'react'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import { maxBackupBytes, maxBackupMiB, parseProspectBackup, prospectingEndpoint } from './prospecting-data'
import type { ImportBatch } from './prospecting-data'

type ImportProgress = { fileName: string; batches: ImportBatch[]; next: number; records: number }

export default function ProspectingImport({ onImported }: { onImported: () => void }) {
  const [backup, setBackup] = useState<ImportProgress | null>(null)
  const [loading, setLoading] = useState(false)
  const [importing, setImporting] = useState(false)
  const [error, setError] = useState('')

  async function readBackup(file: File) {
    setBackup(null)
    setError('')
    setLoading(true)
    try {
      if (file.size > maxBackupBytes) throw new Error(`Fișierul JSON poate avea maximum ${maxBackupMiB} MiB.`)
      const batches = parseProspectBackup(await file.text())
      if (!batches.length) throw new Error('Copia JSON nu conține firme.')
      setBackup({ fileName: file.name, batches, next: 0, records: 0 })
    } catch (cause) {
      setError(cause instanceof Error && !(cause instanceof SyntaxError) ? cause.message : 'Fișierul nu conține un JSON valid.')
    } finally {
      setLoading(false)
    }
  }

  async function runImport() {
    if (!backup || importing) return
    let progress = backup
    const start = progress.next
    setError('')
    setImporting(true)
    try {
      for (const batch of backup.batches.slice(start)) {
        const response = await fetchWithTimeout(prospectingEndpoint + '/import', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: batch.body,
        }, 60000)
        if (!response.ok) {
          const result = await response.json().catch(() => null)
          throw new Error(result?.error || 'Lotul nu a putut fi confirmat.')
        }
        progress = { ...progress, next: progress.next + 1, records: progress.records + batch.records }
        setBackup(progress)
      }
    } catch (cause) {
      setError(cause instanceof Error && cause.name !== 'AbortError' ? cause.message : 'Conexiunea a expirat. Poți continua de la ultimul lot confirmat.')
    } finally {
      if (progress.next > start) onImported()
      setImporting(false)
    }
  }

  return (
    <details className="rounded-xl border border-[var(--border-soft)] p-3">
      <summary className="cursor-pointer text-sm font-semibold">Importă o copie JSON</summary>
      <div className="mt-3 space-y-3">
        <label className="block text-sm">
          Copie Căutare Firme Locale v1
          <input type="file" accept=".json,application/json" className="mt-1 block w-full min-w-0 text-sm" disabled={importing || loading} onChange={event => {
            const file = event.target.files?.[0]
            if (file) void readBackup(file)
            event.target.value = ''
          }} />
        </label>
        {loading && <p role="status" className="text-sm text-gray-600">Se verifică fișierul...</p>}
        {backup && <>
          <p role="status" className="break-words text-sm text-gray-600">
            {backup.fileName} · {backup.next}/{backup.batches.length} loturi confirmate · {backup.records} înregistrări procesate
          </p>
          {backup.next < backup.batches.length && <button type="button" className="btn-primary min-h-11 text-sm" disabled={importing} onClick={() => void runImport()}>
            {importing ? 'Se importă...' : error ? 'Reia importul' : 'Importă firmele'}
          </button>}
        </>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </div>
    </details>
  )
}
