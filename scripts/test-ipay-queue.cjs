const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const businesses = Array.from({ length: 31 }, (_, index) => ({
  id: `business-${index}`, billingStatus: 'NEPLATIT', billingAmount: 50,
  billingCurrency: 'RON', billingInvoiceExternalId: `invoice-${index}`,
  billingIpayInvoiceReference: `invoice-${index}`, billingIpayOrderId: `order-${index}`,
  billingIpayOrderNumber: `number-${index}`, billingIpayAmountMinor: 5000,
  billingIpayCurrency: 946, billingIpayPaymentState: 'REGISTERED',
  billingIpayStartedAt: new Date(Date.now() - 60000 + index), billingIpayNextCheckAt: null,
}))
const seen = []
function matches(row, where) {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'OR') return value.some(branch => matches(row, branch))
    if (value && typeof value === 'object' && !(value instanceof Date)) {
      if ('in' in value) return value.in.includes(row[key])
      if ('not' in value) return row[key] !== value.not
      if ('lte' in value) return row[key] <= value.lte
    }
    return row[key] === value
  })
}
const prisma = {
  business: {
    findFirst: async ({ where }) => businesses.find(row => matches(row, where)),
    findMany: async ({ where, orderBy, take }) => {
      assert.equal(orderBy[0].billingIpayNextCheckAt.nulls, 'first')
      return businesses.filter(row => matches(row, where)).sort((a, b) => {
        if (a.billingIpayNextCheckAt === null) return b.billingIpayNextCheckAt === null ? a.billingIpayStartedAt - b.billingIpayStartedAt : -1
        if (b.billingIpayNextCheckAt === null) return 1
        return a.billingIpayNextCheckAt - b.billingIpayNextCheckAt
      }).slice(0, take).map(row => ({ ...row }))
    },
    updateMany: async ({ where, data }) => {
      const row = businesses.find(item => matches(item, where))
      if (!row) return { count: 0 }
      Object.assign(row, data)
      return { count: 1 }
    },
  },
}
const mocks = {
  '@/lib/prisma': { prisma },
  '@/lib/billing-invoice': { amountToMinorUnits: amount => Math.round(amount * 100), getInvoiceReference: row => row.billingInvoiceExternalId },
  '@/lib/billing-ipay': {
    getIpayInvoiceStatus: async row => { seen.push(row.id); return { orderStatus: 0 } },
    isIpayInvoiceConfirmed: () => false, isIpayInvoiceTerminalFailure: () => false,
    canReconcilePlatformIpay: () => true,
  },
  '@/lib/launch-campaign': { lockLaunchBusiness: async () => {} },
}
const source = fs.readFileSync(path.join(__dirname, '../lib/billing-ipay-reconciliation.ts'), 'utf8')
const moduleRef = { exports: {} }
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
new Function('require', 'module', 'exports', code)(name => name in mocks ? mocks[name] : require(name), moduleRef, moduleRef.exports)

async function main() {
  const first = await moduleRef.exports.reconcileIpayInvoicePayments()
  assert.equal(first.checked, 6)
  assert.equal(first.pending, true)
  assert.equal(seen.length, 6)
  assert.ok(businesses[0].billingIpayNextCheckAt instanceof Date)
  const firstDue = businesses[0].billingIpayNextCheckAt.getTime()
  // Model a slow previous batch: already checked invoices are due again.
  // PostgreSQL would sort NULL last unless the query explicitly asks for first.
  for (const row of businesses.slice(0, 6)) row.billingIpayNextCheckAt = new Date(Date.now() - 1000)
  const second = await moduleRef.exports.reconcileIpayInvoicePayments()
  assert.equal(second.checked, 6)
  assert.equal(seen[6], 'business-6')
  assert.ok(firstDue > Date.now(), 'pending reconciliation must preserve the next check')
  for (const row of businesses) row.billingIpayNextCheckAt = new Date(Date.now() + 60000)
  const cooldown = await moduleRef.exports.reconcileIpayInvoicePayments()
  assert.equal(cooldown.checked, 0)
  assert.equal(cooldown.pending, true)
  for (const row of businesses) row.billingIpayPaymentState = 'DECLINED'
  Object.assign(businesses[0], { billingIpayPaymentState: 'REGISTERING', billingIpayOrderId: null, billingIpayStartedAt: new Date(0) })
  Object.assign(businesses[1], { billingIpayPaymentState: 'VERIFYING', billingIpayStartedAt: new Date(0), billingIpayNextCheckAt: null })
  const review = await moduleRef.exports.reconcileIpayInvoicePayments()
  assert.equal(review.pending, false)
  assert.equal(businesses[0].billingIpayPaymentState, 'REVIEW_REQUIRED')
  assert.equal(businesses[1].billingIpayPaymentState, 'REVIEW_REQUIRED')
  console.log('PASS iPay: NULL-first fairness and pending next-check preservation')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
