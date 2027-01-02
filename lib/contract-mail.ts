import { randomBytes } from 'node:crypto'
import type { ContractSignature } from '@prisma/client'
import { sendInvitationMail } from './invitation-mail'
import { prisma } from './prisma'
import type { ContractParty } from './contract-proof'

export const contractTitle = (type: ContractSignature['type']) => type === 'SERVICES'
  ? 'Contract de servicii' : 'Acord de prelucrare a datelor'

export async function sendSigningCode(to: string, type: ContractSignature['type'], code: string,
  challengeId: string, name: string, hash: string) {
  await sendInvitationMail({
    to, subject: 'Confirmă semnătura în BookEasy', idempotencyKey: 'contract-code-' + challengeId,
    message: [
      'Codul tău este ' + code + '. Este valabil 10 minute, pentru o singură semnare.',
      contractTitle(type) + ' · ' + name,
      'Amprenta documentului este ' + hash + '.',
      'Introdu codul numai în fereastra de semnare BookEasy deschisă de tine. Nu îl divulga nimănui. Dacă nu ai solicitat semnarea, ignoră mesajul și anunță BookEasy.',
    ].join('\n\n'),
  })
}

// One mail per verified signer account. Never expose the other party's inbox,
// embed legal data in an attachment, or authorize document access via the URL.
export async function sendSignedCopy(signed: ContractSignature, party: ContractParty) {
  const id = randomBytes(16).toString('hex')
  const customer = party === 'CUSTOMER'
  const signerId = customer ? signed.customerUserId : signed.providerUserId
  const email = customer ? signed.customerEmail : signed.providerEmail
  if (!signerId || !email || !signed.providerSignedAt) return false
  const user = await prisma.user.findUnique({ where: { id: signerId }, select: { email: true, role: true, businessId: true } })
  if (!user || user.email !== email || (customer ? user.role !== 'OWNER' || user.businessId !== signed.businessId : user.role !== 'SUPER_ADMIN')) return false
  await prisma.$executeRaw`INSERT INTO "ContractSignatureDelivery" ("id","contractId","party","state")
    VALUES (${id},${signed.id},${party},'PENDING')`
  let messageId: string | null = null
  try {
    messageId = await sendInvitationMail({
      to: email, subject: contractTitle(signed.type) + ' · semnat de ambele părți',
      message: 'Documentul BookEasy a fost semnat de ambele părți. Autentifică-te cu acest cont pentru a citi documentul și a salva exemplarul în format PDF.\n\nAmprenta documentului este ' + signed.documentHash + '.',
      ctaLabel: 'Deschide exemplarul semnat', ctaUrl: 'https://bookeasy.ro/contracte/' + encodeURIComponent(signed.id),
      idempotencyKey: 'contract-copy-' + id,
    })
  } catch { /* The signatures are already saved. Resending does not sign again. */ }
  await prisma.$executeRaw`UPDATE "ContractSignatureDelivery" SET "state"=${messageId ? 'ACCEPTED' : 'FAILED'},
    "providerMessageId"=${messageId} WHERE "id"=${id}`
  return Boolean(messageId)
}

export async function deliverFinalCopies(signed: ContractSignature) {
  // A transient mail/log failure must never roll back a completed signature.
  const deliveries = await Promise.allSettled([sendSignedCopy(signed, 'CUSTOMER'), sendSignedCopy(signed, 'PROVIDER')])
  return deliveries.every(res => res.status === 'fulfilled' && res.value)
}
