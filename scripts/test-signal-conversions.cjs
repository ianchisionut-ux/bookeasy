// Offline: point NODE_PATH at an existing node_modules containing @electric-sql/pglite and typescript, then run node scripts/test-signal-conversions.cjs.
const assert = require('node:assert/strict')
const { createHash, randomBytes } = require('node:crypto')
const fs = require('node:fs')
const ts = require('typescript')
const { PGlite } = require('@electric-sql/pglite')

// No external network or database. Replace only the in-memory digest with a per-test key.
const token = randomBytes(32).toString('hex')
const digest = createHash('sha256').update(token).digest('hex')
function load(file, dependencies = {}) {
  const source = fs.readFileSync(file, 'utf8').replace(/const digest = '[^']+'/, `const digest = '${digest}'`)
  const exports = {}
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  new Function('require', 'exports', code)(name => {
    if (name === 'node:crypto') return require(name)
    if (name in dependencies) return dependencies[name]
    throw new Error('Unexpected dependency ' + name)
  }, exports)
  return exports
}
const campaign = load('lib/signal-campaign.ts')
const tag = 'sig_1234567890abcdef12345678'
const query = new URLSearchParams({ utm_campaign: tag })
const now = Date.parse('2026-12-23T12:23:45.000Z')
const set = campaign.signalCookieUpdate(query, true, now)
const value = set.split(';')[0].split('=')[1]
assert.equal(campaign.discoverRedirect({ utm_campaign: tag, utm_source: 'instagram', token: 'no' }), '/descopera?utm_source=instagram&utm_campaign=' + tag)
assert.equal(campaign.discoverRedirect({}), '/descopera')
assert.match(set, /Max-Age=604800; Path=\/api\/public\/bookings; Secure; SameSite=Lax/)
assert.equal(campaign.signalCookieTag(value, now + 604799999), tag)
assert.equal(campaign.signalCookieTag(value, now + 604800000), null)
assert.equal(campaign.signalCookieTag(value, now - 1), null)
assert.equal(campaign.signalCookieTag(now + '.bookeasy_30_zile_20261214', now), 'bookeasy_30_zile_20261214')
assert.equal(campaign.signalCookieTag(now + '.curiozitati', now), 'curiozitati')
assert.equal(campaign.signalCookieTag(now + '.other', now), null)
assert.equal(campaign.signalCookieUpdate(new URLSearchParams(), true), null)
assert.match(campaign.signalCookieUpdate(query, false), /Max-Age=0/)
assert.match(campaign.signalCookieUpdate(new URLSearchParams('utm_campaign=other'), true), /Max-Age=0/)
assert.match(campaign.signalCookieUpdate(new URLSearchParams('utm_campaign=curiozitati&utm_campaign=curiozitati'), true), /Max-Age=0/)

async function main() {
  const db = new PGlite()
  let queries = 0
  const prisma = { async $queryRaw(strings, ...args) {
    queries++
    const text = strings.reduce((sql, part, index) => sql + (index ? '$' + index : '') + part, '')
    return (await db.query(text, args)).rows
  } }
  try {
    await db.exec(`
      CREATE TABLE "Business" (id int, slug text);
      CREATE TABLE "Booking" ("businessId" int, "createdAt" timestamp, status text, channel text, notes text);
      INSERT INTO "Business" VALUES (1,'salon'), (2,'demo'), (3,'salon-test-3');
      SET TIME ZONE 'Europe/Bucharest';
    `)
    const migration = fs.readFileSync('prisma/signal-campaign.sql', 'utf8')
    await db.exec(migration)
    await db.exec(migration)
    await db.exec(`INSERT INTO "Booking" VALUES
      (1,'2026-10-24 21:00','CONFIRMED','WEB',NULL,'${tag}'),
      (1,'2026-10-25 01:00','COMPLETED','WEB',NULL,'${tag}'),
      (1,'2026-10-25 02:00','PENDING','WEB',NULL,'${tag}'),
      (1,'2026-10-25 02:00','CANCELLED','WEB',NULL,'${tag}'),
      (1,'2026-10-25 02:00','NO_SHOW','WEB',NULL,'${tag}'),
      (1,'2026-10-25 22:00','CONFIRMED','WEB',NULL,'${tag}'),
      (1,'2026-10-24 20:59','CONFIRMED','WEB',NULL,'${tag}'),
      (1,'2026-10-25 00:00','CONFIRMED','MANUAL',NULL,NULL),
      (1,'2026-10-25 00:00','CONFIRMED','WEB','DEMO_SEED',NULL),
      (2,'2026-10-25 00:00','CONFIRMED','WEB',NULL,NULL),
      (3,'2026-10-25 00:00','CONFIRMED','WEB',NULL,NULL),
      (1,'2026-10-25 00:00','CONFIRMED','WEB',NULL,NULL),
      (1,'2026-10-25 00:00','PENDING','WEB',NULL,'invalid tag')
    `)
    const { GET } = load('app/api/signal/conversions/route.ts', { '@/lib/prisma': { prisma }, '@/lib/signal-campaign': campaign })
    const from = '2026-10-24T21:00:00.000Z', until = '2026-10-25T22:00:00.000Z'
    const get = (auth = token, start = from, end = until) => GET(new Request(`https://example.invalid/?from=${start}&until=${end}`, {
      headers: { authorization: 'Bearer ' + auth },
    }))
    assert.equal((await get('bad')).status, 401)
    assert.equal((await get('1'.repeat(64))).status, 401)
    assert.equal((await get(token, '2026-02-31T00:00:00.000Z')).status, 400)
    assert.equal((await get(token, until, from)).status, 400)
    assert.equal((await get(token, '2024-01-01T00:00:00.000Z')).status, 400)
    assert.equal(queries, 0)
    const result = await get()
    assert.match(result.headers.get('cache-control'), /no-store/)
    const report = await result.json()
    report.rows.sort((a, b) => Number(a.tag === null) - Number(b.tag === null))
    assert.deepEqual(report, { version: 1, source: 'bookeasy', from, until,
      rows: [{ tag, confirmed: 2, pending: 1 }, { tag: null, confirmed: 1, pending: 1 }] })
    await db.exec(`UPDATE "Booking" SET status = 'CANCELLED' WHERE status = 'COMPLETED'`)
    assert.equal((await (await get()).json()).rows.find(row => row.tag === tag).confirmed, 1)
    console.log('PASS Signal consent, 7-day campaign, scoped authentication, UTC limits, aggregate WEB bookings, cancellation and demo isolation')
  } finally { await db.close() }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
