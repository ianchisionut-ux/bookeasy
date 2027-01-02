const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')

function load(file, imports) {
  const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  new Function('require', 'exports', outputText)(id => imports[id] ?? require(id), exports)
  return exports
}

async function main() {
  const business = { id: 'my-business', name: 'Salon', category: 'SALON', professionalLimit: 3 }
  const people = [
    { id: '1', businessId: business.id, active: true },
    { id: '2', businessId: business.id, active: true },
    { id: '3', businessId: business.id, active: false },
    { id: '4', businessId: 'other', active: true },
  ]
  let tail = Promise.resolve()
  const capacity = load('lib/professional-capacity.ts', {
    './launch-campaign': {
      async lockLaunchBusiness(tx, id) {
        assert.equal(id, business.id)
        const previous = tail
        tail = new Promise(resolve => { tx.unlock = resolve })
        await previous
      },
    },
  })
  const { professionalLimitFor, soloCalendarProfile } = capacity
  assert.equal(professionalLimitFor('Standard','SALON'), 3)
  assert.equal(professionalLimitFor('PRO','NAILS'), 10)
  for (const plan of ['FREE', 'CAMPAIGN', 'CUSTOM']) assert.equal(professionalLimitFor(plan,'SALON'), null)
  for (const clinic of ['CLINICA', 'MEDICAL']) assert.equal(professionalLimitFor('PRO',clinic), null)

  const prisma = {
    business: { findUnique: async () => business, findFirst: async () => business },
    practitioner: {
      findUnique: async ({ where }) => people.find(row => row.id === where.id),
      findFirst: async ({ where }) => people.find(row => row.businessId === where.businessId && (!where.active || row.active)),
      count: async ({ where }) => {
        assert.equal(where.businessId, business.id)
        assert.equal(where.active, true)
        return people.filter(row => row.businessId === business.id && row.active && row.id !== where.id?.not).length
      },
      create: async ({ data }) => {
        const row = { ...data, id: String(people.length + 1), active: true }
        people.push(row)
        return row
      },
      update: async ({ where, data }) => Object.assign(people.find(row => row.id === where.id), data),
    },
    async $transaction(callback) {
      const tx = { ...prisma }
      try { return await callback(tx) } finally { tx.unlock?.() }
    },
  }
  const imports = {
    'next/server': { NextResponse: { json: (body, opts) => ({ status: opts?.status ?? 200, body }) } },
    '@/lib/business-auth': { auth: async () => ({ businessId: business.id }) },
    '@/lib/prisma': { prisma },
    '@/lib/professional-capacity': capacity,
  }
  const { POST } = load('app/api/business/practitioners/route.ts', imports)
  const { PATCH } = load('app/api/business/practitioners/[id]/route.ts', imports)
  const add = () => POST({ json: async () => ({ name: 'Professional' }) })
  const edit = (id, patch) => PATCH({ json: async () => patch }, { params: Promise.resolve({ id }) })
  const simultaneous = await Promise.all([add(), add()])
  assert.deepEqual(simultaneous.map(result => result.status).sort(), [200, 409])
  assert.equal((await add()).body.code, 'PROFESSIONAL_LIMIT')
  assert.equal((await edit('3', { active: true, name: 'blocked' })).status, 409)
  assert.equal(people[2].name, undefined)
  assert.equal((await edit('4', { active: true })).status, 404)
  assert.equal((await edit('2', { active: true, name: 'retained' })).status, 200)
  assert.equal((await edit('1', { active: false })).status, 200)
  assert.equal((await edit('3', { active: true })).status, 200)
  business.professionalLimit = 10
  for (let i = 3; i < 10; i++) assert.equal((await add()).status, 200)
  assert.equal((await add()).status, 409)
  business.professionalLimit = null
  assert.equal((await add()).status, 200)
  business.category = 'FITNESS'
  assert.equal((await add()).status, 403)
  console.log('PASS Standard and PRO, race for last place, reactivation, edit, cross-business, historical and custom plans')

  people.length = 0
  const createInternalProfile = () => prisma.$transaction(tx => soloCalendarProfile(tx, business.id))
  const connected = await Promise.all([createInternalProfile(), createInternalProfile()])
  assert.equal(people.length, 1)
  assert.equal(connected[0].id, connected[1].id)
  assert.equal(await prisma.$transaction(tx => soloCalendarProfile(tx, business.id, true)), null)
  console.log('PASS concurrent Google Calendar connections cannot add duplicate team members')
}

main().catch(error => { console.error(error); process.exitCode = 1 })
