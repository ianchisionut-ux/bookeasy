const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const channel = {
  id: 'channel-1', businessId: 'business-1', type: 'FACEBOOK', authProvider: 'meta',
  status: 'ACTIVE', expiresAt: new Date(Date.now() + 86400000),
  expiryAlertSentFor: null, expiryAlertSentStatus: null, expiryAlertLeaseUntil: null,
  business: { name: 'Fictiv', users: [{ role: 'OWNER', email: 'owner@example.test' }] },
}
function matches(where) {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'OR') return value.some(branch => matches(branch))
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('lte' in value) return channel[key] && channel[key] <= value.lte
    }
    return channel[key] === value
  })
}
const prisma = {
  channel: {
    findMany: async () => [{ ...channel, business: channel.business }],
    updateMany: async ({ where, data }) => {
      if (!matches(where)) return { count: 0 }
      Object.assign(channel, data)
      return { count: 1 }
    },
  },
}
let sendFails = true
let sends = 0
const mocks = {
  'next/server': { NextResponse: Response },
  '@/lib/google-business-oauth': { googleBusinessCredentials: () => false, refreshGoogleBusinessToken: async () => {} },
  '@/lib/cron-auth': { isAuthorizedCronRequest: () => true },
  '@/lib/prisma': { prisma },
  '@/lib/email': { sendAlertEmail: async () => { sends++; if (sendFails) throw new Error('Resend unavailable') } },
  '@/lib/crypto': { decrypt: value => value, encrypt: value => value },
}
const source = fs.readFileSync(path.join(__dirname, '../app/api/cron/check-tokens/route.ts'), 'utf8')
const moduleRef = { exports: {} }
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
new Function('require', 'module', 'exports', code)(name => name in mocks ? mocks[name] : require(name), moduleRef, moduleRef.exports)
const request = new Request('https://bookeasy.ro/api/cron/check-tokens')

async function main() {
  const originalError = console.error
  console.error = () => {}
  try {
    const failed = await (await moduleRef.exports.GET(request)).json()
    assert.equal(failed.alertsFailed, 1)
    assert.equal(channel.status, 'EXPIRING_SOON')
    assert.equal(channel.expiryAlertSentFor, null)
    assert.equal(channel.expiryAlertLeaseUntil, null)
    sendFails = false
    const retried = await (await moduleRef.exports.GET(request)).json()
    assert.equal(retried.alertsSent, 1)
    assert.equal(channel.expiryAlertSentFor, channel.expiresAt)
    await moduleRef.exports.GET(request)
    assert.equal(sends, 2, 'successful warning must not be sent twice')
    channel.expiresAt = new Date(Date.now() - 86400000)
    const expired = await (await moduleRef.exports.GET(request)).json()
    assert.equal(expired.alertsSent, 1)
    assert.equal(channel.expiryAlertSentStatus, 'EXPIRED')
    console.log('PASS token alerts: failed send retries; warning and expiry are each sent once')

    const previousKey = process.env.RESEND_API_KEY
    process.env.RESEND_API_KEY = 'test-key'
    try {
      const emailSource = fs.readFileSync(path.join(__dirname, '../lib/email.ts'), 'utf8')
      const emailModule = { exports: {} }
      const emailCode = ts.transpileModule(emailSource, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
      new Function('require', 'module', 'exports', emailCode)(name => name === 'resend' ? { Resend: class { emails = { send: async () => ({ error: { message: 'provider rejected' } }) } } } : require(name), emailModule, emailModule.exports)
      const args = { to: 'owner@example.test', subject: 'Test', businessName: 'Fictiv', channelType: 'FACEBOOK', isExpired: true, daysLeft: 0, reconnectUrl: 'https://bookeasy.ro/dashboard/canale' }
      await assert.rejects(emailModule.exports.sendAlertEmail({ ...args, requireDelivery: true }), /provider rejected/)
      await emailModule.exports.sendAlertEmail(args)
      console.log('PASS Resend: strict cron delivery rejects provider errors without changing other callers')
    } finally {
      if (previousKey === undefined) delete process.env.RESEND_API_KEY
      else process.env.RESEND_API_KEY = previousKey
    }
  } finally { console.error = originalError }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
