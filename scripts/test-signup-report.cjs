const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const { PGlite } = require('@electric-sql/pglite')

const read = file => fs.readFileSync(path.resolve(__dirname, '..', file), 'utf8')
function load(file, dependencies = {}) {
  const code = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const exports = {}
  new Function('require', 'exports', code)(name => {
    assert.ok(Object.hasOwn(dependencies, name), 'Unexpected dependency ' + name)
    return dependencies[name]
  }, exports)
  return exports
}

const logic = load('lib/signup-report.ts')
const now = new Date('2027-01-01T22:30:00Z')
const normalize = filters => logic.normalizeSignupFilters(filters, now)
const normal = normalize({})
assert.deepEqual(normal, {
  from: '2026-12-04', to: '2027-01-02', days: 30, minDate: '2026-01-02',
  maxDate: '2027-01-02', promo: '', campaign: '',
})
assert.equal(normalize({ from: '2021-01-01', to: '2034-01-01' }).days, 366)
assert.equal(normalize({ from: '2026-03-30', to: '2026-03-28' }).days, 3)
assert.equal(normalize({ from: '2026-10-24', to: '2026-10-26' }).days, 3)
assert.equal(normalize({ to: '2026-12-01' }).from, '2026-11-02')
assert.equal(logic.shiftReportDate('2024-02-28', 1), '2024-02-29')
assert.deepEqual(normalize({
  from: '2026-02-29', to: ['bad'], campaign: "a' OR true", promo: 'x'.repeat(65),
}), normal)
assert.equal(normalize({ promo: 'Ab_C-D' }).promo, 'AB_C-D')
assert.equal(logic.normalizeSignupFilters({}, new Date('2026-06-05T21:15:00Z')).to, '2026-06-06')

async function test() {
  const db = new PGlite()
  let reads = 0
  const prisma = {
    async $queryRaw(parts, ...values) {
      reads++
      const sql = parts.join('?')
      assert.doesNotMatch(sql, /\b(DELETE|INSERT|CREATE|UPDATE|DROP|TRUNCATE)\b/i)
      assert.ok(values.every(value => typeof value === 'string' && /^[0-9A-Z_-]{0,64}$/.test(value)))
      const query = parts.reduce((s, part, index) => s + (index ? '$' + index : '') + part, '')
      return (await db.query(query, values)).rows
    },
  }
  const { getSignupReport } = load('lib/signup-report-server.ts', {
    './signup-report': { ...logic, normalizeSignupFilters: normalize },
    './prisma': { prisma },
  })
  try {
    await db.exec(read('prisma/migrations/20261105110000_signup_funnel/migration.sql'))
    const empty = await getSignupReport()
    assert.equal(reads, 1)
    assert.equal(empty.daily.length, 30)
    assert.equal(empty.firstTrackedDate, null)
    assert.equal(empty.previous, null)
    assert.equal(empty.pairCount, 0)
    assert.deepEqual(empty.options, { promos: ['DIRECT'], campaigns: ['NONE'] })

    await db.exec(`
      INSERT INTO "SignupFunnelDaily" VALUES
        ('2026-01-01','EXPIRED','EXPIRED','view',200),
        ('2026-11-04','DIRECT','NONE','view',4),
        ('2026-12-03','WELCOME','SOCIAL','created',1),
        ('2026-12-04','DIRECT','NONE','view',12),
        ('2026-12-04','DIRECT','NONE','start',8),
        ('2026-12-04','DIRECT','NONE','blocked',3),
        ('2026-12-04','DIRECT','NONE','submit',7),
        ('2026-12-04','DIRECT','NONE','rejected',1),
        ('2026-12-04','DIRECT','NONE','connection_error',1),
        ('2026-12-04','DIRECT','NONE','created',5),
        ('2026-12-04','WELCOME','SOCIAL','created',3),
        ('2027-01-02','WELCOME','SOCIAL','created',4),
        ('2027-01-02','WELCOME','NONE','created',1),
        ('2027-01-02','WELCOME','NONE','other',4),
        ('2027-01-03','FUTURE','FUTURE','view',200)
    `)
    const report = await getSignupReport()
    assert.equal(report.firstTrackedDate, '2026-11-04')
    assert.deepEqual(report.totals, {
      view: 12, start: 8, blocked: 3, submit: 7, rejected: 1, connection_error: 1, created: 13,
    })
    assert.deepEqual(report.options, { promos: ['DIRECT', 'WELCOME'], campaigns: ['NONE', 'SOCIAL'] })
    assert.equal(report.daily[0].day, normal.from)
    assert.equal(report.daily[0].created, 8)
    assert.equal(report.daily[1].created, 0)
    assert.equal(report.daily.at(-1).day, normal.to)
    assert.equal(report.daily.at(-1).created, 5)
    assert.equal(report.previous.from, '2026-11-04')
    assert.equal(report.previous.to, '2026-12-03')
    assert.equal(report.previous.totals.view, 4)
    assert.equal(report.previous.totals.created, 1)
    assert.equal(report.pairCount, 3)
    assert.equal(report.pairs[0].created, 7)
    assert.equal(report.pairs[0].utmCampaign, 'SOCIAL')
    assert.doesNotThrow(() => JSON.stringify(report))

    const direct = await getSignupReport({ promo: 'direct', campaign: 'none' })
    assert.equal(direct.totals.created, 5)
    assert.equal(direct.pairCount, 1)
    assert.equal(direct.previous.totals.created, 0)
    assert.equal((await getSignupReport({ promo: 'welcome' })).totals.created, 8)
    assert.equal((await getSignupReport({ campaign: 'none' })).totals.created, 6)
    assert.equal((await getSignupReport({ from: '2026-12-03' })).previous, null)
    const single = await getSignupReport({ from: normal.to, to: normal.to })
    assert.equal(single.days, 1)
    assert.equal(single.previous.from, '2027-01-01')
    assert.equal(single.previous.totals.view, 0)

    await db.exec(`
      INSERT INTO "SignupFunnelDaily"
        SELECT '2027-01-02'::date, 'P' || n, 'C' || n, 'view', 1 FROM generate_series(1,270) n
    `)
    const all = await getSignupReport({ from: normal.minDate })
    assert.equal(all.daily.length, 366)
    assert.equal(all.previous, null)
    assert.equal(all.pairs.length, 250)
    assert.equal(all.pairCount, 273)
    assert.equal(all.totals.view, 286)
    assert.equal(all.totals.created, 14)
    assert.ok(all.options.promos.length <= 251)
    assert.ok(all.options.campaigns.length <= 251)
    const selected = await getSignupReport({ promo: 'P99', campaign: 'C99' })
    assert.equal(selected.totals.view, 1)
    assert.ok(selected.options.promos.includes('P99'))
    assert.ok(selected.options.campaigns.includes('C99'))
    console.log('PASS signup report: Bucharest dates, retention, filtering, comparison, totals and capped PostgreSQL breakdown')
  } finally {
    await db.close()
  }
}

test().catch(error => {
  console.error(error)
  process.exitCode = 1
})
