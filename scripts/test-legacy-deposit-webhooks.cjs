const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const { Prisma } = require('@prisma/client')

function load(file, mocks = {}) {
  const moduleRef = { exports: {} }
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
  new Function('require', 'module', 'exports', code)(name => name in mocks ? mocks[name] : require(name), moduleRef, moduleRef.exports)
  return moduleRef.exports
}

let depositPaid = false
let depositPaymentReviewReason = null
let failDatabase = false
let writes = 0
let euplatescIsLive = true
let tickets = 0
const service = { name: 'Consultație', depositAmount: new Prisma.Decimal('50.00'), price: new Prisma.Decimal('120.00') }
const booking = {
  id: 'booking-1', businessId: 'business-1', status: 'PENDING', channel: 'WEB',
  customer: { phone: '0700000000' }, service, business: { channels: [] },
}
const prisma = {
  business: { findUnique: async () => ({ id: 'business-1', netopiaPublicKey: 'key', netopiaPosSignature: 'pos', euplatescMerchantId: 'merchant', euplatescSecretKey: 'secret', euplatescIsLive }) },
  booking: {
    findFirst: async () => ({ ...booking, depositPaid, depositPaymentReviewReason }),
    updateMany: async ({ where, data }) => {
      if (failDatabase) throw new Error('database unavailable')
      if (depositPaid || where.businessId !== booking.businessId || (where.status && where.status !== booking.status) || (where.depositPaymentReviewReason === null && depositPaymentReviewReason !== null)) return { count: 0 }
      if ('depositPaid' in data) depositPaid = data.depositPaid
      if ('depositPaymentReviewReason' in data) depositPaymentReviewReason = data.depositPaymentReviewReason
      if (data.status) booking.status = data.status
      writes++
      return { count: 1 }
    },
  },
  supportTicket: { create: async () => { tickets++; return { id: `ticket-${tickets}` } } },
  $transaction: async callback => callback(prisma),
}
const validation = load('lib/legacy-deposit-webhook.ts', { '@/lib/prisma': { prisma } })
const common = {
  'next/server': { NextResponse: Response },
  '@/lib/business-public-slug': { resolvePublicSlug: async slug => slug },
  '@/lib/prisma': { prisma },
  '@/lib/crypto': { decrypt: value => value },
  '@/lib/legacy-deposit-webhook': validation,
}
const netopia = load('app/api/webhooks/netopia/[slug]/route.ts', {
  ...common, 'netopia-payment2': { Ipn: class { async verify() { return { errorType: 0, status: 3 } } } },
})
const euplatesc = load('app/api/webhooks/euplatesc/[slug]/route.ts', {
  ...common, 'euplatesc': { EuPlatesc: class { checkResponse() { return { response: 'complete' } } } },
  '@/lib/channel-senders': { sendMessage: async () => {} },
})
const params = { params: Promise.resolve({ slug: 'business' }) }
const netopiaRequest = (amount = 50, currency = 'RON') => new Request('https://bookeasy.ro/api/webhooks/netopia/business', {
  method: 'POST', headers: { 'verification-token': 'test' },
  body: JSON.stringify({ order: { orderID: booking.id, amount, currency }, payment: { amount, currency } }),
})
const euplatescRequest = (amount = '50.00', currency = 'RON') => new Request('https://bookeasy.ro/api/webhooks/euplatesc/business', {
  method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams({ amount, curr: currency, invoice_id: booking.id, fp_hash: 'test' }),
})

async function exercise(name, route, request) {
  depositPaid = false
  booking.status = 'PENDING'
  depositPaymentReviewReason = null
  failDatabase = false
  writes = 0
  tickets = 0
  assert.equal((await route.POST(request('1.00'), params)).status, 200)
  assert.equal((await route.POST(request('50.00', 'EUR'), params)).status, 200)
  assert.equal(depositPaid, false)
  assert.equal(tickets, 1, 'a mismatched historical payment must create only one manual review')
  depositPaymentReviewReason = null
  writes = 0
  failDatabase = true
  assert.equal((await route.POST(request('50.00'), params)).status, 500)
  assert.equal(depositPaid, false)
  failDatabase = false
  assert.equal((await route.POST(request('50.00'), params)).status, 200)
  assert.equal(depositPaid, true)
  assert.equal(booking.status, 'CONFIRMED')
  assert.equal((await route.POST(request('50.00'), params)).status, 200)
  assert.equal(writes, 1)
  console.log(`PASS ${name}: mismatch review, DB retry and idempotent confirmation`)
}

async function main() {
  const originalError = console.error
  console.error = () => {} // expected validation and simulated database failures
  try {
  assert.doesNotThrow(() => validation.assertDepositPayment({ depositAmount: null, price: new Prisma.Decimal('50.00') }, '50.00', 'RON'))
  assert.throws(() => validation.assertDepositPayment({ depositAmount: new Prisma.Decimal('50.00'), price: new Prisma.Decimal('120.00') }, '1.00', 'RON'), validation.PaymentWebhookValidationError)
  await exercise('Netopia', netopia, (amount, currency) => netopiaRequest(Number(amount), currency))
  euplatescIsLive = true
  await exercise('EuPlatesc', euplatesc, euplatescRequest)
  depositPaid = false
  depositPaymentReviewReason = null
  booking.status = 'PENDING'
  euplatescIsLive = false
  assert.equal((await euplatesc.POST(euplatescRequest('50.00'), params)).status, 200)
  assert.equal(depositPaid, false)
  depositPaymentReviewReason = null
  assert.equal((await euplatesc.POST(euplatescRequest('1.00', 'EUR'), params)).status, 200)
  assert.equal(depositPaid, false)
  depositPaymentReviewReason = null
  assert.equal((await euplatesc.POST(euplatescRequest('1.00'), params)).status, 200)
  assert.equal(depositPaid, true)
  console.log('PASS EuPlatesc sandbox: SDK 1.00 RON accepted only in test mode')
  } finally { console.error = originalError }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
