import { randomUUID } from 'node:crypto'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import {
  MAX_PROSPECTS, createProspectRecord, mergeImportedProspect, patchProspectRecord,
  type ImportedProspect, type ProspectFilters, type ProspectInput, type ProspectLead, type ProspectPatch,
} from './prospectare-data'

const pageSize = 25
const exportPageSize = 128
type ProspectRow = Omit<ProspectLead, 'contactsEdited' | 'addedAt' | 'lastSeenAt'> & {
  phonesEdited: boolean; emailsEdited: boolean; addedAt: Date; lastSeenAt: Date
}

export class ProspectError extends Error {
  constructor(message: string, public readonly status: number) { super(message) }
}

function fromRow({ phonesEdited, emailsEdited, addedAt, lastSeenAt, ...record }: ProspectRow): ProspectLead {
  return {
    ...record,
    contactsEdited: { phones: phonesEdited, emails: emailsEdited },
    addedAt: addedAt.toISOString(),
    lastSeenAt: lastSeenAt.toISOString(),
  }
}

function filtersWhere({ q, contacts, status }: ProspectFilters) {
  const filters: Prisma.Sql[] = []
  if (status !== 'all') filters.push(Prisma.sql`"status" = ${status}`)

  const phone = Prisma.sql`cardinality("phones")`
  const email = Prisma.sql`cardinality("emails")`
  switch (contacts) {
    case 'phone': filters.push(Prisma.sql`${phone} > 0`); break
    case 'email': filters.push(Prisma.sql`${email} > 0`); break
    case 'both': filters.push(Prisma.sql`(${phone} > 0 AND ${email} > 0)`); break
    case 'missing': filters.push(Prisma.sql`(${phone} = 0 OR ${email} = 0)`); break
    case 'none': filters.push(Prisma.sql`(${phone} = 0 AND ${email} = 0)`); break
  }

  if (q) {
    const compactPhone = /^[0-9+().\s-]+$/.test(q) ? q.replace(/\D/g, '') : ''
    const digits = compactPhone.startsWith('0') ? compactPhone.slice(1) : compactPhone
    const byPhone = digits ? Prisma.sql`OR strpos(array_to_string("phones", ' '), ${digits}) > 0` : Prisma.empty
    filters.push(Prisma.sql`(
      strpos(lower(concat_ws(' ', "name", "cityQuery", "confirmedCity", "categoryQuery", "note",
        array_to_string("emails", ' '))), lower(${q})) > 0 ${byPhone}
    )`)
  }
  return filters.length ? Prisma.sql`WHERE ${Prisma.join(filters, ' AND ')}` : Prisma.empty
}

export async function listProspects(filters: ProspectFilters) {
  const where = filtersWhere(filters)
  const [count] = await prisma.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::int AS total FROM "ProspectLead" ${where}`
  const total = count?.total ?? 0
  const page = Math.min(filters.page, Math.max(Math.ceil(total / pageSize), 1))
  const rows = await prisma.$queryRaw<ProspectRow[]>`SELECT * FROM "ProspectLead" ${where}
    ORDER BY "lastSeenAt" DESC, "id" LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`
  return { leads: rows.map(fromRow), total, page, pageSize }
}

export async function exportProspects(filters?: ProspectFilters) {
  const where = filters ? filtersWhere(filters) : Prisma.empty
  // Capture the request-scoped client while the route handler is still running.
  const query = prisma.$queryRaw
  const ids = await query<{ id: string }[]>`SELECT "id" FROM "ProspectLead" ${where}
    ORDER BY "lastSeenAt" DESC, "id" LIMIT ${MAX_PROSPECTS}`
  // Freeze ordering and membership using only ids. Row content is loaded lazily
  // without keeping a transaction or an entire export open in memory.
  return (async function* () {
    for (let offset = 0; offset < ids.length; offset += exportPageSize) {
      const page = ids.slice(offset, offset + exportPageSize).map(row => row.id)
      const rows = await query<ProspectRow[]>`SELECT prospect.*
        FROM jsonb_array_elements_text(${JSON.stringify(page)}::jsonb) WITH ORDINALITY AS page("id", "position")
        JOIN "ProspectLead" AS prospect ON prospect."id" = page."id"::uuid
        ORDER BY page."position"`
      for (const row of rows) yield fromRow(row)
    }
  })()
}

// All prospect writes take this transaction lock before checking row versions, URL
// uniqueness or the global quota. It also covers concurrent imports and manual adds.
function writeTransaction<T>(work: (tx: Prisma.TransactionClient) => Promise<T>) {
  return prisma.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(20261210190000::bigint)`
    return work(tx)
  }, { timeout: 15_000 })
}

async function ensureCapacity(tx: Prisma.TransactionClient, newRecords: number) {
  if (!newRecords) return
  const [row] = await tx.$queryRaw<{ total: number }[]>`SELECT COUNT(*)::int AS total FROM "ProspectLead"`
  if ((row?.total ?? 0) + newRecords > MAX_PROSPECTS) {
    throw new ProspectError('Importul sau adăugarea ar depăși limita de 5.000 de firme.', 409)
  }
}

