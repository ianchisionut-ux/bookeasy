const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function load(file, mocks) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  const moduleRef = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => name in mocks ? mocks[name] : require(name), moduleRef, moduleRef.exports)
  return moduleRef.exports
}

const DAY = 86400000
function fixture(overrides = {}) {
  const business = {
    id: 'synthetic-business', name: 'Fictitious BookEasy business',
    onboardingDone: true, professionalLimit: null, subscriptionTrialEndsAt: null,
    billingStatus: 'NEPLATIT', billingDueAt: new Date(Date.now() - 16 * DAY),
    billingInvoiceUrl: 'signal:test-invoice', billingInvoiceExternalId: 'test-invoice',
    billingInvoiceUploadedAt: null, billingAmount: 119, billingCurrency: 'RON',
    billingPaidAt: null, billingIpayPaymentState: null, billingIpayOrderId: null,
    billingDueNotifiedAt: null, billingSuspendedAt: null,
    accountActive: true, users: [{ email: 'owner@example.invalid' }], ...overrides,
  }
  const state = { business, receipts: new Map(), emails: [], writes: [], reads: 0 }
  const dateeq = (x, y) => x instanceof Date && y instanceof Date ? x.getTime() === y.getTime() : x === y
  function match(row, where) {
    return Object.entries(where).every(([key, value]) => {
      if (key === 'OR') return value.some(w => match(row, w))
      if (key === 'AND') return value.every(w => match(row, w))
      if (value && typeof value === 'object' && !(value instanceof Date)) {
        if ('in' in value) return value.in.includes(row[key])
        if ('not' in value || 'lte' in value) return           (!('not' in value) || !dateeq(row[key], value.not)) &&
          (!('lte' in value) || (row[key] !== null && row[key] <= value.lte))
        throw new Error('Unsupported predicate: ' + JSON.stringify(value))
      }
      return dateeq(row[key], value)
    })
  }
  const prisma = {
    business: {
      findMany: async ({ where }) => { state.reads++; return match(business, where) ? [structuredClone(business)] : [] },
      findFirst: async ({ where }) => match(business, where) ? structuredClone(business) : null,
      updateMany: async ({ where, data }) => {
        if (state.beforeWrite) await state.beforeWrite(data)
        if (!match(business, where)) return { count: 0 }
        Object.assign(business, data); state.writes.push(data); return { count: 1 }
      },
    },
    processedWebhookMessage: {
      create: async ({ data }) => {
        if (state.receipts.has(data.id)) throw Object.assign(new Error('duplicate'), { code: 'P2002' })
        state.receipts.set(data.id, { ...data })
        if (state.afterClaim) await state.afterClaim()
        return data
      },
      updateMany: async ({ where, data }) => {
        const receipt = state.receipts.get(where.id)
        if (!receipt || !match(receipt, where)) return { count: 0 }
        Object.assign(receipt, data); return { count: 1 }
      },
      findUnique: async ({ where }) => state.receipts.get(where.id) ?? null,
      deleteMany: async ({ where }) => {
        const receipt = state.receipts.get(where.id)
        if (!receipt || !match(receipt, where)) return { count: 0 }
        state.receipts.delete(where.id); return { count: 1 }
      },
    },
  }
  const route = () => load('app/api/cron/billing/route.ts', {
    'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) } },
    '@/lib/cron-auth': { isAuthorizedCronRequest: req => req.authorized === true },
    '@/lib/prisma': { prisma },
    '@/lib/email': { sendBillingDueEmail: async email => {
      state.emails.push(email)
      if (state.send) await state.send(email)
    } },
  })
  // Separate module instances represent two hosts; shared DB is the only lock.
  const worker = route(), vercel = route()
  state.run = (authorized = true) => worker.GET({ authorized })
  state.otherRun = () => vercel.GET({ authorized: true })
  return state
}

