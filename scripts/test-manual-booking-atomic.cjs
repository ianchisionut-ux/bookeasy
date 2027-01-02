const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function load(file, mocks = {}) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  })
  const mod = { exports: {} }
  new Function('require', 'module', 'exports', outputText)(name => {
    assert.ok(Object.hasOwn(mocks, name), 'Unexpected dependency: ' + name)
    return mocks[name]
  }, mod, mod.exports)
  return mod.exports
}

const businessId = 'business'
const original = { id: 'existing', businessId, name: 'Initial', phone: 'fixture-1', archivedAt: new Date('2020-01-01') }
const occurrence = { serviceId: 'service', startAt: '2099-01-05T10:00:00Z', endAt: '2099-01-05T10:30:00Z' }
const recurrence = { frequency: 'WEEKLY', untilDate: '2099-01-19' }
const newContact = { customerName: 'New', customerPhone: 'fixture-2' }
const selected = { ...newContact, customerId: original.id }
const byPhone = { customerName: 'Other', customerPhone: original.phone }

function fixture(failure, category = 'CLINICA') {
  const state = { customers: [structuredClone(original)], series: [], bookings: [], requests: [] }
  const syncs = []
  const afterCommit = []
  const writes = []
  let activeTx
  const prisma = {
    business: { findUnique: async ({ where }) => where.id === businessId ? { category } : null },
    service: { findFirst: async ({ where }) => ({
      business: { category },
      id: where.id, durationMin: 30, type: where.id === 'venue-service-room1' ? 'VENUE_RENTAL' : 'APPOINTMENT',
    }) },
    resource: { findFirst: async ({ where }) => {
      assert.equal(where.businessId, businessId)
      return ['room1', 'room2'].includes(where.id) ? { id: where.id } : null
    } },
    customer: { findFirst: async ({ where }) => state.customers.find(row => row.businessId === where.businessId && row.id === where.id) },
    googleCalendarConnection: { count: async () => 1 },
    booking: { findMany: async ({ where, select }) => {
      if (where.seriesId) return state.bookings.filter(row => row.seriesId === where.seriesId)
      assert.equal(where.businessId, businessId)
      if (category !== 'CLINICA') assert.equal(select.cnasRequest, false)
      return state.bookings.map(row => ({
        ...row, service: { name: 'Test' }, customer: { name: 'Test', createdAt: new Date() },
        cnasRequest: select.cnasRequest ? state.requests.find(request => request.bookingId === row.id) : null,
      }))
    } },
    $transaction: async operation => {
      const draft = structuredClone(state)
      const request = data => {
        draft.requests.push({ status: 'REQUESTED', ...data })
        if (failure === 'request') throw new Error('request insert failed')
      }
      const insert = ({ cnasRequest, ...data }) => {
        const row = { ...data, id: 'booking-' + draft.bookings.length }
        draft.bookings.push(row)
        if (failure === 'insert') throw new Error('BOOKEASY_SLOT_CONFLICT')
        if (cnasRequest) request({ bookingId: row.id, ...cnasRequest.create })
        return row
      }
      activeTx = {
        service: { findFirst: async ({ where }) => {
          assert.equal(where.businessId, businessId)
          assert.equal(where.business.category, 'CLINICA')
          assert.equal(where.business.cnasConfig.is.enabled, true)
          assert.equal(where.business.cnasConfig.is.serviceIds.has, where.id)
          return category === where.business.category && where.id === occurrence.serviceId ? { id: where.id } : null
        } },
        cnasRequest: { createMany: async ({ data }) => { data.forEach(request) } },
        findPhone: phone => draft.customers.find(row => row.phone === phone),
        customer: {
          create: async ({ data }) => {
            writes.push('create')
            const row = { ...data, id: 'new' }
            draft.customers.push(row)
            return row
          },
          update: async ({ where, data }) => {
            writes.push('update')
            return Object.assign(draft.customers.find(row => row.id === where.id), data)
          },
        },
        bookingSeries: {
          create: async ({ data }) => {
            const row = { ...data, id: 'series' }
            draft.series.push(row)
            return row
          },
        },
        booking: {
          findMany: async () => failure === 'recheck'
            ? [{ startAt: new Date(occurrence.startAt), endAt: new Date(occurrence.endAt) }] : [],
          create: async ({ data }) => insert(data),
          createMany: async ({ data }) => { data.forEach(insert); return { count: data.length } },
          createManyAndReturn: async ({ data }) => data.map(insert),
        },
      }
      try {
        const result = await operation(activeTx)
        Object.assign(state, draft)
        return result
      } finally {
        activeTx = undefined
      }
    },
  }
  const route = load('app/api/business/bookings/route.ts', {
    '@/lib/business-categories': load('lib/business-categories.ts'),
    '@/lib/dpa-status': { mayTakeBooking: async () => failure !== 'no-dpa' },
    zod: require('zod'),
    'next/server': {
      NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) },
      after: callback => { assert.equal(activeTx, undefined); afterCommit.push(callback) },
    },
    '@/lib/prisma': { prisma },
    '@/lib/cnas': load('lib/cnas.ts', { '@/lib/prisma': { prisma } }),
    '@/lib/cnas-access': { clinicAccess: async () => category === 'CLINICA' ? { businessId } : null },
    '@/lib/business-auth': { auth: async () => ({ businessId }) },
    '@/lib/booking-conflict': load('lib/booking-conflict.ts'),
    '@/lib/booking-recurrence': load('lib/booking-recurrence.ts'),
    '@/lib/venue-services': { venueServiceId: id => 'venue-service-' + id },
    '@/lib/availability': {
      activeBookingScope: () => ({}),
      isIntervalBlocked: async () => false,
      isWithinWorkingHours: async () => true,
      hasActiveBookingConflict: async () => false,
    },
    '@/lib/customer-phone': { canonicalCustomerPhone: phone => phone },
    '@/lib/customer-lookup': { findCustomerByPhone: async (id, phone, db) => {
      assert.equal(id, businessId)
      assert.ok(activeTx)
      assert.equal(db, activeTx)
      return db.findPhone(phone)
    } },
    '@/lib/google-calendar': { syncBookingToGoogle: async id => {
      syncs.push({ id, committed: !activeTx && state.bookings.some(row => row.id === id) })
    } },
  })
  const submit = contact => route.POST({ json: async () => ({ ...occurrence, ...contact }) })
  const range = (cnas = '1') => route.GET({ nextUrl: { searchParams: new URLSearchParams({
    from: '2099-01-01T00:00:00Z', to: '2099-02-01T00:00:00Z', cnas,
  }) } })
  return { state, submit, range, syncs, afterCommit, writes }
}

