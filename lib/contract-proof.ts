import type { ContractSignature, Prisma } from '@prisma/client'
import { z } from 'zod'
import { documentHash, type ContractDocument } from './business-contracts'
import { MANDATE_DECLARATION, SIGNING_DECLARATION } from './contract-signing-text'
import { contractMac, matchesMac, sha256 } from './contract-signature'

export type ContractParty = 'CUSTOMER' | 'PROVIDER'
type ProofReader = Pick<Prisma.TransactionClient,'$queryRaw'>
const evidenceSchema = z.object({
  format: z.literal('bookeasy-contract-v1'),
  verification: z.literal('account-email-otp'),
  challengeId: z.string().regex(/^[a-f0-9]{32}$/),
  role: z.string().min(2).max(120),
  declaration: z.string().min(1),
  mandateReference: z.string().min(5).max(160).nullable(),
  previousSeal: z.string().regex(/^[a-f0-9]{64}$/).nullable(),
}).strict()
type Evidence = z.infer<typeof evidenceSchema>
type Proof = { party: ContractParty; seal: string; evidence: Evidence }

// Order is explicit. JSONB can reorder object keys. The provider countersigns
// the customer proof and the same immutable document, not a mutable template.
function sealFor(row: ContractSignature, party: ContractParty, evidence: Evidence) {
  const subject = party === 'CUSTOMER'
    ? [row.customerUserId, row.customerEmail, row.customerSignerName, row.customerSignedAt.toISOString(),
       row.customerIp, row.customerUserAgent, sha256(row.customerSignature)]
    : [row.providerUserId, row.providerEmail, row.providerSignerName, row.providerSignedAt?.toISOString(),
       row.providerIp, row.providerUserAgent, sha256(row.providerSignature ?? '')]
  return contractMac('proof', [
    evidence.format, row.id, row.businessId, row.type, row.version, row.documentHash, party, ...subject,
    evidence.role, evidence.declaration, evidence.mandateReference, evidence.verification, evidence.challengeId, evidence.previousSeal,
  ])
}

export async function saveContractProof(tx: Pick<Prisma.TransactionClient,'$executeRaw'>,
  signed: ContractSignature, party: ContractParty, challengeId: string, role: string, previousSeal: string | null, mandateReference: string | null) {
  if ((party === 'PROVIDER') !== Boolean(mandateReference && previousSeal)) throw Error('Confirmarea mandatului lipsește.')
  const evidence: Evidence = {
    format: 'bookeasy-contract-v1', verification: 'account-email-otp', challengeId,
    role, declaration: SIGNING_DECLARATION + (mandateReference ? ' ' + MANDATE_DECLARATION : ''), previousSeal, mandateReference,
  }
  const seal = sealFor(signed, party, evidence)
  await tx.$executeRaw`INSERT INTO "ContractSignatureProof" ("contractId","party","evidence","seal")
    VALUES (${signed.id}, ${party}, ${JSON.stringify(evidence)}::jsonb, ${seal})`
}

export async function verifyContractProofs(db: ProofReader, signed: ContractSignature) {
  const invalid = { valid: false, sealed: false, customerSeal: null, providerSeal: null }
  const doc = signed.document as unknown as ContractDocument
  try {
    if (signed.type !== doc.type || signed.version !== doc.version || documentHash(doc) !== signed.documentHash) return invalid
  } catch { return invalid }
  // Existing signed documents remain readable but are never labelled OTP-verified.
  if (signed.version < '2027-01-02.1') return { ...invalid, valid: true }
  const proofs = await db.$queryRaw<Proof[]>`SELECT "party", "seal", "evidence" FROM "ContractSignatureProof"
      WHERE "contractId" = ${signed.id}`
  if (proofs.length !== (signed.providerSignedAt ? 2 : 1)) return invalid
  const verify = (party: ContractParty, previous: string | null) => {
    const proof = proofs.find(p => p.party === party)
    if (!proof) return null
    const metadata = evidenceSchema.safeParse(proof.evidence)
    return metadata.success && metadata.data.previousSeal === previous &&
      matchesMac(proof.seal, sealFor(signed, party, metadata.data)) ? proof.seal : null
  }
  const customerSeal = verify('CUSTOMER', null)
  if (!customerSeal) return invalid
  const providerSeal = signed.providerSignedAt ? verify('PROVIDER', customerSeal) : null
  if (signed.providerSignedAt && !providerSeal) return invalid
  if (!signed.providerSignedAt && [signed.providerSignature, signed.providerSignerName, signed.providerUserId,
    signed.providerEmail, signed.providerUserAgent, signed.providerIp].some(v => v != null)) return invalid
  return { valid: true, sealed: true, customerSeal, providerSeal }
}
