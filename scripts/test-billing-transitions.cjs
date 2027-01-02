const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function load(file, mocks) {
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => name in mocks ? mocks[name] : require(name), module, module.exports)
  return module.exports
}

const response = { NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) } }
const admin = { auth: async () => ({ isSuperAdmin: true }) }
const capacity = load('lib/professional-capacity.ts', { './launch-campaign': { lockLaunchBusiness: async () => {} } })
// Exercise the actual payment guards and reset logic. No bank or invoice client runs.
const billingIpay = load('lib/billing-ipay.ts', {
  './billing-ipay-cron': {},
  '@opennextjs/cloudflare': {},
  '@/lib/billing-invoice': {},
  '@/lib/payments/ipay': {},
})

async function testSubtotalAndVat() {
  const business = {
    id: 'business-1', billingIpayOrderId: null, billingIpayPaymentState: null,
    category: 'SALON', billingSuspendedAt: null, billingDueAt: new Date('2026-12-01T12:00:00Z'),
    billingInvoiceUrl: null, billingAmount: 121, billingSubtotal: 100, billingVatRate: 21, billingStatus: 'NEPLATIT',
  }
  let update
  let paymentChanged = false
  const route = load('app/api/superadmin/businesses/[id]/route.ts', {
    'next/server': response,
    '@/lib/prisma': { prisma: {
      business: {
        findUnique: async () => business,
        updateMany: async ({ where, data }) => {
          assert.equal(where.id, business.id)
          assert.equal(where.billingIpayOrderId, business.billingIpayOrderId)
          assert.equal(where.billingIpayPaymentState, business.billingIpayPaymentState)
          if (paymentChanged) return { count: 0 }
          update = data
          return { count: 1 }
        },
      },
      launchEnrollment: { findUnique: async () => null },
    } },
    '@/lib/auth': admin,
    '@/lib/business-categories': { BUSINESS_CATEGORIES: ['SALON', 'CLINICA', 'FITNESS'] },
    '@/lib/billing-ipay': billingIpay,
  })
  const request = data => ({ json: async () => data })
  const params = { params: Promise.resolve({ id: 'business-1' }) }
  const bypass = await route.PATCH(request({ planName: 'Pro' }), params)
  assert.equal(bypass.status, 409)
  assert.equal(update, undefined)
  const changed = await route.PATCH(request({ billingSubtotal: 200, billingVatRate: 21 }), params)
  assert.equal(changed.status, 200)
  assert.equal(update.billingAmount, 242)
  assert(!('professionalLimit' in update))
  assert(!('planName' in update))
  assert.equal(update.billingSubtotal, 200)
  assert.equal(update.billingIpayOrderId, null)
  assert.equal(update.billingIpayPaymentState, null)

  update = null
  paymentChanged = true
  const stale = await route.PATCH(request({ billingSubtotal: 300 }), params)
  assert.equal(stale.status, 409)
  assert.equal(update, null)
  paymentChanged = false

  business.billingIpayPaymentState = 'REGISTERING'
  const inFlight = await route.PATCH(request({ billingSubtotal: 300 }), params)
  assert.equal(inFlight.status, 409)
  assert.match(inFlight.body.error, /iPay/)
  assert.equal(update, null)
  business.billingIpayPaymentState = null
  console.log('PASS pending iPay and concurrent payment changes block amount edits')

  business.billingInvoiceUrl = 'signal:invoice-1'
  update = null
  const protectedInvoice = await route.PATCH(request({ billingSubtotal: 300, billingVatRate: 21 }), params)
  assert.equal(protectedInvoice.status, 409)
  assert.equal(update, null)
  console.log('PASS subtotal/VAT updates gross amount; issued invoice blocks amount changes')

  Object.assign(business, { billingInvoiceUrl: null, billingDueAt: null, professionalLimit: 3, onboardingDone: false, subscriptionTrialEndsAt: null })
  for (const fields of [
    { billingDueAt: new Date().toISOString() }, { billingAmount: 1 }, { billingSubtotal: null },
    { billingVatRate: 19 }, { billingStatus: 'PLATIT' },
  ]) {
    assert.equal((await route.PATCH(request(fields), params)).status, 409)
    assert.equal(update, null)
  }
  const end = new Date(Date.now() + 30 * 86400000)
  Object.assign(business, { onboardingDone: true, billingDueAt: end, subscriptionTrialEndsAt: end })
  assert.equal((await route.PATCH(request({ billingDueAt: null }), params)).status, 409)
  assert.equal((await route.PATCH(request({ billingStatus: 'RESTANT' }), params)).status, 409)
  assert.equal(update, null)
  assert.equal((await route.PATCH(request({
    billingLegalName: 'Example SRL', billingStatus: 'NEPLATIT', billingSubtotal: 100, billingVatRate: 21,
    billingDueAt: end.toISOString().slice(0, 10) + 'T12:00:00.000Z',
  }), params)).status, 200)
  assert.deepEqual(update, { billingLegalName: 'Example SRL' })
  business.subscriptionTrialEndsAt = new Date(Date.now() - 86400000)
  assert.equal((await route.PATCH(request({ billingStatus: 'PLATIT' }), params)).status, 200)
  assert.equal(update.billingStatus, 'PLATIT')
  console.log('PASS manual billing protects pending and active trials, preserves exact dates on contact edits and unlocks after expiry')
}