async function main() {
  for (const repeat of [{}, { recurrence }]) {
    const hotel = fixture(null, 'HOTEL')
    assert.equal((await hotel.submit({ ...newContact, resourceId: 'room1', ...repeat })).status, 409)
    assert.deepEqual(hotel.writes, [])
  }
  const paused = fixture('no-dpa')
  const baseline = structuredClone(paused.state)
  for (const repeat of [{}, { recurrence }]) {
    assert.equal((await paused.submit({ ...newContact, ...repeat })).status, 409)
  }
  assert.deepEqual(paused.state, baseline)
  assert.deepEqual(paused.writes, [])
  assert.deepEqual(paused.syncs, [])
  for (const repeat of [{}, { recurrence }]) {
    for (const contact of [newContact, selected, byPhone]) {
      const test = fixture('insert')
      const before = structuredClone(test.state)
      const response = await test.submit({ ...contact, ...repeat })
      assert.equal(response.status, 409)
      assert.deepEqual(test.writes, [contact === newContact ? 'create' : 'update'])
      assert.deepEqual(test.state, before)
      assert.deepEqual(test.syncs, [])
      assert.deepEqual(test.afterCommit, [])
    }
    const duplicate = fixture()
    duplicate.state.customers.push({ id: 'other', businessId, phone: 'fixture-4' })
    const before = structuredClone(duplicate.state)
    const conflict = await duplicate.submit({ customerId: original.id, customerPhone: 'fixture-4', ...repeat })
    assert.equal(conflict.status, 409)
    assert.match(conflict.body.error, /Telefonul aparține/)
    assert.deepEqual(duplicate.state, before)

    const venue = fixture()
    const rental = { ...newContact, ...repeat, serviceId: 'venue-service-room1' }
    const mismatch = await venue.submit({ ...rental, resourceId: 'room2' })
    assert.equal(mismatch.status, 400)
    assert.match(mismatch.body.error, /Sala nu corespunde/)
    assert.deepEqual(venue.writes, [])
    assert.deepEqual(venue.state.bookings, [])
    assert.equal((await venue.submit(rental)).status, 200)
    assert.equal(venue.state.bookings.length, repeat.recurrence ? 3 : 1)
    assert.ok(venue.state.bookings.every(row => row.resourceId === 'room1'))
    assert.deepEqual(venue.state.requests, [])

    const form = { ...newContact, ...repeat, cnas: true }
    const clinic = fixture()
    assert.equal((await clinic.submit({ ...form, cnas: 'yes' })).status, 400)
    assert.equal((await clinic.submit({ ...form, serviceId: 'private' })).status, 409)
    assert.deepEqual(clinic.writes, [])
    assert.equal((await clinic.submit(form)).status, 200)
    assert.equal(clinic.state.bookings.length, repeat.recurrence ? 3 : 1)
    assert.deepEqual(clinic.state.requests, clinic.state.bookings.map(({ id }) => ({
      bookingId: id, businessId, status: 'REQUESTED',
    })))
    assert.ok((await clinic.range()).body.events.every(event => event.cnasStatus === 'REQUESTED'))
    assert.ok((await clinic.range('0')).body.events.every(event => !('cnasStatus' in event)))
    clinic.state.requests[0].businessId = 'other'
    assert.ok(!('cnasStatus' in (await clinic.range()).body.events[0]))

    for (const category of ['SALON', 'MEDICAL']) {
      const other = fixture(undefined, category)
      assert.equal((await other.submit(form)).status, 403)
      assert.deepEqual(other.writes, [])
      assert.equal((await other.submit({ ...form, cnas: false })).status, 200)
      assert.deepEqual(other.state.requests, [])
      assert.ok((await other.range()).body.events.every(event => !('cnasStatus' in event)))
    }

    const broken = fixture('request')
    const initial = structuredClone(broken.state)
    await assert.rejects(broken.submit(form), /request insert failed/)
    assert.deepEqual(broken.state, initial)
    assert.deepEqual(broken.afterCommit, [])
    assert.deepEqual(broken.syncs, [])
  }
  console.log('PASS CNAS eligibility, atomic requests, clinic-only calendar range and recurring bookings')
  console.log('PASS single and recurring insert conflicts roll back new, edited and restored customers')
  console.log('PASS single and recurring rental bookings infer the associated room and reject a different one')

  const lateConflict = fixture('recheck')
  assert.equal((await lateConflict.submit({ ...newContact, recurrence })).status, 409)
  assert.deepEqual(lateConflict.writes, [])
  assert.deepEqual(lateConflict.afterCommit, [])

  const edit = fixture()
  assert.equal((await edit.submit(selected)).status, 200)
  assert.deepEqual(edit.state.customers, [{ ...original, name: 'New', phone: 'fixture-2', archivedAt: null }])

  const single = fixture()
  const response = await single.submit(byPhone)
  assert.equal(response.status, 200)
  assert.equal(response.body.booking.customerId, original.id)
  assert.equal(response.body.booking.status, 'CONFIRMED')
  assert.equal(response.body.booking.channel, 'MANUAL')
  assert.deepEqual(single.state.customers, [{ ...original, archivedAt: null }])
  assert.deepEqual(single.syncs, [{ id: response.body.booking.id, committed: true }])

  const series = fixture()
  const result = await series.submit({ ...newContact, recurrence })
  assert.equal(result.status, 200)
  assert.deepEqual(result.body, { seriesId: 'series', count: 3 })
  assert.equal(series.state.customers.length, 2)
  assert.equal(series.state.series[0].customerId, 'new')
  assert.equal(series.state.bookings.length, 3)
  assert.ok(series.state.bookings.every(row => row.customerId === 'new' && row.seriesId === 'series'))
  assert.equal(series.afterCommit.length, 1)
  assert.deepEqual(series.syncs, [])
  await series.afterCommit[0]()
  assert.deepEqual(series.syncs, series.state.bookings.map(({ id }) => ({ id, committed: true })))
  console.log('PASS recurrence recheck, phone collision, name preservation and calendar sync after commit')
}

main().catch(error => { console.error(error); process.exitCode = 1 })
