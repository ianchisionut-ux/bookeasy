import { NextResponse } from 'next/server'
import type { z } from 'zod'
import { MAX_IMPORT_BYTES, prospectFilterSchema, type ProspectLead } from './prospectare-data'
import { ProspectError } from './prospectare-store'

export const privateHeaders = { 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' }

export function prospectJson(body: unknown, status = 200) {
  return NextResponse.json(body, { status, headers: privateHeaders })
}

export function prospectApiError(error: unknown) {
  if (error instanceof ProspectError) return prospectJson({ error: error.message }, error.status)
  console.error('[prospectare] Operația nu a putut fi finalizată')
  return prospectJson({ error: 'Operația nu a putut fi finalizată. Reîncearcă.' }, 503)
}

export function parseProspectPayload<T extends z.ZodTypeAny>(schema: T, input: unknown): z.infer<T> {
  const parsed = schema.safeParse(input)
  if (parsed.success) return parsed.data
  const issue = parsed.error.issues[0]
  const entry = issue?.path[0] === 'leads' && typeof issue.path[1] === 'number' ? `Firma ${issue.path[1] + 1}: ` : ''
  throw new ProspectError(`${entry}${issue?.message ?? 'Datele sunt invalide.'}`, 400)
}

export async function readProspectJson(request: Request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? '')) {
    throw new ProspectError('Trimite datele în format JSON.', 415)
  }
  if (Number(request.headers.get('content-length')) > MAX_IMPORT_BYTES) {
    throw new ProspectError('Fișierul este prea mare. Limita pe lot este de 2 MiB.', 413)
  }
  const reader = request.body?.getReader()
  if (!reader) throw new ProspectError('Cererea nu conține date.', 400)
  const decoder = new TextDecoder('utf-8', { fatal: true })
  const parts: string[] = []
  let bytes = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > MAX_IMPORT_BYTES) {
        void reader.cancel().catch(() => {})
        throw new ProspectError('Fișierul este prea mare. Limita pe lot este de 2 MiB.', 413)
      }
      parts.push(decoder.decode(value, { stream: true }))
    }
    parts.push(decoder.decode())
    return JSON.parse(parts.join('')) as unknown
  } catch (error) {
    if (error instanceof ProspectError) throw error
    throw new ProspectError('Fișierul nu conține JSON valid în format UTF-8.', 400)
  } finally {
    reader.releaseLock()
  }
}

export function prospectFilters(params: URLSearchParams) {
  return parseProspectPayload(prospectFilterSchema, {
    q: params.get('q') ?? undefined,
    contacts: params.get('contacts') || undefined,
    status: params.get('status') || undefined,
    page: params.get('page') || undefined,
  })
}

function csvCell(value: string) {
  const safe = /^[\t\r\n]|^\s*[=+\-@]/u.test(value) ? `'${value}` : value
  return `"${safe.replaceAll('"', '""')}"`
}

export async function* prospectCsv(leads: AsyncIterable<ProspectLead>) {
  const columns = [
    'Nume', 'Link Facebook', 'Telefoane', 'E-mailuri', 'Website', 'Localitate căutată',
    'Localitate confirmată', 'Domeniu', 'Stare', 'Notițe', 'Prima captură', 'Ultima captură',
    'Surse', 'Text vizibil la colectare',
  ]
  yield `\uFEFF${columns.map(csvCell).join(';')}\r\n`
  for await (const lead of leads) {
    const row = [
      lead.name, lead.facebookUrl ?? '', lead.phones.join(' | '), lead.emails.join(' | '),
      lead.website, lead.cityQuery, lead.confirmedCity, lead.categoryQuery, lead.status, lead.note,
      lead.addedAt, lead.lastSeenAt, lead.sources.map(source => source.url || source.source).join(' | '), lead.evidenceText,
    ]
    yield `${row.map(csvCell).join(';')}\r\n`
  }
}

export async function* prospectBackup(leads: AsyncIterable<ProspectLead>) {
  const metadata = JSON.stringify({
    schemaVersion: 1, app: 'CautareFirmeLocale', exportedAt: new Date().toISOString(),
    settings: null, progress: {},
  })
  yield `${metadata.slice(0, -1)},"leads":[`
  let separator = ''
  for await (const lead of leads) {
    yield separator + JSON.stringify(lead)
    separator = ','
  }
  yield ']}'
}

export function prospectExportStream(parts: AsyncIterable<string>) {
  const iterator = parts[Symbol.asyncIterator]()
  const encoder = new TextEncoder()
  let cancelled = false
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      try {
        const next = await iterator.next()
        if (cancelled) return
        if (next.done) controller.close()
        else controller.enqueue(encoder.encode(next.value))
      } catch {
        if (cancelled) return
        console.error('[prospectare] Exportul s-a întrerupt.')
        controller.error(new Error('Exportul firmelor s-a întrerupt.'))
      }
    },
    async cancel() {
      cancelled = true
      await iterator.return?.()
    },
  })
}