async function testStandardToPro() {
  let update
  let active = 3
  const business = {
    id: 'business-1', planName: 'Standard', billingStatus: 'PLATIT', billingAmount: 121,
    category: 'SALON', professionalLimit: null, subscriptionTrialEndsAt: null,
    billingIpayOrderId: 'order-1', billingIpayPaymentState: 'VERIFYING',
    billingVatRate: 21, billingInvoiceUrl: null, billingSuspendedAt: null, onboardingDone: true,
  }
  const tx = {
    business: { findUnique: async () => business, update: async ({ data }) => { update = data } },
    practitioner: { count: async ({where}) => {
      assert.deepEqual(where, {businessId:business.id, active:true})
      return active
    } },
    launchEnrollment: { findUnique: async () => null },
    billingModeChange: { create: async () => ({}) },
  }
  const route = load('app/api/superadmin/businesses/[id]/billing-mode/route.ts', {
    '@/lib/professional-capacity': capacity,
    'next/server': response,
    '@/lib/auth': admin,
    '@/lib/prisma': { prisma: { $transaction: callback => callback(tx) } },
    '@/lib/billing-ipay': billingIpay,
    '@/lib/plan-pricing': { getPlanPrices: async () => ({ standardMinor: 12100, proMinor: 24200 }) },
    '@/lib/promotion-campaigns': { promotionVersion: () => '', promotionIsOpen: () => true },
    '@/lib/launch-policy': { launchMonth: () => new Date() },
    '@/lib/launch-campaign': { lockLaunchBusiness: async () => {}, syncLaunchInTransaction: async () => {} },
  })
  const upgrade = (mode = 'PRO') => route.POST({
    headers: new Headers({ origin: 'https://bookeasy.ro' }), nextUrl: { origin: 'https://bookeasy.ro' },
    json: async () => ({ mode }),
  }, { params: Promise.resolve({ id: business.id }) })
  const pending = await upgrade()
  assert.equal(pending.status, 409)
  assert.match(pending.body.error, /iPay/)
  assert.equal(update, undefined)
  business.billingIpayPaymentState = 'DEPOSITED'
  const result = await upgrade()
  assert.equal(result.status, 200)
  assert.equal(update.planName, 'Pro')
  assert.equal(update.professionalLimit, 10)
  assert.equal(update.billingAmount, 242)
  assert.equal(update.billingStatus, 'NEPLATIT')
  assert(update.billingDueAt instanceof Date)
  assert.equal(update.billingPaidAt, null)
  assert.equal(update.billingIpayOrderId, null)
  assert.equal(update.billingIpayPaymentState, null)

  business.billingInvoiceUrl = 'signal:standard-invoice'
  update = null
  const invoiceUpgrade = await upgrade()
  assert.equal(invoiceUpgrade.status, 200)
  assert.equal(update.planName, 'Pro')
  assert.equal(update.billingAmount, 242)
  console.log('PASS Standard to PRO applies PRO amount, due date, and unpaid status')

  update = undefined
  business.planName = 'Pro'
  business.professionalLimit = 10
  active = 4
  assert.equal((await upgrade('STANDARD')).status, 409)
  assert.equal(update, undefined)
  active = 3
  business.subscriptionTrialEndsAt = new Date(Date.now() + 86400000)
  assert.equal((await upgrade('STANDARD')).status, 409)
  assert.equal(update, undefined)
  business.subscriptionTrialEndsAt = null
  business.onboardingDone = false
  assert.equal((await upgrade('STANDARD')).status, 409)
  assert.equal(update, undefined)
  business.onboardingDone = true
  business.subscriptionTrialEndsAt = new Date(Date.now() - 86400000)
  assert.equal((await upgrade('STANDARD')).status, 200)
  assert.equal(update.professionalLimit, 3)
  assert.equal(update.subscriptionTrialEndsAt, null)
  business.subscriptionTrialEndsAt = new Date(Date.now() + 86400000)
  assert.equal((await upgrade('FREE')).status, 200)
  assert.equal(update.professionalLimit, null)
  assert.equal(update.subscriptionTrialEndsAt, null)
  console.log('PASS plan transition protects trials and active teams, free plans clear the cap')
}

