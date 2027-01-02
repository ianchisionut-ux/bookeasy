const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const ts = require('typescript')

function load(file, mocks = {}) {
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(__dirname, '../lib', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  new Function('require', 'exports', outputText)(name => {
    assert.ok(Object.hasOwn(mocks, name), 'Unexpected dependency ' + name)
    return mocks[name]
  }, exports)
  return exports
}

const marketplace = load('public-marketplace.ts', {
  './business-categories': load('business-categories.ts'),
  './romanian-cities': { ROMANIAN_CITIES: [] },
})
const now = new Date('2027-01-03T10:00:00Z')
const day = n => new Date(+now + n * 86400000)
function matches(row, where = {}) {
  return Object.entries(where).every(([key, value]) => {
    if (key === 'AND') return value.every(w => matches(row, w))
    if (key === 'OR') return value.some(w => matches(row, w))
    const actual = row[key]
    if (value === null || typeof value !== 'object') return actual === value
    return Object.entries(value).every(([op, target]) => {
      if (op === 'in') return target.includes(actual)
      if (op === 'not') return actual !== null && actual !== target
      if (actual == null) return false
      if (op === 'gt') return actual > target
      if (op === 'gte') return actual >= target
      if (op === 'lt') return actual < target
      if (op === 'lte') return actual <= target
      throw new Error('Unsupported predicate ' + op)
    })
  })
}
function fixture(rows, bookings = [], requests = []) {
  const count = list => ({ where } = {}) => list.filter(row => matches(row, where)).length
  const prisma = {
    $transaction: async queries => Promise.all(queries),
    booking: { count: count(bookings) },
    accessRequest: { count: count(requests) },
    business: {
      count: count(rows),
      findMany({ where, orderBy, take, select }) {
        assert.ok(take > 0 && take <= 6)
        const keys = Object.keys(select)
        assert.ok(keys.every(k => ['id', 'name', 'city', 'onboardingDone', 'publicListed', 'createdAt', 'billingDueAt', 'subscriptionTrialEndsAt'].includes(k)))
        return rows.filter(r => matches(r, where)).sort((a, b) => {
          for (const order of orderBy) {
            const [[key, dir]] = Object.entries(order)
            if (a[key] < b[key]) return dir === 'asc' ? -1 : 1
            if (a[key] > b[key]) return dir === 'asc' ? 1 : -1
          }
          return 0
        }).slice(0, take).map(row => Object.fromEntries(keys.map(k => [k, row[k]])))
      },
    },
  }
  return load('superadmin-overview.ts', { './prisma': { prisma }, './public-marketplace': marketplace }).getAdminOverview(now)
}

async function main() {
  assert.deepEqual(await fixture([]), {
    businesses: 0, publicBusinesses: 0, incomplete: 0, upcomingBookings: 0, expiringTrials: 0,
    overdue: 0, unhandledRequests: 0, recent: [], attention: [],
  })
  const rows = []
  function add(id, fields = {}) {
    rows.push({
      id, name: id, city: null, category: 'SALON', accountActive: true, publicListed: true,
      onboardingDone: true, createdAt: day(rows.length - 30), professionalLimit: null,
      billingDueAt: null, billingInvoiceUrl: null, billingPaidAt: null, billingStatus: 'NEPLATIT',
      billingIpayPaymentState: null, subscriptionTrialEndsAt: null, ...fields,
    })
  }
  const late = { billingInvoiceUrl: 'invoice', billingDueAt: day(-1) }
  add('old', { ...late, onboardingDone: false, billingDueAt: day(-5) })
  add('first', { onboardingDone: false })
  add('second', { onboardingDone: false, publicListed: false })
  add('pending', { ...late, onboardingDone: false, professionalLimit: 3 })
  add('late', { ...late, billingStatus: 'RESTANT', subscriptionTrialEndsAt: now })
  add('week', { subscriptionTrialEndsAt: day(7) })
  add('soon', { ...late, subscriptionTrialEndsAt: day(1) })
  add('later', { subscriptionTrialEndsAt: day(8) })
  add('inactive', { accountActive: false, subscriptionTrialEndsAt: day(2) })
  add('paid', { ...late, billingPaidAt: now })
  add('settled', { ...late, billingIpayPaymentState: 'DEPOSITED' })
  add('no-invoice', { billingDueAt: day(-2), category: 'MUZICA' })
  add('today', { ...late, billingDueAt: now })
  const result = await fixture(rows, [
    { startAt: day(-1), status: 'CONFIRMED' }, { startAt: now, status: 'PENDING' },
    { startAt: day(6), status: 'CONFIRMED' }, { startAt: day(7), status: 'PENDING' },
    { startAt: day(2), status: 'CANCELLED' },
  ], [{ status: 'NEW' }, { status: 'CONTACTED' }])
  const { recent, attention, ...counts } = result
  assert.deepEqual(counts, { businesses: 13, publicBusinesses: 10, incomplete: 4, upcomingBookings: 2, expiringTrials: 2, overdue: 2, unhandledRequests: 1 })
  const { adminBusinessWhere } = load('superadmin-overview.ts', { './prisma': {}, './public-marketplace': marketplace })
  const filter = (phase, unpaid = false) => rows.filter(row => matches(row, adminBusinessWhere(phase, now, unpaid))).map(row => row.id)
  assert.equal(filter('public').length, counts.publicBusinesses)
  assert.equal(filter('onboarding').length, counts.incomplete)
  assert.deepEqual(filter('expiring'), ['week', 'soon'])
  assert.deepEqual(filter('overdue'), ['old', 'late'])
  assert.deepEqual(filter('overdue', true), ['old', 'late'])
  assert.deepEqual(filter('expiring', true), [])
  assert.deepEqual(filter('onboarding', true), ['old', 'first', 'second'])
  assert.deepEqual(filter('public', true), ['old', 'first', 'late', 'today'])
  assert.deepEqual(filter('', true), ['old', 'first', 'second', 'late', 'no-invoice', 'today'])
  assert.equal(filter('unknown').length, counts.businesses)
  assert.deepEqual(recent.map(r => r.id), ['today', 'no-invoice', 'settled', 'paid', 'inactive'])
  assert.ok(recent.every(r => r.createdAt instanceof Date))
  assert.deepEqual(attention.map(r => [r.id, r.kind, r.date]), [
    ['old', 'overdue', day(-5)], ['late', 'overdue', day(-1)], ['soon', 'trial', day(1)],
    ['week', 'trial', day(7)], ['first', 'setup', day(-29)], ['second', 'setup', day(-28)],
  ])
  console.log('PASS superadmin overview: visibility, 7-day windows, billing exclusions, priority, deduplication and bounded lists')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
