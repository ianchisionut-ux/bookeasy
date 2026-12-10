const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const { PGlite } = require('@electric-sql/pglite')
const { Prisma } = require('@prisma/client')
const { NextRequest } = require('next/server')
const ts = require('typescript')

const root = path.resolve(__dirname, '..')
const base = process.argv[2] ? path.resolve(process.argv[2]) : root
function load(file, mocks, from = root) {
  const source = readFileSync(path.join(from, file), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  const module = { exports: {} }
  new Function('require', 'module', 'exports', outputText)(
    name => name in mocks ? mocks[name] : require(name), module, module.exports,
  )
  return module.exports
}

function bridge(db) {
  function sql(strings, values) {
    const query = Prisma.sql(strings, ...values)
    return db.query(query.text, query.values)
  }
  return {
    $queryRaw: async (strings, ...values) => (await sql(strings, values)).rows,
    $executeRaw: async (strings, ...values) => (await sql(strings, values)).affectedRows ?? 0,
    $transaction: operation => db.transaction(tx => operation(bridge(tx))),
  }
}

async function main() {
  const db = new PGlite()
  await db.waitReady
  try {
    const migration = readFileSync(path.join(root, 'prisma/migrations/20261210190000_prospect_leads/migration.sql'), 'utf8')
    await db.exec(migration)
    await db.exec(migration)
    let session = null
    let allowed = true
    const auth = load('lib/admin-action.ts', {
      './auth': { auth: async () => session },
      './rate-limit': { rateLimit: async () => ({ allowed }) },
    }, base)
    const data = load('lib/prospectare-data.ts', {})
    const database = bridge(db)
    const exportPageLengths = []
    let activeRequestScope = true
    const prisma = {
      ...database,
      get $queryRaw() {
        assert.ok(activeRequestScope, 'Exportul trebuie să păstreze clientul Prisma din contextul cererii.')
        return (strings, ...values) => {
          if (strings.join('').includes('WITH ORDINALITY AS page')) exportPageLengths.push(JSON.parse(values[0]).length)
          return database.$queryRaw(strings, ...values)
        }
      },
    }
    const store = load('lib/prospectare-store.ts', {
      '@/lib/prisma': { prisma }, './prospectare-data': data,
    })
    const http = load('lib/prospectare-http.ts', { './prospectare-data': data, './prospectare-store': store })
    const mocks = {
      '@/lib/admin-action': auth, '@/lib/prospectare-data': data, '@/lib/prospectare-store': store, '@/lib/prospectare-http': http,
    }
    const collection = load('app/api/superadmin/prospectare/route.ts', mocks)
    const item = load('app/api/superadmin/prospectare/[id]/route.ts', mocks)
    const importer = load('app/api/superadmin/prospectare/import/route.ts', mocks)
    const exporter = load('app/api/superadmin/prospectare/export/route.ts', mocks)
    const basePath = '/api/superadmin/prospectare'
    function request(method, suffix = '', body, origin = 'https://bookeasy.ro') {
      if (body === undefined) return new NextRequest(`https://bookeasy.ro${basePath}${suffix}`, { method })
      return new NextRequest(`https://bookeasy.ro${basePath}${suffix}`, {
        method, headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      })
    }
    const input = {
      name: '=Firma test', facebookUrl: 'm.facebook.com/FirmaTest/about/',
      cityQuery: 'Zalău', phones: ['0712345678'], emails: ['office@example.com'],
      addedAt: '2026-12-01T10:00:00Z', lastSeenAt: '2026-12-01T10:00:00Z',
      sources: [{ source: 'facebook-page', url: 'https://www.facebook.com/firmatest/about/', capturedAt: '2026-12-01T10:00:00Z' }],
    }
    const body = { leads: [input] }
    assert.equal((await collection.GET(request('GET'))).status, 401)
    session = { isSuperAdmin: false }
    assert.equal((await exporter.GET(request('GET', '/export?format=json'))).status, 401)
    session = { isSuperAdmin: true, userId: 'prospect-test' }
    assert.equal((await importer.POST(request('POST', '/import', body, 'https://example.com'))).status, 403)
    allowed = false
    assert.equal((await importer.POST(request('POST', '/import', body))).status, 429)
    allowed = true
    assert.equal((await importer.POST(request('POST', '/import', { leads: [...body.leads, { name: 'Fără URL' }] }))).status, 400)
    assert.equal((await importer.POST(request('POST', '/import', { leads: Array(251).fill(input) }))).status, 400)
    assert.equal((await importer.POST(request('POST', '/import', { leads: [input], extra: 'ș'.repeat(1_100_000) }))).status, 413)
    assert.equal((await (await collection.GET(request('GET'))).json()).total, 0, 'loturile respinse nu lasă înregistrări')

    const [first, second] = await Promise.all([
      importer.POST(request('POST', '/import', { leads: [input, { ...input, facebookUrl: 'https://www.facebook.com/firmatest/' }] })),
      importer.POST(request('POST', '/import', body)),
    ]).then(responses => Promise.all(responses.map(response => response.json())))
    assert.equal(first.created + second.created, 1)
    assert.equal(first.updated + second.updated, 0)
    const listing = await collection.GET(request('GET', '?q=0712345&contacts=both'))
    assert.match(listing.headers.get('cache-control'), /no-store/)
    const { leads: [lead], total } = await listing.json()
    assert.equal(total, 1)
    assert.equal(lead.facebookUrl, 'https://www.facebook.com/firmatest/')
    assert.equal(lead.version, 1)
    assert.equal(lead.confirmedCity, '')
    assert.deepEqual(lead.phones, ['+40712345678'])
    assert.deepEqual(lead.contactsEdited, { phones: false, emails: false })

    const { lead: changed } = await (await item.PATCH(request('PATCH', `/${lead.id}`, {
      version: lead.version, phones: [], confirmedCity: 'Zalău', note: '@formula', status: 'potrivita',
    }), { params: Promise.resolve({ id: lead.id }) })).json()
    assert.equal(changed.version, 2)
    assert.deepEqual(changed.contactsEdited, { phones: true, emails: false })
    assert.equal((await item.PATCH(request('PATCH', `/${lead.id}`, { version: 1, phones: ['0723456789'] }),
      { params: Promise.resolve({ id: lead.id }) })).status, 409)
    const update = await (await importer.POST(request('POST', '/import', { leads: [{
      ...input, phones: ['0723456789'], emails: ['new@example.com'], confirmedCity: 'Cluj-Napoca',
      lastSeenAt: '2026-12-02T10:00:00Z',
    }] }))).json()
    assert.equal(update.updated, 1)
    const after = await (await collection.GET(request('GET', '?contacts=missing&status=potrivita'))).json()
    assert.equal(after.total, 1)
    assert.deepEqual(after.leads[0].phones, [])
    assert.deepEqual(after.leads[0].emails, ['office@example.com', 'new@example.com'])
    assert.equal(after.leads[0].confirmedCity, 'Zalău')
    assert.equal(after.leads[0].version, 3)
    assert.equal((await (await importer.POST(request('POST', '/import', body))).json()).updated, 0)

    const csv = await exporter.GET(request('GET', '/export?format=csv&status=potrivita'))
    assert.match(await csv.text(), /"'=Firma test".*"'@formula"/)
    assert.equal((await collection.POST(request('POST', '', { name: 'Același link', facebookUrl: lead.facebookUrl }))).status, 409)
    const manual = await (await collection.POST(request('POST', '', { name: 'Firmă fără Facebook' }))).json()
    assert.equal(manual.lead.facebookUrl, null)
    const backup = await (await exporter.GET(request('GET', '/export?format=json&contacts=none'))).json()
    assert.equal(backup.app, 'CautareFirmeLocale')
    assert.equal(backup.schemaVersion, 1)
    assert.equal(backup.leads.length, 2)
    assert.equal((await (await importer.POST(request('POST', '/import', { leads: backup.leads }))).json()).unchanged, 2)
    assert.equal((await item.DELETE(request('DELETE', `/${lead.id}`, { version: 2 }),
      { params: Promise.resolve({ id: lead.id }) })).status, 409)
    assert.equal((await item.DELETE(request('DELETE', `/${lead.id}`, { version: 3 }),
      { params: Promise.resolve({ id: lead.id }) })).status, 200)

    await db.exec(`INSERT INTO "ProspectLead" ("id", "name")
      SELECT md5('quota:' || n::text)::uuid, 'Fixture' FROM generate_series(1, 4999) AS n`)
    assert.equal((await collection.POST(request('POST', '', { name: 'Peste limită' }))).status, 409)
    assert.equal((await importer.POST(request('POST', '/import', body))).status, 409)
    assert.equal((await (await collection.GET(request('GET', '?page=200'))).json()).total, 5000)

    const expectedOrder = (await db.query('SELECT "id" FROM "ProspectLead" ORDER BY "lastSeenAt" DESC, "id"')).rows
    exportPageLengths.length = 0
    const fullResponse = await exporter.GET(request('GET', '/export?format=json'))
    assert.deepEqual(exportPageLengths, [], 'Antetul exportului nu trebuie să încarce datele firmelor.')
    activeRequestScope = false
    const full = await fullResponse.json()
    assert.deepEqual(full.leads.map(record => record.id), expectedOrder.map(row => row.id))
    assert.equal(exportPageLengths.length, 40)
    assert.ok(exportPageLengths.every(size => size <= 128))
    assert.equal(exportPageLengths.reduce((total, size) => total + size, 0), 5000)

    activeRequestScope = true
    exportPageLengths.length = 0
    const stopped = await exporter.GET(request('GET', '/export?format=csv'))
    const reader = stopped.body.getReader()
    const firstChunk = await reader.read()
    assert.match(new TextDecoder().decode(firstChunk.value), /^"Nume";"Link Facebook"/)
    await reader.read()
    await reader.cancel()
    assert.deepEqual(exportPageLengths, [128], 'Anularea exportului trebuie să oprească încărcarea loturilor.')
    console.log('Prospectare: migration, authorization, bounded imports, transactions, versioning, filters and streamed exports passed.')
  } finally {
    await db.close()
  }
}

main().catch(error => {
  console.error(error)
  process.exitCode = 1
})
