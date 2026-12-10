import { z } from 'zod'

export const MAX_PROSPECTS = 5000
export const MAX_IMPORT_RECORDS = 250
export const MAX_IMPORT_BYTES = 2 * 1024 * 1024
export const PROSPECT_STATUSES = ['de-verificat', 'potrivita', 'nerelevanta'] as const
const STATUS = z.enum(PROSPECT_STATUSES)

const facebookOrigin = 'https://www.facebook.com'
const pageSection = /^(?:about(?:_contact_and_basic_info|_details)?|contact|info|reviews|photos(?:_by)?|videos|posts|services|offers|mentions|community)$/i
const reservedFacebookPath = /^(?:me|feed|stories|groups|posts|reels?|watch|search|share|sharer|sharer\.php|photos?|photo\.php|events|marketplace|ads|help|login|login\.php|logout\.php|story|story\.php|people|permalink\.php|videos?|video\.php|hashtag|notifications|messages|messenger|friends|pages|p|pg|settings|privacy|policies|business|gaming|bookmarks|saved|memories|r\.php|checkpoint|recover|developers|dialog|l\.php|ajax|api|plugins|connect|profile\.php|home\.php|index\.php|facebook|about)$/i
const facebookId = /^\d{1,30}$/

export function canonicalProspectFacebookUrl(raw: string): string | null {
  let value = raw.trim()
  if (!value || value.length > 4096) return null
  if (/^(?:[a-z0-9-]+\.)*facebook\.com(?:[/:?#]|$)/i.test(value)) value = `https://${value}`
  if (!value.startsWith('/') && !/^https?:\/\//i.test(value)) return null
  try {
    let url = new URL(value, facebookOrigin)
    for (let hop = 0; hop < 3; hop++) {
      if (!/^https?:$/.test(url.protocol) || url.port || url.username || url.password) return null
      if (url.hostname !== 'facebook.com' && !url.hostname.endsWith('.facebook.com')) return null
      if (url.pathname !== '/l.php') break
      const target = url.searchParams.get('u')
      if (!target || hop === 2) return null
      url = new URL(target, facebookOrigin)
    }

    let parts = decodeURIComponent(url.pathname).split('/').filter(Boolean)
    let first = parts[0]?.toLowerCase()
    if (!first) return null
    const idUrl = (id: string) => facebookId.test(id) ? `${facebookOrigin}/profile.php?id=${id}` : null
    if (first === 'profile.php' && parts.length === 1) return idUrl(url.searchParams.get('id') ?? '')
    if (first === 'pages' && (parts.length === 3 || (parts.length === 4 && pageSection.test(parts[3])))) {
      return idUrl(parts[2])
    }
    if (first === 'p' && (parts.length === 2 || (parts.length === 3 && pageSection.test(parts[2])))) {
      return idUrl(/-(\d{5,30})$/.exec(parts[1])?.[1] ?? '')
    }
    if (first === 'pg' && parts.length >= 2 && parts.length <= 3) {
      parts = parts.slice(1)
      first = parts[0].toLowerCase()
    }
    if (reservedFacebookPath.test(first) || !/^[a-z0-9][a-z0-9._-]{0,149}$/i.test(first)) return null
    if (parts.length > 2 || (parts.length === 2 && !pageSection.test(parts[1]))) return null
    return `${facebookOrigin}/${first}/`
  } catch {
    return null
  }
}

function stripContactScheme(value: string, scheme: RegExp, separator: RegExp) {
  if (!scheme.test(value)) return value
  try { return decodeURIComponent(value.replace(scheme, '').split(separator)[0]) }
  catch { return '' }
}

function normalizePhone(raw: string) {
  const value = stripContactScheme(raw.trim(), /^tel:/i, /[;?]/)
  if (!/^\+?[0-9\s().-]+$/.test(value)) return ''
  let phone = value.replace(/[\s().-]/g, '')
  if (phone.startsWith('00')) phone = `+${phone.slice(2)}`
  if (/^0[2378]\d{8}$/.test(phone)) phone = `+4${phone}`
  if (/^\+400[2378]\d{8}$/.test(phone)) phone = `+40${phone.slice(4)}`
  if (!/^\+[1-9]\d{6,14}$/.test(phone)) return ''
  if (phone.startsWith('+40') && !/^\+40[2378]\d{8}$/.test(phone)) return ''
  return /^(\d)\1+$/.test(phone.slice(1)) ? '' : phone
}

const validEmail = z.string().email()
function normalizeEmail(raw: string) {
  const email = stripContactScheme(raw.trim(), /^mailto:/i, /\?/).toLowerCase()
  return email.length <= 254 && validEmail.safeParse(email).success ? email : ''
}

function normalizeWebsite(raw: string) {
  if (!raw) return ''
  try {
    const url = new URL(/^www\./i.test(raw) ? `https://${raw}` : raw)
    return /^https?:$/.test(url.protocol) && url.hostname && !url.username && !url.password && url.href.length <= 2048
      ? url.href : null
  } catch {
    return null
  }
}

const contactField = (max: number, normalize: (value: string) => string, message: string) =>
  z.array(z.string().trim().min(1).max(max).transform(normalize).refine(Boolean, message)).max(10)
    .transform(values => [...new Set(values)])
const cleanText = (limit: number) => z.string().trim().max(limit).refine(value => !value.includes('\0'), 'Text invalid.')
const cleanWebsite = cleanText(2048).nullish().transform(value => normalizeWebsite(value ?? ''))
  .refine((value): value is string => value !== null, 'Adresa web trebuie să folosească http sau https.')
const cleanFacebookUrl = cleanText(4096).nullable().transform((value, context) => {
  if (!value) return null
  const canonical = canonicalProspectFacebookUrl(value)
  if (!canonical) context.addIssue({ code: z.ZodIssueCode.custom, message: 'Linkul Facebook este invalid.' })
  return canonical
})
const cleanDate = z.string().datetime({ offset: true }).transform(value => new Date(value).toISOString())
const sourceSchema = z.object({
  source: cleanText(40).pipe(z.string().min(1)),
  url: cleanWebsite.optional(),
  query: cleanText(300).optional(),
  city: cleanText(120).optional(),
  category: cleanText(120).optional(),
  capturedAt: cleanDate.optional(),
})

const fields = z.object({
  name: cleanText(200).pipe(z.string().min(1, 'Numele firmei este obligatoriu.')),
  facebookUrl: cleanFacebookUrl.optional(),
  phones: contactField(100, normalizePhone, 'Număr de telefon invalid.').optional(),
  emails: contactField(300, normalizeEmail, 'Adresă de e-mail invalidă.').optional(),
  contactsEdited: z.object({ phones: z.boolean().optional(), emails: z.boolean().optional() }).optional(),
  website: cleanWebsite.optional(),
  cityQuery: cleanText(120).optional(),
  confirmedCity: cleanText(120).optional(),
  categoryQuery: cleanText(120).optional(),
  status: STATUS.optional(),
  note: cleanText(4000).optional(),
  evidenceText: cleanText(500).optional(),
  sources: z.array(sourceSchema).max(10).optional(),
})

export const createProspectSchema = fields
export const prospectIdSchema = z.string().uuid()
export const prospectVersionSchema = z.object({ version: z.number().int().min(1).max(2147483647) })
export const updateProspectSchema = fields.partial().merge(prospectVersionSchema)
const importedLeadSchema = fields.extend({
  id: z.string().max(4096).optional(),
  addedAt: cleanDate.optional(),
  lastSeenAt: cleanDate.optional(),
}).transform((value, context) => {
  const facebookUrl = value.facebookUrl ?? canonicalProspectFacebookUrl(value.id ?? '')
  const uuid = prospectIdSchema.safeParse(value.id)
  if (!facebookUrl && !uuid.success) {
    context.addIssue({ code: z.ZodIssueCode.custom, message: 'Firma importată nu are un link Facebook sau un identificator valid.' })
    return z.NEVER
  }
  return { ...value, facebookUrl, importId: uuid.success ? uuid.data.toLowerCase() : undefined }
})
export const importProspectsSchema = z.object({
  leads: z.array(importedLeadSchema).min(1).max(MAX_IMPORT_RECORDS),
})

export const prospectFilterSchema = z.object({
  q: cleanText(240).default(''),
  contacts: z.enum(['all', 'phone', 'email', 'both', 'missing', 'none']).default('all'),
  status: z.union([STATUS, z.literal('all')]).default('all'),
  page: z.coerce.number().int().min(1).max(MAX_PROSPECTS).default(1),
})

type Capture = {
  source: string; url: string; query: string; city: string; category: string; capturedAt: string
}
export type ProspectInput = z.infer<typeof createProspectSchema>
export type ProspectPatch = z.infer<typeof updateProspectSchema>
export type ImportedProspect = z.infer<typeof importedLeadSchema>
export type ProspectFilters = z.infer<typeof prospectFilterSchema>
export type ProspectLead = {
  id: string; version: number; name: string; facebookUrl: string | null
  phones: string[]; emails: string[]; contactsEdited: { phones: boolean; emails: boolean }
  website: string; cityQuery: string; confirmedCity: string; categoryQuery: string
  status: z.infer<typeof STATUS>; note: string; evidenceText: string
  addedAt: string; lastSeenAt: string; sources: Capture[]
}

function sourceKey(source: Capture) {
  return JSON.stringify([source.source, source.url, source.query, source.city, source.category])
}

export function normalizeProspectSources(sources: ProspectInput['sources'], date: string): Capture[] {
  return (sources ?? []).map(item => ({
    source: item.source, url: item.url ?? '', query: item.query ?? '', city: item.city ?? '',
    category: item.category ?? '', capturedAt: item.capturedAt ?? date,
  }))
}

export function mergeProspectSources(previous: Capture[], incoming: Capture[]) {
  const sources = new Map<string, Capture>()
  for (const entry of [...previous, ...incoming]) {
    const key = sourceKey(entry)
    const existing = sources.get(key)
    if (!existing || entry.capturedAt > existing.capturedAt) sources.set(key, entry)
  }
  return [...sources.entries()].sort(([firstKey, first], [secondKey, second]) =>
    first.capturedAt.localeCompare(second.capturedAt) || firstKey.localeCompare(secondKey)).slice(-10)
    .map(([, entry]) => entry)
}

export function createProspectRecord(input: ProspectInput, id: string, now: string, addedAt = now, lastSeenAt = addedAt): ProspectLead {
  return {
    id, version: 1, name: input.name, facebookUrl: input.facebookUrl ?? null,
    phones: input.phones ?? [], emails: input.emails ?? [],
    contactsEdited: {
      phones: input.contactsEdited?.phones ?? Boolean(input.phones?.length),
      emails: input.contactsEdited?.emails ?? Boolean(input.emails?.length),
    },
    website: input.website ?? '', cityQuery: input.cityQuery ?? '', confirmedCity: input.confirmedCity ?? '',
    categoryQuery: input.categoryQuery ?? '', status: input.status ?? 'de-verificat',
    note: input.note ?? '', evidenceText: input.evidenceText ?? '', addedAt, lastSeenAt,
    sources: mergeProspectSources([], normalizeProspectSources(input.sources, lastSeenAt)),
  }
}

const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right)

export function patchProspectRecord(previous: ProspectLead, patch: ProspectPatch): ProspectLead {
  const { contactsEdited, sources, version: _version, ...updates } = patch
  const next = {
    ...previous, ...updates,
    contactsEdited: {
      phones: previous.contactsEdited.phones || contactsEdited?.phones === true ||
        (updates.phones !== undefined && !same(previous.phones, updates.phones)),
      emails: previous.contactsEdited.emails || contactsEdited?.emails === true ||
        (updates.emails !== undefined && !same(previous.emails, updates.emails)),
    },
    sources: sources === undefined ? previous.sources :
      mergeProspectSources([], normalizeProspectSources(sources, previous.lastSeenAt)),
  }
  return same(previous, next) ? previous : { ...next, version: previous.version + 1 }
}

export function mergeImportedProspect(previous: ProspectLead, incoming: ImportedProspect): ProspectLead {
  const next: ProspectLead = {
    ...previous,
    contactsEdited: { ...previous.contactsEdited },
    addedAt: incoming.addedAt && incoming.addedAt < previous.addedAt ? incoming.addedAt : previous.addedAt,
    lastSeenAt: incoming.lastSeenAt && incoming.lastSeenAt > previous.lastSeenAt ? incoming.lastSeenAt : previous.lastSeenAt,
    sources: mergeProspectSources(previous.sources, normalizeProspectSources(incoming.sources, incoming.lastSeenAt ?? incoming.addedAt ?? previous.addedAt)),
    evidenceText: [...new Set([previous.evidenceText, incoming.evidenceText ?? ''].flatMap(text => text.split(/\r?\n/)).filter(Boolean))].join('\n').slice(0, 500),
  }
  for (const field of ['website', 'cityQuery', 'confirmedCity', 'categoryQuery', 'note'] as const) {
    if (!next[field] && incoming[field]) next[field] = incoming[field]
  }
  for (const field of ['phones', 'emails'] as const) {
    if (previous.contactsEdited[field]) continue
    const contacts = incoming[field] ?? []
    if (!previous[field].length && incoming.contactsEdited?.[field]) {
      next[field] = contacts
      next.contactsEdited[field] = true
    } else {
      next[field] = [...new Set([...previous[field], ...contacts])].slice(0, 10)
    }
  }
  if (incoming.status && next.status === 'de-verificat') next.status = incoming.status
  return same(previous, next) ? previous : next
}