function invoiceFixture(overrides = {}) {
  const business = {
    id: 'business-1', planName: 'Standard', billingStatus: 'NEPLATIT', billingPaidAt: null,
    billingSubtotal: 100, billingAmount: 121, billingDueAt: new Date('2026-12-01T12:00:00Z'),
    billingInvoiceUrl: null, billingInvoiceExternalId: null, billingInvoiceUploadedAt: null,
    billingLegalName: 'Example SRL', billingAddress: 'Main Street', billingCounty: 'Salaj', billingCity: 'Zalau',
    billingClientType: 'PJ', billingCif: 'RO123456', billingVatRate: 21, billingCurrency: 'RON',
    billingStripeCheckoutSessionId: null, billingStripePaymentIntentId: null,
    ...billingIpay.resetIpayPaymentFields(), ...overrides,
  }
  const state = { business, calls: [] }
  const prisma = {
    $transaction: callback => callback(prisma),
    launchEnrollment: { findUnique: async () => null },
    business: {
      findUnique: async () => structuredClone(business),
      updateMany: async ({ where, data }) => {
        if (data.billingInvoiceUrl) state.beforeSave?.()
        for (const [key, expected] of Object.entries(where)) {
          if (expected instanceof Date ? business[key]?.getTime() !== expected.getTime() : business[key] !== expected) {
            return { count: 0 }
          }
        }
        Object.assign(business, data)
        if (data.billingInvoiceUrl) state.update = data
        return { count: 1 }
      },
    },
  }
  const route = load('app/api/superadmin/businesses/[id]/invoice/generate/route.ts', {
    'next/server': response,
    '@/lib/auth': admin,
    '@/lib/prisma': { prisma },
    '@/lib/rate-limit': { rateLimit: async () => ({ allowed: true }) },
    '@/lib/signal-billing': { createSignalInvoice: async ({ externalId }) => {
      state.calls.push(externalId)
      await state.duringSignal?.()
      return { externalId, reference: 'F-1', total: 121, currency: 'RON', duplicate: false, ...state.signalResult }
    } },
    '@/lib/billing-ipay': billingIpay,
    '@/lib/launch-campaign': { lockLaunchBusiness: async () => {}, refreshLaunchIfDue: async () => {} },
  })
  state.issue = () => route.POST({}, { params: Promise.resolve({ id: business.id }) })
  return state
}

