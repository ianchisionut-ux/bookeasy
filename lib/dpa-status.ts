import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { verifyContractProofs } from '@/lib/contract-proof'

type Party = { billingClientType: string; billingLegalName: string | null; billingCif: string | null }
type Review = { decision: string; party: string; reference: string; signedOn: string | null; recordedAt: Date }
type Row = Party & {
  id: string; signedId: string | null; version: string | null; partyName: string | null; partyTax: string | null
  hasPending: boolean; hasOffer: boolean; proofs: number
  review: Review | null; noticeReadAt: Date | null
  overrideRevision: string | null; overrideParty: string | null; overrideEnabled: boolean | null
  overrideChangedAt: Date | null
}

export function dpaParty(b: Party) {
  const name = b.billingLegalName?.trim().toUpperCase()
  if (!name) return ''
  if (b.billingClientType === 'PF') return 'PF:' + name
  const tax = b.billingCif?.trim().toUpperCase().replace(/^RO\s*/, '')
  return tax ? 'PJ:' + tax : ''
}

export function classifyDpa(row: Row) {
  const party = dpaParty(row)
  const legacy = row.version === '2026-10-09.1' || row.version === '2026-11-25.1'
  const same = row.billingClientType === 'PJ'
    ? row.partyTax?.startsWith('CUI/CIF: ') && dpaParty({ ...row, billingCif: row.partyTax.slice(9) }) === party
    : row.partyName?.toUpperCase() === row.billingLegalName?.trim().toUpperCase() + ' (PERSOANĂ FIZICĂ)'
  const internal = !!(row.signedId && same && party && (legacy || row.proofs === 2))
  const external = !!(party && row.review?.decision === 'APPROVED' && row.review.party === party)
  // An operational exception is never evidence of a signed contract.
  // A later review, countersignature or change of legal party ends its effect.
  const allowed = internal || external
  const overrideEnabled = !allowed && row.overrideEnabled === true && row.overrideParty === party
  return {
    id: row.id, allowed, internal, external, pending: row.hasPending,
    bookingAllowed: allowed || overrideEnabled, overrideEnabled, overrideRevision: row.overrideRevision,
    overrideChangedAt: row.overrideChangedAt?.toISOString() ?? null,
    noticeReadAt: row.noticeReadAt?.toISOString() ?? null,
    outdated: internal && row.version === '2026-10-09.1',
    needsReview: !!row.signedId && !internal, hasOffer: row.hasOffer,
    signedId: row.signedId, review: row.review, party,
  }
}

export type DpaState = ReturnType<typeof classifyDpa>

// Keep full documents, signatures and email addresses out of listings and public pages.
export async function getDpaStates(ids: string[], db: Pick<Prisma.TransactionClient, '$queryRaw'> = prisma) {
  if (!ids.length) return new Map<string, DpaState>()
  const rows = await db.$queryRaw<Row[]>`
    SELECT b.id, b."billingClientType", b."billingLegalName", b."billingCif",
      notice."readAt" AS "noticeReadAt", exception.id::text AS "overrideRevision",
      exception."recordedAt" AS "overrideChangedAt", exception.party AS "overrideParty",
      (exception.enabled AND (signed.id IS NULL OR signed."providerSignedAt" AT TIME ZONE 'UTC' < exception."recordedAt")
        AND NOT EXISTS (SELECT 1 FROM "DpaReview" r WHERE r."businessId"=b.id AND r."recordedAt" >= exception."recordedAt")) AS "overrideEnabled",
      signed.id AS "signedId", signed.version, signed."partyName", signed."partyTax",
      (SELECT count(*)::int FROM "ContractSignatureProof" p WHERE p."contractId" = signed.id) AS proofs,
      EXISTS (SELECT 1 FROM "ContractSignature" p WHERE p."businessId" = b.id AND p.type = 'DPA' AND p."providerSignedAt" IS NULL AND (signed.id IS NULL OR p."customerSignedAt" > signed."providerSignedAt")) AS "hasPending",
      EXISTS (SELECT 1 FROM "SignupAcceptance" a WHERE a."businessId" = b.id) AS "hasOffer",
      (SELECT jsonb_build_object('decision',r.decision,'reference',r.reference,'party',r.party,'signedOn',r."signedOn",'recordedAt',r."recordedAt")
       FROM "DpaReview" r WHERE r."businessId" = b.id ORDER BY r."recordedAt" DESC, r.id DESC LIMIT 1) AS review
    FROM "Business" b
    LEFT JOIN LATERAL (
      SELECT id, version, "providerSignedAt", document #>> '{customer,0}' AS "partyName", document #>> '{customer,1}' AS "partyTax"
      FROM "ContractSignature" s WHERE s."businessId" = b.id AND s.type = 'DPA'
        AND s."providerSignedAt" IS NOT NULL AND s."providerSignature" IS NOT NULL
      ORDER BY s."providerSignedAt" DESC LIMIT 1
    ) signed ON true
    LEFT JOIN "DpaHostingNotice" notice ON notice."contractId" = signed.id
    LEFT JOIN LATERAL (
      SELECT id, enabled, "recordedAt", party FROM "BookingOverrideEvent" o
      WHERE o."businessId" = b.id ORDER BY o.id DESC LIMIT 1
    ) exception ON true
    WHERE b.id IN (${Prisma.join(ids)})`
  return new Map(rows.map(row => [row.id, classifyDpa(row)]))
}

export async function dpaStatus(id: string, db: Pick<Prisma.TransactionClient, '$queryRaw' | 'contractSignature'> = prisma) {
  const status = (await getDpaStates([id], db)).get(id)
  if (!status?.internal || !status.signedId) return status
  const signed = await db.contractSignature.findFirst({
    where: { id: status.signedId, businessId: id, type: 'DPA', providerSignedAt: { not: null } },
  })
  if (signed) {
    const result = await verifyContractProofs(db, signed)
    if (result.valid && (result.sealed || ['2026-10-09.1', '2026-11-25.1'].includes(signed.version))) return status
  }
  return { ...status, allowed: status.external, bookingAllowed: status.external, internal: false, needsReview: true, outdated: false }
}

// Always read the current agreement and check its integrity again at intake.
export async function mayTakeBooking(id: string) {
  return (await dpaStatus(id))?.bookingAllowed === true
}
