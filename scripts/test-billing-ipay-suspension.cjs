const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function fixture({ suspendedDuringBank = false, manualDisabled = false } = {}) {
  const row = {
    id: 'synthetic-business', billingStatus: 'NEPLATIT', billingAmount: 119,
    billingCurrency: 'RON', billingInvoiceExternalId: 'test-invoice',
    billingInvoiceUrl: 'signal:test-invoice', billingIpayInvoiceReference: 'test-invoice',
    billingIpayOrderId: 'synthetic-order-id', billingIpayOrderNumber: 'test-order',
    billingIpayAmountMinor: 11900, billingIpayCurrency: 946,
    billingIpayPaymentState: 'REGISTERED', billingSuspendedAt: null, accountActive: !manualDisabled,
  }
  const snapshot = structuredClone(row)
  const business = {
    findUnique: async () => structuredClone(row),
    updateMany: async ({ where, data }) => {
      const match = Object.entries(where).every(([key, value]) => {
        if (value?.in) return value.in.includes(row[key])
        if (value && typeof value === 'object' && 'not' in value) return row[key] !== value.not
        return row[key] === value
      })
      if (!match) return { count: 0 }
      Object.assign(row, data)
      return { count: 1 }
    },
  }
  const tx = { business, launchEnrollment: { findUnique: async () => null }, launchBillingPeriod: { count: async () => 0 } }
  const prisma = { business, $transaction: async callback => callback(tx) }
  const mocks = {
    '@/lib/prisma': { prisma },
    '@/lib/billing-invoice': { amountToMinorUnits: amount => Math.round(amount * 100), getInvoiceReference: r => r.billingInvoiceExternalId },
    '@/lib/billing-ipay': {
      getIpayInvoiceStatus: async () => {
        if (suspendedDuringBank) Object.assign(row, { billingStatus: 'RESTANT', accountActive: false, billingSuspendedAt: new Date() })
        return { orderStatus: 2 }
      },
      isIpayInvoiceConfirmed: () => true,
      isIpayInvoiceTerminalFailure: () => false,
      canReconcilePlatformIpay: () => true,
      isPlatformIpayConfigured: () => true,
    },
    '@/lib/launch-campaign': { lockLaunchBusiness: async () => {} },
  }
  const code = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib/billing-ipay-reconciliation.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  const moduleRef = { exports: {} }
  new Function('require', 'module', 'exports', code)(name => name in mocks ? mocks[name] : require(name), moduleRef, moduleRef.exports)
  return { row, reconcile: () => moduleRef.exports.reconcileIpayBusiness(snapshot) }
}

async function main() {
  const overlapping = fixture({ suspendedDuringBank: true })
  assert.equal(await overlapping.reconcile(), 'confirmed')
  assert.equal(overlapping.row.billingStatus, 'PLATIT')
  assert.equal(overlapping.row.billingIpayPaymentState, 'DEPOSITED')
  assert.equal(overlapping.row.accountActive, true)
  assert.equal(overlapping.row.billingSuspendedAt, null)

  const disabled = fixture({ manualDisabled: true })
  assert.equal(await disabled.reconcile(), 'confirmed')
  assert.equal(disabled.row.billingStatus, 'PLATIT')
  assert.equal(disabled.row.accountActive, false)
  assert.equal(disabled.row.billingSuspendedAt, null)
  console.log('PASS iPay: bank confirms after daily auto-suspension; manual disable preserved')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
