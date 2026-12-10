'use client'

import { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { fetchWithTimeout } from '@/lib/fetch-with-timeout'
import ProspectingSearch from './prospecting-search'
import ProspectingImport from './prospecting-import'
import ProspectLeadEditor from './prospect-lead-editor'
import type { LeadFields } from './prospect-lead-editor'
import { facebookAboutUrl, prospectingEndpoint, prospectingParams, prospectStatuses, safeHttpUrl } from './prospecting-data'
import type { ContactFilter, ProspectFilters, ProspectLead, ProspectList, ProspectStatus } from './prospecting-data'

const initialFilters: ProspectFilters = { q: '', contacts: 'all', status: 'all', page: 1 }
const contactFilters: Record<ContactFilter, string> = {
  all: 'Toate firmele',
  phone: 'Cu telefon',
  email: 'Cu e-mail',
  both: 'Cu telefon și e-mail',
  missing: 'Cu date lipsă',
  none: 'Fără contacte',
}
const tableColumns = 'lg:grid-cols-[minmax(0,1.4fr)_minmax(0,.8fr)_minmax(0,1fr)_minmax(0,.9fr)_minmax(7rem,.6fr)]'
const sourceNames = new Map([
  ['facebook', 'Facebook'],
  ['google', 'Google'],
  ['ads', 'Biblioteca de reclame Meta'],
  ['manual', 'Adăugare manuală'],
])
const dateFormat = new Intl.DateTimeFormat('ro-RO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Bucharest' })

function CaptureDate({ value }: { value: string }) {
  const date = new Date(value)
  if (!value || Number.isNaN(date.valueOf())) return '—'
  return <time dateTime={value}>{dateFormat.format(date)}</time>
}

function Contacts({ label, items }: { label: string; items: string[] }) {
  return (
    <div role="cell" className="min-w-0">
      <p className="mb-1 text-xs font-medium text-gray-600 lg:hidden">{label}</p>
      {items.length > 0 ? <ul className="space-y-1">
        {items.map(item => <li key={item} className="break-words text-sm">{item}</li>)}
      </ul> : <p className="text-sm text-gray-500">Negăsit</p>}
    </div>
  )
}

function FirmLinks({ lead }: { lead: ProspectLead }) {
  const facebook = safeHttpUrl(lead.facebookUrl)
  const about = facebook && facebookAboutUrl(facebook)
  const website = safeHttpUrl(lead.website)
  return (
    <div className="mt-1 flex flex-wrap gap-x-3 text-xs">
      {facebook && <a className="inline-flex min-h-11 items-center text-[var(--accent-hover)] underline" href={facebook.href} target="_blank" rel="noopener noreferrer">Facebook</a>}
      {about && <a className="inline-flex min-h-11 items-center text-[var(--accent-hover)] underline" href={about} target="_blank" rel="noopener noreferrer">Despre / Contact</a>}
      {website && <a className="inline-flex min-h-11 items-center text-[var(--accent-hover)] underline" href={website.href} target="_blank" rel="noopener noreferrer">Website</a>}
    </div>
  )
}

function FirmDetails({ lead }: { lead: ProspectLead }) {
  return (
    <details className="text-xs text-gray-600">
      <summary className="min-h-11 cursor-pointer py-3 font-medium text-[var(--accent-hover)]">Surse, capturi și notițe</summary>
      <div className="space-y-2 break-words">
        <p>Adăugată la <CaptureDate value={lead.addedAt} /></p>
        <p>Ultima captură <CaptureDate value={lead.lastSeenAt} /></p>
        {lead.note && <p className="whitespace-pre-wrap">{lead.note}</p>}
        {lead.evidenceText && <p className="whitespace-pre-wrap">{lead.evidenceText}</p>}
        {lead.sources.length > 0 && <ul className="space-y-2">
          {lead.sources.map((source, index) => {
            const href = safeHttpUrl(source.url)
            const label = sourceNames.get(source.source) ?? source.source
            return <li key={index} className="rounded-lg bg-[var(--accent-soft)] p-2">
              {href ? <a className="inline-flex min-h-11 items-center font-medium text-[var(--accent-hover)] underline" href={href.href} target="_blank" rel="noopener noreferrer">{label}</a> : <strong>{label}</strong>}
              <p><CaptureDate value={source.capturedAt} /></p>
              {(source.query || source.city || source.category) && <p>{[source.query, source.city, source.category].filter(Boolean).join(' · ')}</p>}
            </li>
          })}
        </ul>}
      </div>
    </details>
  )
}

