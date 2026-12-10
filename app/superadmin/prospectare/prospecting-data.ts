import type { ProspectFilters, ProspectLead } from '@/lib/prospectare-data'
export type { ProspectFilters, ProspectLead } from '@/lib/prospectare-data'

export const prospectStatuses = {
  'de-verificat': 'De verificat',
  potrivita: 'Potrivită',
  nerelevanta: 'Nerelevantă',
} as const

export type ProspectStatus = ProspectLead['status']
export type ContactFilter = ProspectFilters['contacts']
export type ProspectList = { leads: ProspectLead[]; total: number; page: number; pageSize: number }

export const prospectingEndpoint = '/api/superadmin/prospectare'

export function prospectingParams(filters: ProspectFilters) {
  return new URLSearchParams({
    q: filters.q,
    contacts: filters.contacts,
    status: filters.status,
    page: String(filters.page),
  })
}

export function safeHttpUrl(value: string | null) {
  if (!value) return null
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null
    return url
  } catch {
    return null
  }
}

export function facebookAboutUrl(facebook: URL) {
  const url = new URL(facebook.href)
  if (url.hostname !== 'facebook.com' && !url.hostname.endsWith('.facebook.com')) return null
  if (url.pathname === '/profile.php') {
    url.searchParams.set('sk', 'about')
  } else {
    url.pathname = url.pathname.replace(/\/$/, '') + '/about'
  }
  return url.href
}

export function contactLines(value: string) {
  return value.split(/[\n;,|]+/).map(line => line.trim()).filter(Boolean)
}

export function contactChanged(previous: string[], next: string[]) {
  return previous.length !== next.length || previous.some((value, index) => value !== next[index])
}

export const maxBackupMiB = 256
export const maxBackupBytes = maxBackupMiB * 1024 * 1024
const maxImportBatchBytes = 1024 * 1024
const maxImportBatchRecords = 250
const importPrefix = '{"leads":['
const importSuffix = ']}'

export type ImportBatch = { body: string; records: number }

export function parseProspectBackup(text: string): ImportBatch[] {
  const parsed = JSON.parse(text.replace(/^\uFEFF/, ''))
  if (parsed?.schemaVersion !== 1 || parsed.app !== 'CautareFirmeLocale' || !Array.isArray(parsed.leads)) {
    throw new Error('Alege o copie JSON validă, în formatul Căutare Firme Locale v1.')
  }
  if (parsed.leads.length > 5000) throw new Error('Copia JSON poate conține cel mult 5.000 de firme.')
  if (parsed.leads.some((lead: unknown) => !lead || typeof lead !== 'object' || Array.isArray(lead))) {
    throw new Error('Copia JSON conține o înregistrare invalidă.')
  }

  const encoder = new TextEncoder()
  const envelopeBytes = encoder.encode(importPrefix + importSuffix).byteLength
  const batches: ImportBatch[] = []
  let items: string[] = []
  let bytes = envelopeBytes

  function finishBatch() {
    batches.push({ body: importPrefix + items.join(',') + importSuffix, records: items.length })
    items = []
    bytes = envelopeBytes
  }

  for (const lead of parsed.leads) {
    const item = JSON.stringify(lead)
    const itemBytes = encoder.encode(item).byteLength
    if (itemBytes + envelopeBytes > maxImportBatchBytes) throw new Error('O firmă din copie depășește limita de 1 MiB per cerere.')
    if (items.length >= maxImportBatchRecords || bytes + itemBytes + (items.length ? 1 : 0) > maxImportBatchBytes) finishBatch()
    bytes += itemBytes + (items.length ? 1 : 0)
    items.push(item)
  }
  if (items.length) finishBatch()
  return batches
}
