// node scripts/test-hotel-stays.cjs
// No generated client, credentials, database or external requests. The route and
// validation code are real. Each test gets a clean, strictly scoped Prisma double.
const assert = require('node:assert/strict')
const { test } = require('node:test')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function load(file, dependencies = {}) {
  const { outputText } = ts.transpileModule(readFileSync(path.resolve(__dirname, '..', file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  new Function('require', 'exports', outputText)(name => {
    assert(Object.hasOwn(dependencies, name), 'Unexpected dependency in isolated test: ' + name)
    return dependencies[name]
  }, exports)
  return exports
}

const catalog = load('lib/room-catalog.ts')
const categories = load('lib/business-categories.ts')
const rules = load('lib/stay-rules.ts', { zod: require('zod'), './room-catalog': catalog })
const today = '2030-03-30'
const day = n => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10)
const stay = (overrides = {}) => ({
  roomId: 'oak', arrival: today, departure: day(3), guest: 'Test Guest',
  phone: null, guests: 2, rate: 199.95, paid: 0, status: 'CONFIRMED', ...overrides,
})
function edit(id, overrides = {}) {
  const { status, ...fields } = stay()
  return { id, version: 1, ...fields, ...overrides }
}
const block = (overrides = {}) => ({ status: 'BLOCKED', roomId: 'oak', arrival: today, departure: day(3), ...overrides })
const owner = { businessId: 'hotel-a', userId: 'owner-a', role: 'OWNER' }
const admin = { ...owner, userId: 'admin', role: 'SUPER_ADMIN', isSuperAdmin: true, isImpersonatingBusiness: true }
const origin = 'https://test.invalid'
const Prisma = {
  sql: strings => ({ fragment: strings.join('') }),
  empty: { fragment: '' },
  TransactionIsolationLevel: { ReadCommitted: 'ReadCommitted' },
}
function sql(strings, values) {
  return strings.reduce((s, part, i) => s + (i ? values[i - 1]?.fragment ?? '?' : '') + part, '').replace(/\s+/g, ' ').trim()
}

function fixture() {
  const state = {
    session: { ...owner }, active: true, category: 'HOTEL', allowed: true, failInsert: false,
    rooms: [
      { businessId: 'hotel-a', id: 'oak', name: 'Oak', capacity: 2, basePrice: '199.95' },
      { businessId: 'hotel-a', id: 'pine', name: 'Pine', capacity: 4, basePrice: '275' },
      { businessId: 'hotel-b', id: 'private', name: 'Private', capacity: 3, basePrice: '425' },
    ],
    rows: [], log: [],
  }
  const users = [owner, { ...owner, userId: 'owner-b', businessId: 'hotel-b' }, { ...admin, businessId: null }]
  const seed = (id, fields = {}) => state.rows.push(stay({ id, businessId: 'hotel-a', version: 1, ...fields }))

  // Mimic READ COMMITTED: the next writer does not take a working snapshot until
  // its explicit "FOR UPDATE OF b" has completed. Missing locks fail the test.
  let pending = Promise.resolve()
  const gate = async () => {
    const previous = pending
    let release
    pending = new Promise(resolve => { release = resolve })
    await previous
    return release
  }
  function scoped(transaction) {
    let release, business, rows, lockedId, checkedRoom, checkedConflict
    function scope(id) {
      assert(business && id === business, 'missing or incorrect business scope')
      if (transaction) assert(release, 'write transaction without business lock')
    }
    const tx = {
      resource: {
        async findMany({ where, select }) {
          assert(!transaction)
          scope(where.businessId)
          assert.deepEqual(select, { id: true, name: true, capacity: true, basePrice: true })
          return state.rooms.filter(r => r.businessId === business)
        },
        async findFirst({ where, select }) {
          assert(transaction)
          scope(where.businessId)
          assert.equal(select.capacity, true)
          checkedRoom = where.id
          state.log.push('room')
          return state.rooms.find(r => r.id === where.id && r.businessId === business)
        },
      },
      async $queryRaw(parts, ...values) {
        const q = sql(parts, values)
        if (q.includes('FROM "Business"')) {
          assert.match(q, /JOIN "User" u ON u\.id = \?/)
          assert.match(q, /b\.id = \? AND b\."accountActive" AND u\.role::text = \?/)
          assert.match(q, /u\.role::text = 'SUPER_ADMIN' OR u\."businessId" = b\.id/)
          assert.equal(q.includes('FOR UPDATE OF b'), transaction)
          const [userId, id, role] = values
          const actor = users.find(user => user.userId === userId && user.role === role)
          if (!state.active || !actor || (role !== 'SUPER_ADMIN' && id !== actor.businessId) || !['hotel-a', 'hotel-b'].includes(id)) return []
          business = id
          if (transaction) {
            assert(!release)
            release = await gate()
            rows = structuredClone(state.rows)
            state.log.push('lock')
          }
          return [{ category: state.category }]
        }
        assert.match(q, /FROM "HotelStay"/)
        if (!transaction) {
          const [id, to, from, present] = values
          scope(id)
          assert.match(q, /WHERE "businessId" = \? AND "arrival" < \?::date AND \("departure" >= \?::date OR \(\?::boolean AND status = 'CHECKED_IN'\)\)/)
          assert.doesNotMatch(q, /SELECT \*/)
          return state.rows.filter(r => r.businessId === id && r.arrival < to && (r.departure >= from || (present && r.status === 'CHECKED_IN')))
            .map(({ businessId, ...row }) => row)
        }
        if (q.includes('FOR UPDATE')) {
          const [id, tenant] = values
          scope(tenant)
          assert.match(q, /WHERE id = \? AND "businessId" = \? FOR UPDATE/)
          const row = rows.find(r => r.id === id && r.businessId === tenant)
          lockedId = row?.id
          state.log.push('stay')
          return row ? [{ ...row }] : []
        }
        const [tenant, room, id, end, start] = values
        scope(tenant)
        assert.match(q, /WHERE "businessId" = \? AND "roomId" = \?/)
        const others = rows.filter(r => r.businessId === tenant && r.roomId === room && r.id !== id)
        if (q.includes("status = 'CHECKED_IN'")) {
          assert.equal(id, lockedId)
          assert.match(q, /AND id <> \?/)
          state.log.push('busy')
          return others.filter(r => r.status === 'CHECKED_IN')
        }
        assert.equal(room, checkedRoom)
        assert.match(q, /id <> \? AND status IN \('CONFIRMED','CHECKED_IN','BLOCKED'\)/)
        assert.match(q, /arrival < \?::date AND departure > \?::date/)
        checkedConflict = { id, room, end, start }
        state.log.push('overlap')
        return others.filter(r => ['CONFIRMED', 'CHECKED_IN', 'BLOCKED'].includes(r.status) && r.arrival < end && r.departure > start)
      },
      async $executeRaw(parts, ...values) {
        const q = sql(parts, values)
        assert(transaction)
        if (q.startsWith('INSERT INTO "HotelStay"')) {
          const [id, tenant, roomId, arrival, departure, guest, phone, guests, rate, paid, status] = values
          scope(tenant)
          assert.deepEqual(checkedConflict, { id, room: roomId, start: arrival, end: departure })
          state.log.push('insert')
          rows.push({ id, businessId: tenant, roomId, arrival, departure, guest, phone, guests, rate, paid, status, version: 1 })
          if (state.failInsert) throw Error('simulated write failure')
        } else {
          assert.match(q, /^UPDATE "HotelStay" SET .*version = version \+ 1.*WHERE id = \? AND "businessId" = \?/)
          const [id, tenant] = values.slice(-2)
          scope(tenant)
          assert.equal(id, lockedId)
          const row = rows.find(r => r.id === id && r.businessId === tenant)
          assert(row)
          if (q.includes('SET status')) {
            const [status, paid] = values
            Object.assign(row, { status, paid })
          } else {
            const [roomId, arrival, departure, guest, phone, guests, rate, paid] = values
            assert.deepEqual(checkedConflict, { id, room: roomId, start: arrival, end: departure })
            Object.assign(row, { roomId, arrival, departure, guest, phone, guests, rate, paid })
          }
          row.version++
          state.log.push('update')
        }
        return 1
      },
    }
    return {
      tx,
      finish(commit) {
        if (commit && release) state.rows = rows
        release?.()
      },
    }
  }
  const prisma = {
    ...scoped(false).tx,
    async $transaction(action, options) {
      assert.equal(options?.isolationLevel, 'ReadCommitted')
      const unit = scoped(true)
      try {
        const result = await action(unit.tx)
        unit.finish(true)
        return result
      } catch (e) {
        unit.finish(false)
        throw e
      }
    },
  }
  const route = load('app/api/business/stays/route.ts', {
    'next/server': { NextResponse: { json: (body, options) => ({ body, ...options }) } },
    '@prisma/client': { Prisma },
    '@/lib/business-auth': { auth: async () => state.session },
    '@/lib/business-categories': categories,
    '@/lib/dpa-status': { mayTakeBooking: async id => {
      assert.equal(id, state.session.businessId)
      state.log.push('agreement')
      return state.allowed
    } },
    '@/lib/prisma': { prisma },
    '@/lib/public-booking-dates': { bucharestDateKey: () => today },
    '@/lib/room-catalog': catalog,
    '@/lib/stay-rules': rules,
  })
  async function call(method, body, options = {}) {
    const nextUrl = new URL('/api/business/stays', origin)
    if (method === 'GET') nextUrl.search = new URLSearchParams(body)
    const headers = new Headers({ origin, 'content-type': 'application/json; charset=utf-8', ...options.headers })
    const response = await route[method]({ nextUrl, headers, json: async () => {
      if (options.broken) throw SyntaxError('invalid JSON')
      return body
    } })
    assert.equal(response.headers['Cache-Control'], 'private, no-store')
    if (response.status >= 400) {
      assert(response.body.error && response.body.errorEn)
      assert.deepEqual(Object.keys(response.body).sort(), ['error', 'errorEn'])
    }
    return response
  }
  const get = (from = today, to = day(14)) => call('GET', { from, to })
  const post = (body = stay(), options) => call('POST', body, options)
  const patch = (body, options) => call('PATCH', body, options)
  return { state, seed, get, post, patch }
}

async function expectStatus(request, code) {
  const { status, body } = await request
  assert.equal(status, code, JSON.stringify(body))
  return body
}

test('Calendar days, leap years, DST and exact payment limits in bani', () => {
  for (const date of ['2028-02-29', '2030-03-31', '2030-10-27']) assert(rules.stayDay.safeParse(date).success)
  for (const date of ['2029-02-29', '2030-02-30', '2030-04-31', '2030-1-2', '2030-00-01', '2030-01-01T10:00:00Z', '']) {
    assert(!rules.stayDay.safeParse(date).success, date)
  }
  assert.equal(rules.nights('2030-03-30', '2030-04-01'), 2)
  assert.equal(rules.nights('2030-10-26', '2030-10-28'), 2)
  assert.equal(rules.nights('2028-02-28', '2028-03-01'), 2)
  for (const [amount, days, exact] of [[0.29, 3, 0.87], [199.95, 3, 599.85], [999999.99, 365, 364999996.35]]) {
    assert(rules.fits(amount, days, exact))
    assert(!rules.fits(amount, days, exact + 0.01))
  }
})

test('Only valid guest details, versions and known operations are accepted', () => {
  for (const change of [
    { guest: '12' }, { guest: ' ' }, { guest: 'Guest\nDemo' }, { guest: 'A'.repeat(101) },
    { guests: 0 }, { guests: 1001 }, { guests: 2.5 }, { phone: 'Test' }, { phone: '12345' },
    { paid: -1 }, { paid: 2.001 }, { rate: 0 }, { rate: 1000000 }, { rate: 0.005 }, { rate: Infinity },
    { businessId: 'hotel-b' }, { status: 'CHECKED_IN' }, { arrival: '2030-02-29' }, { roomId: '' },
  ]) assert(!rules.newStay.safeParse(stay(change)).success, JSON.stringify(change))
  assert(rules.newStay.safeParse(stay({ guest: 'Șerban Test', phone: '+40 700 000 000', rate: 0.01, guests: 1000 })).success)
  const update = { id: 'existing', version: 1 }
  for (const fields of [{}, { guest: 'Test' }, { status: 'BLOCKED' }, { status: 'CONFIRMED' }, { paid: -1 },
    { paid: 1, version: 0 }, { paid: 1, version: 2147483647 }, { paid: 0, businessId: 'hotel-b' }]) {
    assert(!rules.changedStay.safeParse({ ...update, ...fields }).success)
  }
  assert(rules.changedStay.safeParse({ ...update, paid: 0 }).success)
})

test('Host role, active account, current database membership and lodging category are all required', async () => {
  const { get, post, patch, state } = fixture()
  for (const session of [null, {}, { ...owner, role: 'STAFF' }, { ...owner, userId: 'owner-b' },
    { ...owner, userId: 'missing' }, { ...owner, role: 'SUPER_ADMIN', isSuperAdmin: true, isImpersonatingBusiness: true },
    { ...admin, isSuperAdmin: false }, { ...admin, isImpersonatingBusiness: false }]) {
    state.session = session
    await expectStatus(get(), 403)
    await expectStatus(post(), 403)
    await expectStatus(patch({ id: 'missing', version: 1, paid: 1 }), 403)
  }
  state.session = owner
  state.active = false
  await expectStatus(get(), 403)
  await expectStatus(post(), 403)
  state.active = true
  state.category = 'EVENT_VENUE'
  await expectStatus(get(), 403)
  await expectStatus(post(), 403)
  assert.equal(state.rows.length, 0)
  for (const type of categories.ACCOMMODATION_CATEGORIES) {
    state.category = type
    await expectStatus(get(), 200)
  }
  state.session = admin
  await expectStatus(post(), 201)
})

test('No write for bad origin, content type, malformed JSON or invalid input', async () => {
  const { state, post, patch } = fixture()
  for (const action of [post, patch]) {
    await expectStatus(action(stay(), { headers: { origin: 'https://other.invalid' } }), 403)
    await expectStatus(action(stay(), { headers: { 'content-type': 'text/plain' } }), 403)
    await expectStatus(action(null, { broken: true }), 400)
    await expectStatus(action({}), 400)
  }
  assert.deepEqual(state.log, [])
})

test('The board includes same-day departures, excludes next-window arrivals and isolates tenants', async () => {
  const { state, seed, get, post, patch } = fixture()
  seed('out', { arrival: day(-1), departure: today })
  seed('next', { arrival: day(14), departure: day(17) })
  seed('foreign', { roomId: 'private', businessId: 'hotel-b', guest: 'Private' })
  for (const range of [[day(1), today], [today, today], [today, day(63)], ['2030-02-30', today]]) {
    await expectStatus(get(...range), 400)
  }
  await expectStatus(get(today, day(62)), 200)
  const board = await expectStatus(get(), 200)
  assert.equal(board.today, today)
  assert.equal(board.canBook, true)
  assert.deepEqual(board.stays.map(row => row.id), ['out'])
  assert.deepEqual(board.rooms.map(r => [r.id, r.rate]), [['oak',199.95],['pine',275]])
  assert(!JSON.stringify(board).includes('Private'))
  const pristine = structuredClone(state.rows)
  await expectStatus(post(stay({ roomId: 'private' })), 409)
  await expectStatus(patch({ id: 'foreign', version: 1, paid: 10 }), 409)
  await expectStatus(patch(edit('foreign')), 409)
  assert.deepEqual(state.rows, pristine)
})

test('Without an agreement, no new or replacement guest data. Room blocks contain no customer details', async () => {
  const { state, seed, get, post, patch } = fixture()
  seed('existing', { roomId: 'pine' })
  state.allowed = false
  assert.equal((await expectStatus(get(), 200)).canBook, false)
  await expectStatus(post(), 403)
  await expectStatus(patch(edit('existing', { guest: 'Other Guest', roomId: 'pine' })), 403)
  assert.equal(state.rows[0].guest, 'Test Guest')
  const { id } = await expectStatus(post(block({ guest: 'Ignore me', phone: '12345678', paid: 12, rate: 22 })), 201)
  const { guest, phone, guests, paid, rate } = state.rows.find(r => r.id === id)
  assert.deepEqual({ guest, phone, guests, paid, rate }, { guest: '', phone: null, guests: 0, paid: 0, rate: 0 })
  await expectStatus(patch({ id, version: 1, paid: 0 }), 409)
  await expectStatus(patch({ id, version: 1, status: 'CANCELLED' }), 200)
})

test('Room capacity, date bounds and overpayment checked before writes', async () => {
  const { state, post } = fixture()
  for (const input of [
    stay({ arrival: day(-1) }), stay({ departure: today }), block({ departure: day(-1) }),
    stay({ departure: day(366) }), stay({ guests: 3 }), stay({ paid: 599.86 }),
  ]) await expectStatus(post(input), 400)
  assert.equal(state.rows.length, 0)
  await expectStatus(post(stay({ departure: day(365), rate: 999999.99, paid: 364999996.35 })), 201)
})

test('Same-room collisions, half-open nights and independent rooms, including simultaneous writes', async () => {
  const { state, post, patch } = fixture()
  const responses = await Promise.all([post(), post()])
  assert.deepEqual(responses.map(r => r.status).sort(), [201,409])
  assert.equal(state.rows.length, 1)
  assert.deepEqual(state.log.filter(s=>s!=='agreement'), ['lock','room','overlap','insert','lock','room','overlap'])
  await expectStatus(post(block({ arrival: day(2), departure: day(6) })), 409)
  await expectStatus(post(block({ arrival: day(3), departure: day(5) })), 201)
  await expectStatus(post(stay({ arrival: day(4), departure: day(8) })), 409)
  const { id } = await expectStatus(post(stay({ roomId: 'pine' })), 201)
  await expectStatus(patch(edit(id)), 409)
  assert.equal(state.rows.find(r=>r.id===id).roomId, 'pine')
  await expectStatus(patch(edit(id, { roomId: 'pine', departure: day(6), guest: '  Test update  ', phone: '' })), 200)
  const moved = state.rows.find(r=>r.id===id)
  assert.deepEqual([moved.version,moved.guest,moved.phone,moved.departure], [2,'Test update',null,day(6)])
  await expectStatus(patch(edit(id, { roomId: 'pine' })), 409)
  await expectStatus(patch(edit(id, { version: 2, arrival: day(5), departure: day(6) })), 200)
  assert.equal(state.rows.find(r=>r.id===id).roomId, 'oak')
})

test('Check-in requires a valid date and a vacant room, then checkout permits later payment corrections', async () => {
  const { state, seed, post, patch } = fixture()
  seed('prior', { arrival: day(-2), departure: today, status: 'CHECKED_IN' })
  seed('future', { arrival: day(3), departure: day(5) })
  const { id } = await expectStatus(post(stay({ paid: 199.95 })), 201)
  const change = (version, fields) => patch({ id, version, ...fields })
  await expectStatus(change(1,{ status:'CHECKED_IN' }),409)
  await expectStatus(patch({ id:'future',version:1,status:'CHECKED_IN' }),409)
  await expectStatus(change(1,{ status:'CHECKED_OUT' }),409)
  await expectStatus(patch({ id:'prior',version:1,status:'CHECKED_OUT' }),200)
  await expectStatus(change(1,{ status:'CHECKED_IN' }),200)
  await expectStatus(change(1,{ paid:50 }),409)
  await expectStatus(change(2,{ status:'CANCELLED' }),409)
  await expectStatus(patch(edit(id,{ version:2 })),409)
  await expectStatus(change(2,{ paid:599.86 }),400)
  await expectStatus(change(2,{ status:'CHECKED_OUT',paid:599.85 }),200)
  await expectStatus(change(3,{ paid:0 }),200)
  const final = state.rows.find(r=>r.id===id)
  assert.deepEqual([final.status,final.version,final.paid],['CHECKED_OUT',4,0])
  await expectStatus(post(),201)
})

test('Cancellation releases inventory once, stale edits and payments on cancelled records fail', async () => {
  const { state, seed, post, patch } = fixture()
  seed('old',{ arrival:day(-2),departure:today })
  await expectStatus(patch(edit('old')),409)
  await expectStatus(patch({ id:'old', version:1, status:'CHECKED_IN' }),409)
  const { id } = await expectStatus(post(),201)
  const results = await Promise.all([patch({ id, version:1, status:'CANCELLED' }),patch({ id, version:1, status:'CANCELLED' })])
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409])
  await expectStatus(patch({ id, version:2, paid:50 }),409)
  await expectStatus(patch(edit(id,{ version:2 })),409)
  assert.equal(state.rows.find(r=>r.id===id).status,'CANCELLED')
  await expectStatus(post(),201)
})

test('Failed insert aborts transaction and releases the business lock', async () => {
  const { state, post } = fixture()
  state.failInsert = true
  await assert.rejects(post(),/simulated write failure/)
  assert.equal(state.rows.length,0)
  state.failInsert = false
  await expectStatus(post(),201)
})
