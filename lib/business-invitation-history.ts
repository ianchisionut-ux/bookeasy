import { createHash } from 'node:crypto'
import { resolveInvitationSubject } from './business-invitation-email'
import { prisma } from './prisma'
import { CONTACT_EMAIL, resendGet } from './platform-email'

const LEGACY_BUSINESS_INVITATION_SUBJECT = 'Descoperă BookEasy — invitație pentru afacerea ta'
export const INVITATION_ARCHIVE_WARNING = 'Invitația a fost trimisă, dar nu apare încă în Trimise. Folosește sincronizarea din Email.'
export const INVITATION_PRIVATE_LINK_PLACEHOLDER = '[link privat disponibil în emailul destinatarului]'

const invitationUrl = /https?:\/\/(?:www\.)?bookeasy\.ro\/invitatie-afacere\/([a-f0-9]{64})/gi

export function invitationTokenFromContent(text: string | null | undefined, html: string | null | undefined) {
  for (const body of [text, html]) {
    const token = body?.match(invitationUrl)?.[0].match(/[a-f0-9]{64}$/i)?.[0]
    if (token) return token.toLowerCase()
  }
  return null
}

// Only the recipient's copy should contain the one-time enrollment credential.
export function redactInvitationContent(content: { text: string; html: string }) {
  return {
    text: content.text.replace(invitationUrl, INVITATION_PRIVATE_LINK_PLACEHOLDER),
    html: content.html
      .replace(/href=(['"])https?:\/\/(?:www\.)?bookeasy\.ro\/invitatie-afacere\/[a-f0-9]{64}\1/gi, 'href="#"')
      .replace(invitationUrl, INVITATION_PRIVATE_LINK_PLACEHOLDER),
  }
}

export async function archiveSentBusinessInvitation(input: {
  providerEmailId: string
  providerMessageId?: string | null
  recipient: string
  subject: string
  content: { text: string; html: string }
  sentAt: Date
}) {
  const body = redactInvitationContent(input.content)
  return prisma.platformEmail.upsert({
    where: { providerEmailId: input.providerEmailId },
    create: {
      providerEmailId: input.providerEmailId,
      providerMessageId: input.providerMessageId || null,
      direction: 'outbound', folder: 'sent', fromAddress: CONTACT_EMAIL,
      toAddresses: [input.recipient], replyTo: CONTACT_EMAIL,
      subject: input.subject, bodyText: body.text.slice(0, 1_000_000),
      bodyHtml: body.html.slice(0, 5_000_000), isRead: true,
      threadKey: input.providerMessageId || input.providerEmailId, sentAt: input.sentAt,
    },
    update: {}, // Preserve a message that the administrator has archived or deleted.
  })
}

type InvitationForSync = {
  id: string; email: string; name: string; emailSubject: string | null
  tokenHash: string; sentAt: Date | null; candidateAt: Date
}
type ResendSentEmail = {
  id: string; message_id?: string | null; to: string[]; from: string;
  subject: string; created_at: string; text?: string | null; html?: string | null
}

function address(value: string) {
  return (value.match(/<([^<>]+)>/)?.[1] || value).trim().toLowerCase()
}

function isCandidate(email: ResendSentEmail, invitations: InvitationForSync[]) {
  if (address(email.from) !== CONTACT_EMAIL) return false
  const sentAt = Date.parse(email.created_at)
  if (!Number.isFinite(sentAt)) return false
  return invitations.some((invitation) =>
    email.to.some((recipient) => address(recipient) === invitation.email.toLowerCase()) &&
    Math.abs(sentAt - invitation.candidateAt.getTime()) < 60 * 60 * 1000 &&
    (email.subject === resolveInvitationSubject(invitation.emailSubject, invitation.name) ||
      (!invitation.emailSubject && email.subject === LEGACY_BUSINESS_INVITATION_SUBJECT)))
}

export async function syncSentBusinessInvitations() {
  const invitations = await prisma.$queryRaw<InvitationForSync[]>`
    SELECT "id", "email", "name", "emailSubject", "tokenHash", "sentAt",
      COALESCE("sentAt", "attemptedAt") AS "candidateAt" FROM "BusinessInvitation"
    WHERE COALESCE("sentAt", "attemptedAt") >= NOW() - INTERVAL '30 days'
      AND "deletedAt" IS NULL
    ORDER BY "candidateAt" DESC LIMIT 200`
  if (!invitations.length) return { imported: 0, matched: 0, suppressed: 0, remaining: 0, complete: true }

  const earliest = Math.min(...invitations.map((invite) => invite.candidateAt.getTime()))
  const matched = new Set<string>()
  let imported = 0
  let suppressed = 0
  let cursor: string | undefined
  let complete = false
  for (let page = 0; page < 10; page++) {
    const params = new URLSearchParams({ limit: '100' })
    if (cursor) params.set('after', cursor)
    const listing = await resendGet<{ data: ResendSentEmail[]; has_more: boolean }>(`/emails?${params}`)
    const emails = listing.data || []
    for (const summary of emails) {
      if (!isCandidate(summary, invitations)) continue
      const email = await resendGet<ResendSentEmail>(`/emails/${encodeURIComponent(summary.id)}`)
      const token = invitationTokenFromContent(email.text, email.html)
      if (!token) continue
      const hash = createHash('sha256').update(token).digest('hex')
      const invitation = invitations.find((item) =>
        item.tokenHash === hash &&
        email.to.some((recipient) => address(recipient) === item.email.toLowerCase()))
      if (!invitation) continue
      matched.add(invitation.id)
      const exists = await prisma.platformEmail.findUnique({
        where: { providerEmailId: email.id }, select: { id: true, folder: true },
      })
      if (exists?.folder === 'purged') suppressed++
      if (!exists) {
        await archiveSentBusinessInvitation({
          providerEmailId: email.id, providerMessageId: email.message_id,
          recipient: invitation.email, subject: email.subject,
          content: { text: email.text || '', html: email.html || '' },
          sentAt: new Date(email.created_at),
        })
        imported++
      }
      if (!invitation.sentAt) {
        await prisma.$executeRaw`UPDATE "BusinessInvitation" SET "sentAt"=${new Date(email.created_at)}, "lastError"=NULL
          WHERE "id"=${invitation.id} AND "tokenHash"=${hash} AND "sentAt" IS NULL`
      } else {
        await prisma.$executeRaw`UPDATE "BusinessInvitation" SET "lastError"=NULL
          WHERE "id"=${invitation.id} AND "tokenHash"=${hash} AND "lastError"=${INVITATION_ARCHIVE_WARNING}`
      }
    }
    if (!listing.has_more || !emails.length || Date.parse(emails[emails.length - 1].created_at) < earliest - 60 * 60 * 1000) {
      complete = true
      break
    }
    cursor = emails[emails.length - 1].id
  }
  return { imported, matched: matched.size, suppressed, remaining: invitations.length - matched.size, complete }
}
