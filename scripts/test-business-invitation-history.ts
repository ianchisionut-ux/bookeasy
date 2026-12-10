import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import ts from 'typescript'

const localRequire = createRequire(import.meta.url)

function load(file: string, mocks: Record<string, unknown>) {
  const module = { exports: {} as Record<string, any> }
  const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  new Function('require', 'module', 'exports', code)(
    (name: string) => name in mocks ? mocks[name] : localRequire(name), module, module.exports,
  )
  return module.exports
}

const renderer = load('lib/business-invitation-email.ts', {
  './invitation-mail': { escapeEmail: (value: string) => value.replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' } as Record<string, string>)[char]) },
})
const { businessInvitationEmail, resolveInvitationSubject } = renderer
const { invitationTokenFromContent, redactInvitationContent } = load('lib/business-invitation-history.ts', {
  './prisma': { prisma: {} },
  './business-invitation-email': renderer,
  './platform-email': { CONTACT_EMAIL: 'contact@bookeasy.ro', resendGet: async () => { throw Error('Network access forbidden in test') } },
})

const token = '0123456789abcdef'.repeat(4)
const url = `https://bookeasy.ro/invitatie-afacere/${token}`
const content = businessInvitationEmail({
  businessName: 'Salon de test',
  offerDescription: 'Plan STANDARD',
  ctaUrl: url,
  existing: false,
})

assert.equal(invitationTokenFromContent(content.text, content.html), token)
assert.equal(invitationTokenFromContent(content.text, ''), token)
assert.equal(invitationTokenFromContent('', content.html), token)
assert.equal(invitationTokenFromContent('Fara link de invitatie', '<p>BookEasy</p>'), null)

const savedHash = createHash('sha256').update(token).digest('hex')
const recovered = invitationTokenFromContent(content.text, content.html)
assert.equal(createHash('sha256').update(recovered!).digest('hex'), savedHash)

const redacted = redactInvitationContent(content)
for (const [format, body] of Object.entries(redacted as { text: string; html: string })) {
  assert.ok(!body.includes(token), `${format}: tokenul nu trebuie salvat in istoric`)
  assert.ok(!body.includes(url), `${format}: linkul privat nu trebuie salvat in istoric`)
  assert.match(body, /BookEasy/, `${format}: continutul obisnuit se pastreaza`)
  assert.match(body, /Salon de test/, `${format}: numele afacerii se pastreaza`)
}
assert.ok(!redacted.html.includes(`href="${url}"`), 'HTML: nici butonul nu pastreaza linkul privat')
assert.equal(invitationTokenFromContent(redacted.text, redacted.html), null)

const sentAt = new Date()
let saved: { id: string; folder: string } | null = null
let archivedBody: { bodyText: string; bodyHtml: string } | null = null
let storedEmailSubject: string | null = null
const fakePrisma = {
  $queryRaw: async () => [{ id: 'invite-1', email: 'salon@example.com', name: 'Salon de test', emailSubject: storedEmailSubject, tokenHash: savedHash, sentAt, candidateAt: sentAt }],
  $executeRaw: async () => 1,
  platformEmail: {
    findUnique: async () => saved,
    upsert: async ({ create }: { create: { bodyText: string; bodyHtml: string } }) => {
      archivedBody = create
      saved = { id: 'mail-1', folder: 'sent' }
      return saved
    },
  },
}
const sentMessage = {
  id: 'resend-1', message_id: '<provider-message@example.com>',
  to: ['salon@example.com'], from: 'BookEasy <contact@bookeasy.ro>',
  subject: 'Descoperă BookEasy — invitație pentru afacerea ta',
  created_at: sentAt.toISOString(), text: content.text, html: content.html,
}
const history = load('lib/business-invitation-history.ts', {
  './prisma': { prisma: fakePrisma },
  './business-invitation-email': renderer,
  './platform-email': {
    CONTACT_EMAIL: 'contact@bookeasy.ro',
    resendGet: async (path: string) => path.startsWith('/emails?')
      ? { data: [sentMessage], has_more: false }
      : sentMessage,
  },
})
const firstSync = await history.syncSentBusinessInvitations()
assert.equal(firstSync.imported, 1)
assert.equal(firstSync.matched, 1)
assert.equal(firstSync.remaining, 0)
const getArchivedBody = () => archivedBody
const recordedBody = getArchivedBody()
assert.ok(recordedBody)
assert.ok(!recordedBody.bodyText.includes(token))
assert.ok(!recordedBody.bodyHtml.includes(token))

const secondSync = await history.syncSentBusinessInvitations()
assert.equal(secondSync.imported, 0, 'Sincronizarea repetata nu creeaza dubluri')
saved = { id: 'mail-1', folder: 'purged' }
const afterDeletion = await history.syncSentBusinessInvitations()
assert.equal(afterDeletion.imported, 0, 'Un email sters definitiv nu este reimportat')
assert.equal(afterDeletion.suppressed, 1)

saved = null
storedEmailSubject = 'Invitație pentru {afacere}'
sentMessage.subject = resolveInvitationSubject(storedEmailSubject, 'Salon de test')
assert.equal(sentMessage.subject, 'Invitație pentru Salon de test')
const customSubjectSync = await history.syncSentBusinessInvitations()
assert.equal(customSubjectSync.imported, 1, 'Subiectul personalizat se recuperează din Resend')
assert.equal(customSubjectSync.matched, 1)

saved = null
storedEmailSubject = null
sentMessage.subject = resolveInvitationSubject(null, 'Salon de test')
const defaultSubjectSync = await history.syncSentBusinessInvitations()
assert.equal(defaultSubjectSync.imported, 1, 'Subiectul implicit nou se recuperează din Resend')

saved = null
sentMessage.text = 'Mesaj fără linkul privat'
sentMessage.html = '<p>Mesaj fără linkul privat</p>'
const unrelatedMessage = await history.syncSentBusinessInvitations()
assert.equal(unrelatedMessage.imported, 0, 'Un subiect identic fără token nu este suficient pentru import')
assert.equal(unrelatedMessage.matched, 0)

console.log('Business invitation history: safe archiving, verified recovery, idempotency and deletion suppression passed.')