async function ensureFreeUrl(tx: Prisma.TransactionClient, url: string | null, id: string) {
  if (!url) return
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "ProspectLead"
    WHERE "facebookUrl" = ${url} AND "id" <> ${id}::uuid LIMIT 1`
  if (rows.length) throw new ProspectError('Există deja o firmă cu acest link Facebook.', 409)
}

async function getProspectForEdit(tx: Prisma.TransactionClient, id: string, version: number) {
  const [row] = await tx.$queryRaw<ProspectRow[]>`SELECT * FROM "ProspectLead" WHERE "id" = ${id}::uuid`
  if (!row) throw new ProspectError('Firma nu mai există în listă.', 404)
  if (row.version !== version) throw new ProspectError('Firma a fost actualizată între timp. Reîncarcă lista înainte de a continua.', 409)
  return fromRow(row)
}

async function writeProspects(tx: Prisma.TransactionClient, leads: ProspectLead[]) {
  if (!leads.length) return
  const batch = JSON.stringify(leads.map(({ contactsEdited, ...record }) => ({
    ...record, phonesEdited: contactsEdited.phones, emailsEdited: contactsEdited.emails,
  })))
  await tx.$executeRaw`
    INSERT INTO "ProspectLead" ("id", "version", "name", "facebookUrl", "phones", "emails",
      "phonesEdited", "emailsEdited", "website", "cityQuery", "confirmedCity", "categoryQuery", "status",
      "note", "sources", "evidenceText", "addedAt", "lastSeenAt")
    SELECT * FROM jsonb_to_recordset(${batch}::jsonb) AS entry(
      "id" uuid, "version" int, "name" text, "facebookUrl" text, "phones" text[], "emails" text[],
      "phonesEdited" bool, "emailsEdited" bool, "website" text, "cityQuery" text, "confirmedCity" text,
      "categoryQuery" text, "status" text, "note" text, "sources" jsonb, "evidenceText" text,
      "addedAt" timestamptz, "lastSeenAt" timestamptz)
    ON CONFLICT ("id") DO UPDATE SET
      "version" = excluded."version", "name" = excluded."name", "facebookUrl" = excluded."facebookUrl",
      "phones" = excluded."phones", "emails" = excluded."emails", "phonesEdited" = excluded."phonesEdited",
      "emailsEdited" = excluded."emailsEdited", "website" = excluded."website", "cityQuery" = excluded."cityQuery",
      "confirmedCity" = excluded."confirmedCity", "categoryQuery" = excluded."categoryQuery", "status" = excluded."status",
      "note" = excluded."note", "sources" = excluded."sources", "evidenceText" = excluded."evidenceText",
      "addedAt" = excluded."addedAt", "lastSeenAt" = excluded."lastSeenAt"`
}

export function addProspect(input: ProspectInput) {
  return writeTransaction(async tx => {
    const record = createProspectRecord(input, randomUUID(), new Date().toISOString())
    await ensureCapacity(tx, 1)
    await ensureFreeUrl(tx, record.facebookUrl, record.id)
    await writeProspects(tx, [record])
    return record
  })
}

export function updateProspect(id: string, patch: ProspectPatch) {
  return writeTransaction(async tx => {
    const previous = await getProspectForEdit(tx, id, patch.version)
    const updated = patchProspectRecord(previous, patch)
    if (previous !== updated) {
      if (previous.facebookUrl !== updated.facebookUrl) await ensureFreeUrl(tx, updated.facebookUrl, updated.id)
      await writeProspects(tx, [updated])
    }
    return updated
  })
}

export function deleteProspect(id: string, version: number) {
  return writeTransaction(async tx => {
    await getProspectForEdit(tx, id, version)
    await tx.$executeRaw`DELETE FROM "ProspectLead" WHERE "id" = ${id}::uuid`
  })
}

export function importProspects(incoming: ImportedProspect[]) {
  return writeTransaction(async tx => {
    const urls = incoming.flatMap(lead => lead.facebookUrl ? [lead.facebookUrl] : [])
    const ids = incoming.flatMap(lead => !lead.facebookUrl && lead.importId ? [lead.importId] : [])
    const existing = await tx.$queryRaw<ProspectRow[]>`SELECT * FROM "ProspectLead"
      WHERE "facebookUrl" IN (SELECT jsonb_array_elements_text(${JSON.stringify(urls)}::jsonb))
        OR "id" IN (SELECT jsonb_array_elements_text(${JSON.stringify(ids)}::jsonb)::uuid)`
    const byKey = new Map<string, ProspectLead>()
    for (const row of existing.map(fromRow)) {
      if (row.facebookUrl) byKey.set(row.facebookUrl, row)
      byKey.set(row.id, row)
    }

    const now = new Date().toISOString()
    // Key by the database id if two aliases in a request resolve to the same row.
    const writes = new Map<string, { before?: ProspectLead; after: ProspectLead }>()
    for (const item of incoming) {
      const key = item.facebookUrl ?? item.importId!
      const matched = byKey.get(key)
      const change = matched ? writes.get(matched.id) : undefined
      const previous = change?.after ?? matched
      const after = previous ? mergeImportedProspect(previous, item) : createProspectRecord({
        ...item,
        contactsEdited: { phones: item.contactsEdited?.phones ?? false, emails: item.contactsEdited?.emails ?? false },
      }, item.facebookUrl ? randomUUID() : key, now, item.addedAt, item.lastSeenAt)
      writes.set(after.id, { before: change ? change.before : matched, after })
      byKey.set(key, after)
    }

    const added: ProspectLead[] = []
    const updated: ProspectLead[] = []
    for (const { before, after } of writes.values()) {
      if (!before) added.push(after)
      else if (before !== after) updated.push({ ...after, version: before.version + 1 })
    }
    await ensureCapacity(tx, added.length)
    await writeProspects(tx, [...added, ...updated])
    return {
      received: incoming.length, created: added.length, updated: updated.length,
      unchanged: incoming.length - added.length - updated.length,
    }
  })
}
