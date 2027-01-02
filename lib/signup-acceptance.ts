import { createHash } from 'node:crypto'
import type { Prisma } from '@prisma/client'
import { SIGNUP_TERMS_VERSION, signupOffer, signupStatements, type OfferInput } from './signup-agreement'
import { signupTermsText } from './signup-terms'

export type SignupTrace = { ip: string; userAgent: string }
type Acceptance = SignupTrace & {
  businessId: string
  businessName: string
  ownerId: string
  ownerEmail: string
  source: 'DIRECT' | 'INVITATION'
  termsVersion: string
  termsText: string
  acceptedAt: Date
  statement: string
  offer: ReturnType<typeof signupOffer>
}
export type SignupReceipt = Acceptance & { checksum: string }

// JSONB does not preserve key order. This digest detects accidental changes,
// it is not a qualified electronic signature or a trusted timestamp.
export function signupChecksum(record: Acceptance) {
  const { businessId, ownerId, ownerEmail, businessName, source, acceptedAt, ip, userAgent, termsVersion, termsText, offer, statement } = record
  return createHash('sha256').update(JSON.stringify([
    businessId, ownerId, ownerEmail, businessName, source, acceptedAt.toISOString(), ip, userAgent,
    termsVersion, termsText, Object.entries(offer).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0), statement,
  ])).digest('hex')
}

export async function saveSignupAcceptance(
  tx: Pick<Prisma.TransactionClient, '$executeRaw'>,
  business: { id: string; name: string; users: { id: string; email: string }[] },
  source: Acceptance['source'],
  input: OfferInput,
  trace: SignupTrace,
) {
  const owner = business.users[0]
  if (!owner || business.users.length !== 1) throw Error('Expected exactly one signup owner')
  const wording = signupStatements(input.locale)
  const accepted: Acceptance = {
    businessId: business.id, businessName: business.name, ownerId: owner.id, ownerEmail: owner.email, source,
    acceptedAt: new Date(), ip: trace.ip, userAgent: trace.userAgent.slice(0, 512),
    termsVersion: SIGNUP_TERMS_VERSION, termsText: signupTermsText, offer: signupOffer(input),
    statement: wording.agreement + '\n' + wording.special,
  }
  const count = await tx.$executeRaw`
    INSERT INTO "SignupAcceptance" (
      "businessId", "ownerId", "ownerEmail", "businessName", "source", "acceptedAt", "ip", "userAgent",
      "termsVersion", "termsText", "offer", "statement", "checksum"
    ) VALUES (
      ${accepted.businessId}, ${accepted.ownerId}, ${accepted.ownerEmail}, ${accepted.businessName}, ${accepted.source},
      ${accepted.acceptedAt}, ${accepted.ip}, ${accepted.userAgent}, ${accepted.termsVersion}, ${accepted.termsText},
      ${JSON.stringify(accepted.offer)}::jsonb, ${accepted.statement}, ${signupChecksum(accepted)}
    )`
  if (count !== 1) throw Error('Signup acceptance not persisted')
}

export const signupSelection = {
  id: true, name: true, users: { where: { role: 'OWNER' }, select: { id: true, email: true } },
} as const