function LeadRow({ lead, busy, onEdit, onDelete }: {
  lead: ProspectLead; busy: boolean; onEdit: () => void; onDelete: () => void
}) {
  return (
    <div role="row" className={`ui-list-item grid gap-3 sm:grid-cols-2 ${tableColumns}`}>
      <div role="cell" className="min-w-0 sm:col-span-2 lg:col-span-1">
        <p className="break-words font-semibold">{lead.name}</p>
        <FirmLinks lead={lead} />
        <FirmDetails lead={lead} />
      </div>
      <Contacts label="Telefoane" items={lead.phones} />
      <Contacts label="E-mailuri" items={lead.emails} />
      <div role="cell" className="min-w-0 space-y-1 break-words text-xs text-gray-600">
        <p className="text-sm font-medium text-[var(--foreground)]">{prospectStatuses[lead.status]}</p>
        <p>Localitate confirmată · {lead.confirmedCity || 'De verificat'}</p>
        {lead.cityQuery && <p>Localitate căutată · {lead.cityQuery}</p>}
        {lead.categoryQuery && <p>Categorie · {lead.categoryQuery}</p>}
      </div>
      <div role="cell" className="flex flex-wrap content-start items-center gap-1">
        <button type="button" className="btn-secondary min-h-11 text-sm" disabled={busy} onClick={onEdit} aria-label={`Editează ${lead.name}`}>Editează</button>
        <button type="button" className="min-h-11 px-2 text-sm text-red-700 underline" disabled={busy} onClick={onDelete} aria-label={`Șterge ${lead.name}`}>Șterge</button>
      </div>
    </div>
  )
}

async function requestMutation(path: string, method: 'POST' | 'PATCH' | 'DELETE', body: LeadFields | (LeadFields & { version: number }) | { version: number }) {
  const response = await fetchWithTimeout(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!response.ok) {
    const result = await response.json().catch(() => null)
    if (typeof result?.error === 'string') throw new Error(result.error)
    if (response.status === 409) throw new Error('Fișa a fost modificată între timp. Verifică lista actualizată.')
    throw new Error('Operațiunea nu a putut fi finalizată.')
  }
}