async function testPaidInvoiceGeneration() {
  const paidAt = new Date('2026-11-01T12:00:00Z')
  const state = invoiceFixture({ billingStatus: 'PLATIT', billingPaidAt: paidAt, billingInvoiceExternalId: 'existing-id' })
  const result = await state.issue()
  const { update } = state
  assert.equal(result.status, 200)
  assert.equal(update.billingStatus, undefined)
  assert.equal(update.billingPaidAt, undefined)
  assert.equal(update.billingAmount, 121)
  assert.deepEqual(state.calls, ['existing-id'])
  assert.equal(state.business.billingInvoiceUrl, 'signal:existing-id')
  console.log('PASS issuing a Signal invoice preserves a previously recorded payment')
}

async function testInvoiceRaces() {
  const upgrade = invoiceFixture()
  upgrade.duringSignal = () => Object.assign(upgrade.business, {
    planName: 'Pro', billingAmount: 242, billingSubtotal: 200, billingDueAt: new Date('2026-12-15T12:00:00Z'),
    billingInvoiceExternalId: null, billingInvoiceUploadedAt: null,
  })
  const stale = await upgrade.issue()
  assert.equal(stale.status, 409)
  assert.match(stale.body.error, /F-1/)
  assert.equal(upgrade.business.billingAmount, 242)
  assert.equal(upgrade.business.billingSubtotal, 200)
  assert.equal(upgrade.business.billingInvoiceUrl, null)
  assert.equal(upgrade.business.billingInvoiceExternalId, null)
  assert.equal(upgrade.calls.length, 1)

  const paidAt = new Date('2026-11-01T12:00:00Z')
  for (const phase of ['duringSignal', 'beforeSave']) {
    const paid = invoiceFixture()
    paid[phase] = () => Object.assign(paid.business, {
      billingStatus: 'PLATIT', billingPaidAt: paidAt, billingIpayOrderId: 'settled', billingIpayPaymentState: 'DEPOSITED',
    })
    const result = await paid.issue()
    assert.equal(result.status, phase === 'duringSignal' ? 200 : 409)
    assert.equal(paid.business.billingStatus, 'PLATIT')
    assert.equal(paid.business.billingPaidAt, paidAt)
    assert.equal(paid.business.billingIpayOrderId, 'settled')
    assert.equal(paid.business.billingIpayPaymentState, 'DEPOSITED')
    assert.equal(paid.business.billingInvoiceUrl, phase === 'duringSignal' ? 'signal:' + paid.calls[0] : null)
  }
  const pending = invoiceFixture({ billingIpayPaymentState: 'REGISTERING' })
  assert.equal((await pending.issue()).status, 409)
  assert.equal(pending.calls.length, 0)
  const unexpected = invoiceFixture({ billingStatus: 'PLATIT', billingPaidAt: paidAt })
  unexpected.signalResult = { total: 140 }
  assert.equal((await unexpected.issue()).status, 409)
  assert.equal(unexpected.business.billingAmount, 121)
  assert.equal(unexpected.business.billingPaidAt, paidAt)
  console.log('PASS late Signal response cannot replace a new plan, overwrite a concurrent payment or clear an ongoing iPay attempt')
}

async function testInvoiceReservation() {
  const state = invoiceFixture()
  let duplicate
  state.duringSignal = async () => {
    state.duringSignal = undefined
    duplicate = await state.issue()
  }
  assert.equal((await state.issue()).status, 200)
  assert.equal(duplicate.status, 409)
  assert.equal((await state.issue()).status, 409)
  assert.equal(state.calls.length, 1)
  const retry = invoiceFixture({ billingInvoiceExternalId: 'stable-id', billingInvoiceUploadedAt: new Date(0) })
  retry.signalResult = { duplicate: true }
  assert.equal((await retry.issue()).status, 200)
  assert.deepEqual(retry.calls, ['stable-id'])
  assert.equal(retry.business.billingInvoiceUrl, 'signal:stable-id')
  console.log('PASS concurrent generation calls Signal once and an expired reservation reuses its external ID')
}

Promise.all([testSubtotalAndVat(), testStandardToPro(), testPaidInvoiceGeneration(), testInvoiceRaces(), testInvoiceReservation()])
  .catch(error => { console.error(error); process.exitCode = 1 })
