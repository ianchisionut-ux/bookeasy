const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')
const { NextRequest } = require('next/server')

const fakeId = '11111111-2222-3333-4444-555555555555'
const attempt = {
  id: 'qa', billingStatus: 'NEPLATIT', billingIpayOrderNumber: 'BE-synthetic',
  billingIpayOrderId: null, billingInvoiceUrl: 'bucket-1', billingIpayInvoiceReference: 'upload:1',
  billingAmount: 79, billingCurrency: 'RON', billingIpayCurrency: 946, billingIpayAmountMinor: 7900,
  billingIpayPaymentState: 'REVIEW_REQUIRED', billingIpayStartedAt: new Date(0), billingNote: 'Initial',
}
let row = { ...attempt }, role = false, bankMatches = false, signalled = 0, checks = 0
const mocks = {
  '@/lib/auth': { auth: async () => ({ userId: 'qa-reviewer', isSuperAdmin: role }) },
  '@/lib/prisma': { prisma: { business: { updateMany: async ({ where, data }) => {
    if (!Object.entries(where).every(([key, value]) => row[key] === value)) return { count: 0 }
    Object.assign(row, data)
    return { count: 1 }
  } } } },
  '@/lib/rate-limit': { rateLimit: async () => ({ allowed: true }) },
  '@/lib/billing-invoice': { amountToMinorUnits: n => n * 100, getInvoiceReference: () => 'upload:1' },
  '@/lib/billing-ipay': {
    canReconcilePlatformIpay: () => true, getIpayInvoiceStatus: async () => ({}), invoiceIdentity: () => ({}),
    IPAY_ATTEMPT_TTL_MS: 1800000, signalIpayReconciliation: async () => { signalled++ },
  },
  '@/lib/payments/ipay': { isIpayOrderIdentityMatch: () => bankMatches },
  '@/lib/billing-ipay-reconciliation': {
    loadIpayBusiness: async () => ({ ...row }), reconcileIpayBusiness: async () => { checks++; return 'pending' },
  },
}
const path = 'app/api/superadmin/businesses/[id]/ipay/route.ts'
const js = ts.transpileModule(fs.readFileSync(path, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
const route = {}
new Function('require', 'exports', js)(name => mocks[name] ?? require(name), route)
const url = 'https://bookeasy.ro/api/superadmin/businesses/qa/ipay'
const params = { params: Promise.resolve({ id: 'qa' }) }
const check = { action: 'check', orderNumber: attempt.billingIpayOrderNumber, orderId: fakeId }
const release = { action: 'release', orderNumber: check.orderNumber, typedOrder: check.orderNumber, bankReference: 'QA-12345', confirmedAbsent: true }
const post = (body, origin = 'https://bookeasy.ro') => route.POST(new NextRequest(url, { method: 'POST', headers: { origin }, body: JSON.stringify(body) }), params)
async function main() {
  assert.equal((await route.GET(new NextRequest(url), params)).status, 403)
  assert.equal((await post(release)).status, 403)
  role = true
  assert.equal((await post(release, 'https://other.invalid')).status, 403)
  assert.equal((await post({ ...release, confirmedAbsent: false })).status, 409)
  assert.equal((await post({ ...release, typedOrder: 'wrong' })).status, 409)
  assert.equal((await post({ ...release, bankReference: '' })).status, 409)
  row.billingIpayStartedAt = new Date()
  assert.equal((await post(release)).status, 409)
  row = { ...attempt }
  assert.equal((await post(check)).status, 409)
  assert.equal(row.billingIpayOrderId, null)
  bankMatches = true
  assert.equal((await post(check)).status, 200)
  assert.equal(row.billingIpayOrderId, fakeId)
  assert.equal(row.billingStatus, 'NEPLATIT')
  assert.equal(checks, 1)
  assert.equal(signalled, 1)
  row.billingIpayPaymentState = 'REVIEW_REQUIRED'
  assert.equal((await post(release)).status, 409)
  row = { ...attempt }
  assert.equal((await post(release)).status, 200)
  assert.equal(row.billingStatus, 'NEPLATIT')
  assert.equal(row.billingIpayPaymentState, 'DECLINED')
  assert.ok(row.billingNote.includes('Initial') && row.billingNote.includes('QA-12345'))
  assert.equal((await post(release)).status, 409)
  console.log('PASS: supervised lost order recovery, authorization, bank identity and no duplicate release')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