async function main() {
  const unauthorized = fixture()
  assert.equal((await unauthorized.run(false)).status, 401)
  assert.equal(unauthorized.reads, 0)
  assert.equal(unauthorized.emails.length, 0)

  for (const fields of [
    { professionalLimit: 3, onboardingDone: false },
    { professionalLimit: 10, subscriptionTrialEndsAt: new Date(Date.now() + DAY) },
    { professionalLimit: null, subscriptionTrialEndsAt: new Date(Date.now() + DAY) },
    { professionalLimit: 3, subscriptionTrialEndsAt: new Date(Date.now() - DAY), billingInvoiceUrl: null },
  ]) {
    const trial = fixture(fields)
    assert.equal((await trial.run()).body.checked, 0)
    assert.equal(trial.emails.length, 0)
    assert.equal(trial.writes.length, 0)
  }
  const completed = fixture({ professionalLimit: 10, subscriptionTrialEndsAt: new Date(Date.now() - 16 * DAY) })
  assert.equal((await completed.run()).body.notified, 1)
  const legacy = fixture({ billingInvoiceUrl: null, onboardingDone: false })
  assert.equal((await legacy.run()).body.notified, 1)
  const trialRace = fixture()
  trialRace.afterClaim = () => { trialRace.business.subscriptionTrialEndsAt = new Date(Date.now() + DAY) }
  assert.equal((await trialRace.run()).body.suspended, 0)
  assert.equal(trialRace.emails.length, 0)
  assert.equal(trialRace.writes.length, 0)
  console.log('PASS pending, running and newly activated trials skip billing, expired invoiced trials and legacy accounts remain billable')

  const overlap = fixture()
  let enter, finish
  const entered = new Promise(resolve => { enter = resolve })
  const held = new Promise(resolve => { finish = resolve })
  overlap.send = async () => { enter(); await held }
  const first = overlap.run()
  await entered
  const second = await overlap.otherRun()
  finish()
  const result = await first
  assert.equal(overlap.emails.length, 1)
  assert.match(overlap.emails[0].idempotencyKey, /^billing-due:v1:[0-9a-f]{64}$/)
  assert.equal(result.body.notified + second.body.notified, 1)
  assert.equal(result.body.suspended + second.body.suspended, 1)
  assert.equal(overlap.business.billingStatus, 'RESTANT')
  assert.equal(overlap.business.accountActive, false)
  assert(overlap.business.billingDueNotifiedAt instanceof Date)
  await overlap.run()
  assert.equal(overlap.emails.length, 1)

  const paid = fixture()
  paid.send = async () => Object.assign(paid.business, {
    billingStatus: 'PLATIT', billingPaidAt: new Date(), billingIpayPaymentState: 'DEPOSITED',
  })
  assert.equal((await paid.run()).body.suspended, 0)
  assert.equal(paid.business.billingStatus, 'PLATIT')
  assert.equal(paid.business.accountActive, true)
  assert.equal(paid.business.billingDueNotifiedAt, null)

  const recentlyPaid = fixture({ billingIpayPaymentState: 'DEPOSITED' })
  for (const billingIpayPaymentState of ['REGISTERING', 'REGISTERED', 'VERIFYING', 'REVIEW_REQUIRED']) {
    const verifying = fixture({ billingIpayPaymentState })
    await verifying.run()
    assert.equal(verifying.writes.length, 0)
    assert.equal(verifying.emails.length, 0)
  }
  assert.equal((await recentlyPaid.run()).body.checked, 0)
  assert.equal(recentlyPaid.emails.length, 0)
  assert.equal(recentlyPaid.business.accountActive, true)

  const changed = fixture()
  changed.send = async () => Object.assign(changed.business, {
    billingInvoiceUrl: 'signal:new-invoice', billingInvoiceExternalId: 'new-invoice',
    billingDueAt: new Date(Date.now() + DAY), billingAmount: 140,
  })
  assert.equal((await changed.run()).body.suspended, 0)
  assert.equal(changed.business.billingStatus, 'NEPLATIT')
  assert.equal(changed.business.billingDueNotifiedAt, null)

  const before = fixture()
  before.afterClaim = () => Object.assign(before.business, { billingStatus: 'PLATIT', billingPaidAt: new Date() })
  await before.run()
  assert.equal(before.emails.length, 0)
  assert.equal(before.business.accountActive, true)
  assert.equal(before.receipts.size, 0)

  const failed = fixture({ billingDueAt: new Date(Date.now() - DAY) })
  failed.send = async () => { throw new Error('synthetic provider rejection') }
  assert.equal((await failed.run()).body.notified, 0)
  assert.equal(failed.receipts.size, 0)
  assert.equal(failed.business.billingDueNotifiedAt, null)
  failed.send = undefined
  assert.equal((await failed.run()).body.notified, 1)
  assert.equal(failed.emails[0].idempotencyKey, failed.emails[1].idempotencyKey)
  assert.equal(failed.business.accountActive, true)

  const repaired = fixture()
  repaired.beforeWrite = data => { if (data.billingDueNotifiedAt) throw new Error('synthetic stamp write failure') }
  await assert.rejects(repaired.run(), /stamp write failure/)
  assert.equal(repaired.emails.length, 1)
  assert.equal([...repaired.receipts.values()][0].status, 'DONE')
  repaired.beforeWrite = undefined
  await repaired.run()
  assert.equal(repaired.emails.length, 1)
  assert(repaired.business.billingDueNotifiedAt instanceof Date)

  const stale = fixture()
  stale.afterClaim = () => { throw new Error('synthetic process exit') }
  await assert.rejects(stale.run(), /process exit/)
  const receipt = [...stale.receipts.values()][0]
  receipt.leaseUntil = new Date(Date.now() - 1000)
  stale.afterClaim = undefined
  assert.equal((await stale.run()).body.notified, 1)
  assert.equal(stale.emails.length, 1)
  assert.equal(receipt.status, 'DONE')

  const ownerMissing = fixture({ users: [] })
  await ownerMissing.run()
  assert.equal(ownerMissing.emails.length, 0)
  assert.equal(ownerMissing.receipts.size, 0)
  ownerMissing.business.users = [{ email: 'owner@example.invalid' }]
  await ownerMissing.run()
  assert.equal(ownerMissing.emails.length, 1)

  // Exercise the real email wrapper, with no network/credential access.
  let sent
  const previous = process.env.RESEND_API_KEY
  process.env.RESEND_API_KEY = 'synthetic-test-key'
  try {
    const email = load('lib/email.ts', {
      resend: { Resend: class { constructor() { this.emails = { send: async (body, options) => { sent = { body, options }; return { error: null } } } } } },
    })
    await email.sendBillingDueEmail(overlap.emails[0])
    assert.equal(sent.options.idempotencyKey, overlap.emails[0].idempotencyKey)
  } finally {
    if (previous === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = previous
  }
  console.log('PASS billing cron: dual-host overlap, sequential retry, paid/changed invoice races, retryable failures, completed receipt recovery, stale lease, missing owner and Resend idempotency key')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