export default function ProspectingClient() {
  const [filters, setFilters] = useState<ProspectFilters>(initialFilters)
  const [search, setSearch] = useState('')
  const [result, setResult] = useState<ProspectList | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [operationError, setOperationError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0)
  const [edit, setEdit] = useState<{ lead: ProspectLead | null } | null>(null)
  const [saving, setSaving] = useState(false)
  const [editorError, setEditorError] = useState('')

  const params = prospectingParams(filters).toString()
  const exportFilters = prospectingParams({ ...filters, q: search.trim() })
  exportFilters.delete('page')
  exportFilters.set('format', 'csv')
  const refresh = useCallback(() => setRevision(value => value + 1), [])

  useEffect(() => {
    window.addEventListener('bookeasy:prospectare-imported', refresh)
    return () => window.removeEventListener('bookeasy:prospectare-imported', refresh)
  }, [refresh])

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const q = search.trim()
      setFilters(current => current.q === q ? current : { ...current, q, page: 1 })
    }, 250)
    return () => window.clearTimeout(timer)
  }, [search])

  useEffect(() => {
    const abort = new AbortController()
    setLoading(true)
    setLoadError('')
    setResult(null)
    async function load() {
      try {
        const response = await fetchWithTimeout(prospectingEndpoint + '?' + params, { signal: abort.signal, cache: 'no-store' })
        if (!response.ok) {
          const denied = response.status === 401 || response.status === 403
          throw new Error(denied ? 'Lista firmelor este disponibilă în Super Admin.' : 'Lista firmelor nu a putut fi încărcată.')
        }
        const data = await response.json() as ProspectList
        if (!abort.signal.aborted) setResult(data)
      } catch (cause) {
        if (!abort.signal.aborted) setLoadError(cause instanceof Error && cause.name !== 'AbortError' ? cause.message : 'Conexiunea a expirat. Reîncearcă.')
      } finally {
        if (!abort.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => abort.abort()
  }, [params, revision])

  function openEditor(lead: ProspectLead | null) {
    setNotice('')
    setOperationError('')
    setEditorError('')
    setEdit({ lead })
  }

  async function saveLead(fields: LeadFields) {
    setSaving(true)
    setEditorError('')
    try {
      const lead = edit?.lead
      if (lead) await requestMutation(prospectingEndpoint + '/' + encodeURIComponent(lead.id), 'PATCH', { ...fields, version: lead.version })
      else await requestMutation(prospectingEndpoint, 'POST', fields)
      setEdit(null)
      setNotice('Firma a fost salvată.')
    } catch (cause) {
      setEditorError(cause instanceof Error ? cause.message : 'Firma nu a putut fi salvată.')
    } finally {
      refresh()
      setSaving(false)
    }
  }

  async function deleteLead(lead: ProspectLead) {
    if (!window.confirm(`Ștergi firma „${lead.name}” din lista de prospectare?`)) return
    setSaving(true)
    setOperationError('')
    setNotice('')
    try {
      await requestMutation(prospectingEndpoint + '/' + encodeURIComponent(lead.id), 'DELETE', { version: lead.version })
      setNotice('Firma a fost ștearsă din listă.')
      if (result?.leads.length === 1 && filters.page > 1) setFilters(current => ({ ...current, page: current.page - 1 }))
    } catch (cause) {
      setOperationError(cause instanceof Error ? cause.message : 'Firma nu a putut fi ștearsă.')
    } finally {
      refresh()
      setSaving(false)
    }
  }

  const lastPage = result ? Math.max(1, Math.ceil(result.total / result.pageSize)) : 1

  return (
    <div className="ui-stack">
      <ProspectingSearch />

      <Card className="ui-stack">
        <div className="ui-page-header">
          <h2 className="ui-section-title">Lista de firme</h2>
          <button type="button" className="btn-primary min-h-11 text-sm" disabled={saving} onClick={() => openEditor(null)}>Adaugă manual</button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="min-w-0 text-sm">Caută în listă
            <Input type="search" className="mt-1" maxLength={240} placeholder="Nume, contact, localitate sau notițe" value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <label className="min-w-0 text-sm">Date de contact
            <select className="input-field mt-1 w-full" value={filters.contacts} onChange={event => setFilters({ ...filters, contacts: event.target.value as ContactFilter, page: 1 })}>
              {Object.entries(contactFilters).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
          <label className="min-w-0 text-sm">Stare
            <select className="input-field mt-1 w-full" value={filters.status} onChange={event => setFilters({ ...filters, status: event.target.value as ProspectStatus | 'all', page: 1 })}>
              <option value="all">Toate stările</option>
              {Object.entries(prospectStatuses).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        </div>

        {notice && <p className="ui-feedback" data-tone="success" role="status">{notice}</p>}
        {operationError && <p className="ui-feedback" data-tone="error" role="alert">{operationError}</p>}
        {loading && <p className="text-sm text-gray-600" role="status">Se încarcă lista firmelor...</p>}
        {loadError && <div className="space-y-2">
          <p className="ui-feedback" data-tone="error" role="alert">{loadError}</p>
          <button type="button" className="btn-secondary min-h-11 text-sm" onClick={refresh}>Reîncarcă lista</button>
        </div>}
        {result && result.leads.length === 0 && <p className="text-sm text-gray-600">Nu există firme pentru filtrele alese.</p>}
        {result && result.leads.length > 0 && (
          <div role="table" aria-label="Firme de prospectat" className="space-y-2">
            <div role="row" className={`sr-only gap-3 px-3 text-xs font-semibold text-gray-600 lg:not-sr-only lg:grid ${tableColumns}`}>
              {['Firmă', 'Telefoane', 'E-mailuri', 'Localitate și stare', 'Acțiuni'].map(label => <div key={label} role="columnheader">{label}</div>)}
            </div>
            <div role="rowgroup" className="ui-list">
              {result.leads.map(lead => <LeadRow key={lead.id} lead={lead} busy={saving} onEdit={() => openEditor(lead)} onDelete={() => void deleteLead(lead)} />)}
            </div>
          </div>
        )}
        {result && result.total > 0 && <nav aria-label="Paginarea firmelor" className="flex flex-wrap items-center justify-between gap-2 text-sm text-gray-600">
          <span>{result.total} firme · Pagina {result.page} din {lastPage}</span>
          <div className="flex gap-2">
            <button type="button" className="btn-secondary min-h-11" disabled={result.page <= 1} onClick={() => setFilters({ ...filters, page: result.page - 1 })}>Înapoi</button>
            <button type="button" className="btn-secondary min-h-11" disabled={result.page >= lastPage} onClick={() => setFilters({ ...filters, page: result.page + 1 })}>Înainte</button>
          </div>
        </nav>}

        <div className="ui-cluster">
          <a href={prospectingEndpoint + '/export?' + exportFilters} className="btn-secondary inline-flex min-h-11 items-center text-sm">Exportă CSV filtrat</a>
          <a href={prospectingEndpoint + '/export?format=json'} className="btn-secondary inline-flex min-h-11 items-center text-sm">Descarcă lista completă JSON</a>
        </div>
        <ProspectingImport onImported={refresh} />
      </Card>

      <Card className="ui-stack">
        <h2 className="ui-section-title">Captură cu extensia Chrome</h2>
        <p className="text-sm text-gray-600">Deschide un rezultat sau pagina publică a firmei și pornește captura din extensie. Revino în Prospectare firme și apasă „Importă în BookEasy”. Verifică firmele și datele de contact înainte de a le folosi.</p>
        <a href={prospectingEndpoint + '/extensie'} className="btn-secondary inline-flex min-h-11 items-center text-sm">Descarcă extensia Chrome</a>
        <details className="text-sm text-gray-600">
          <summary className="cursor-pointer font-medium">Instalare în Chrome</summary>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Dezarhivează fișierul într-un dosar stabil.</li>
            <li>Deschide chrome://extensions și activează modul pentru dezvoltatori.</li>
            <li>Alege „Încarcă extensia neîmpachetată”, apoi dosarul care conține manifest.json.</li>
          </ol>
        </details>
      </Card>

      {edit && <ProspectLeadEditor lead={edit.lead} busy={saving} error={editorError} onClose={() => setEdit(null)} onSave={saveLead} />}
    </div>
  )
}
