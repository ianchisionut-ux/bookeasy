const assert = require('node:assert/strict')
const { test } = require('node:test')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

// Use the real handlers and Google client, with in-memory rows and no network.
function load(file, mocks, fetch) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true,
  } }).outputText
  const exports = {}
  new Function('require', 'exports', 'fetch', code)(name => mocks[name] ?? require(name), exports, fetch)
  return exports
}

const startAt = new Date('2040-01-03T08:00:00Z')
const endAt = new Date('2040-01-03T08:30:00Z')
const moved = { startAt: '2040-01-10T08:00:00.000Z' }
const token = '17118e23-bd06-4239-94b9-7dc92c304163'
const adminPath = 'app/api/business/bookings/[id]'
const invoke = (handler, body = {}) => handler({
  json: async () => body, headers: { get: () => 'https://test.invalid' }, nextUrl: { origin: 'https://test.invalid' },
}, { params: Promise.resolve({ id: 'b' }) })

function matches(row, where) {
  return !!row && Object.entries(where).every(([key, value]) => {
    if (value === undefined) return true
    if (value instanceof Date) return row[key]?.getTime() === value.getTime()
    if (value?.in) return value.in.includes(row[key])
    if (value && 'not' in Object(value)) return row[key] !== value.not
    return row[key] === value
  })
}

function setup(overrides = {}, connected = false) {
  const state = {
    row: {
      id: 'b', businessId: 'company', status: 'CONFIRMED', startAt, endAt, createdAt: new Date('2040-01-01'),
      customerConfirmed: null, confirmationRequestSent: true, confirmationRequestToken: token,
      confirmationSeenByAdmin: false, unconfirmedAlertSent: true, reminder24hSent: true, reminder1hSent: true,
      business: { teamSize: 1, timezone: 'Europe/Bucharest', reminderMinutesBefore: 60, smsReconfirmationEnabled: true },
      googleCalendarEventId: null, googleCalendarSyncError: null, googleCalendarSyncedAt: null, googleCalendarSyncAttemptedAt: null,
      ...overrides,
    },
    sent: [], requests: [], connected, deleteStatus: 204,
  }
  const prisma = {
    $transaction: fn => fn(prisma),
    cnasRequest: {
      updateMany: async ({ where, data }) => {
        assert.equal(where.businessId, 'company')
        assert.equal(where.bookingId, 'b')
        state.review = data
      },
    },
    booking: {
      findUnique: async () => structuredClone(state.row),
      findMany: async () => [structuredClone(state.row)],
      updateMany: async ({ where, data }) => {
        state.beforeUpdate?.(data)
        if (!matches(state.row, where)) return { count: 0 }
        Object.assign(state.row, data)
        return { count: 1 }
      },
      update: async args => {
        assert.equal((await prisma.booking.updateMany(args)).count, 1)
        return structuredClone(state.row)
      },
      deleteMany: async ({ where }) => {
        state.beforeDelete?.()
        if (!matches(state.row, where)) return { count: 0 }
        state.row = null
        return { count: 1 }
      },
    },
    googleCalendarConnection: {
      findFirst: async () => state.connected ? { id: 'g', calendarId: 'calendar', syncEnabled: true } : null,
      update: async () => ({}),
    },
  }
  const mocks = {
    '@/lib/business-categories': load('lib/business-categories.ts', {}),
    'next/server': { NextResponse: Response },
    '@/lib/business-auth': { auth: async () => ({ businessId: 'company' }) },
    '@/lib/booking-conflict': { isBookingConflict: () => false },
    '@/lib/availability': { isWithinWorkingHours: async () => true, isIntervalBlocked: async () => !!state.blocked, hasActiveBookingConflict: async () => false },
    '@/lib/prisma': { prisma }, '@/lib/crypto': { decrypt: () => 'fake' },
    '@/lib/business-plans': { effectiveBusinessPlan: () => 'STANDARD' },
    '@/lib/smsapi': { smsApiAvailability: () => ({ online: true }) },
    '@/lib/confirmation-request': { sendConfirmationRequest: async booking => {
      state.sent.push(booking)
      return { success: true, channel: 'SMS', status: 'SENT' }
    } },
    '@/lib/messenger-reconfirmation': {}, '@/lib/sms-job-status': {},
  }
  const google = load('lib/google-calendar.ts', mocks, async (url, init) => {
    const method = init.method ?? 'GET'
    state.requests.push(method)
    if (method === 'GET') return Response.json({ items: [{ id: 'event' }] })
    assert.match(url, /events\/event$/)
    if (method === 'DELETE') return new Response(null, { status: state.deleteStatus })
    if (method === 'PUT') {
      await state.duringPut()
      return Response.json({})
    }
    throw new Error('Unexpected Google request')
  })
  mocks['@/lib/google-calendar'] = google
  state.sync = () => google.syncBookingToGoogle('b')
  state.patch = body => invoke(load(adminPath + '/route.ts', mocks).PATCH, body)
  state.remove = () => invoke(load(adminPath + '/delete-permanently/route.ts', mocks).DELETE)
  state.sms = () => invoke(load('app/api/public/bookings/[id]/sms-confirmation/route.ts', mocks).POST, { token, action: 'CANCEL' })
  state.request = () => invoke(load(adminPath + '/send-confirmation-request/route.ts', mocks).POST, { channel: 'SMS' })
  state.cron = () => load('lib/scheduled-reconfirmation.ts', mocks).sendScheduledReconfirmations(new Date('2040-01-03T07:05:00Z'))
  return state
}

test('historical lodging appointments allow cancellation but no room changes, moves or reactivation', async () => {
  const s = setup({ business: { category: 'PENSIUNE' } })
  assert.equal((await s.patch(moved)).status, 409)
  assert.equal((await s.patch({ resourceId: 'new-room' })).status, 409)
  assert.equal((await s.patch({ status: 'CANCELLED' })).status, 200)
  assert.equal((await s.patch({ status: 'PENDING' })).status, 409)
})

test('clinic review applies only to the same appointment time, not moves or reactivation', async () => {
  const s = setup({ business: { category: 'CLINICA' } })
  assert.equal((await s.patch({ startAt: startAt.toISOString() })).status, 200)
  assert.equal(s.review, undefined)
  assert.equal((await s.patch(moved)).status, 200)
  assert.deepEqual(s.review, { status: 'REQUESTED', reviewedAt: null, reviewedBy: null })
  const cancelled = setup({ business: { category: 'CLINICA' }, status: 'CANCELLED' })
  assert.equal((await cancelled.patch({ status: 'CONFIRMED' })).status, 200)
  assert.deepEqual(cancelled.review, s.review)
})

test('moving an appointment resets the previous reply and alerts, unchanged start preserves them', async () => {
  const s = setup({ customerConfirmed: true })
  assert.equal((await s.patch({ startAt: startAt.toISOString(), status: 'CONFIRMED' })).status, 200)
  assert.equal(s.row.customerConfirmed, true)
  assert.equal(s.row.confirmationRequestToken, token)
  assert.equal((await s.patch(moved)).status, 200)
  assert.equal(s.row.customerConfirmed, null)
  assert.equal(s.row.confirmationRequestToken, null)
  assert.equal(s.row.confirmationSeenByAdmin, true)
  for (const key of ['confirmationRequestSent', 'unconfirmedAlertSent', 'reminder24hSent', 'reminder1hSent']) assert.equal(s.row[key], false)
  assert.equal((await s.request()).status, 200)
  assert.notEqual(s.sent[0].confirmationRequestToken, token)
  assert.equal(s.sent[0].startAt.toISOString(), moved.startAt)
})

test('a later block cannot prevent cancelling the existing slot but still blocks moves and reactivation', async () => {
  const s = setup()
  s.connected = false
  s.blocked = true
  assert.equal((await s.patch(moved)).status, 409)
  assert.equal((await s.patch({ status: 'CANCELLED', startAt: startAt.toISOString() })).status, 200)
  assert.equal((await s.patch({ status: 'CONFIRMED' })).status, 409)
  s.blocked = false
  assert.equal((await s.patch({ status: 'CONFIRMED' })).status, 200)
  assert.equal(s.row.confirmationRequestToken, null)
  assert.equal((await s.sms()).status, 404)
})

test('old SMS cannot cancel after a move, even when submitted during the move', async () => {
  const s = setup()
  await s.patch(moved)
  assert.equal((await s.sms()).status, 404)
  assert.equal(s.row.status, 'CONFIRMED')
  const race = setup()
  race.beforeUpdate = () => { race.row.startAt = new Date(moved.startAt) }
  assert.equal((await race.sms()).status, 409)
  assert.equal(race.row.status, 'CONFIRMED')
})

test('a concurrent customer reply wins over a stale edit', async () => {
  const s = setup()
  s.beforeUpdate = () => { s.row.customerConfirmed = true }
  assert.equal((await s.patch(moved)).status, 409)
  assert.equal(s.row.customerConfirmed, true)
  assert.deepEqual(s.row.startAt, startAt)
})

test('manual and automated requests cannot claim a stale snapshot after a move', async () => {
  const old = process.env.SMSAPI_AUTO_RECONFIRMATION
  try {
    process.env.SMSAPI_AUTO_RECONFIRMATION = 'true'
    for (const manual of [true, false]) {
      const s = setup({ confirmationRequestToken: null, confirmationRequestSent: false })
      s.beforeUpdate = () => { s.row.startAt = new Date(moved.startAt) }
      if (manual) assert.equal((await s.request()).status, 409)
      else assert.equal((await s.cron()).reconfirmations, 0)
      assert.deepEqual(s.sent, [])
      assert.equal(s.row.confirmationRequestToken, null)
    }
  } finally {
    if (old === undefined) delete process.env.SMSAPI_AUTO_RECONFIRMATION
    else process.env.SMSAPI_AUTO_RECONFIRMATION = old
  }
})

test('local-only bookings are deleted without calling Google', async () => {
  const s = setup()
  assert.equal((await s.remove()).status, 200)
  assert.equal(s.row, null)
  assert.deepEqual(s.requests, [])
})

test('permanent deletion removes known and orphaned events, tolerating 404 and 410', async () => {
  for (const status of [204, 404, 410]) {
    const s = setup({ googleCalendarEventId: status === 204 ? null : 'event' }, true)
    s.deleteStatus = status
    assert.equal((await s.remove()).status, 200)
    assert.equal(s.row, null)
    assert.deepEqual(s.requests, status === 204 ? ['GET', 'DELETE'] : ['DELETE'])
  }
})

test('a Google outage keeps a retryable cancellation, then cron and a retry finish without duplicate DELETE', async t => {
  t.mock.method(console, 'error', () => {})
  const s = setup({ googleCalendarEventId: 'event' }, true)
  s.deleteStatus = 503
  const result = await s.remove()
  assert.equal(result.status, 503)
  assert.equal((await result.json()).cancelled, true)
  assert.equal(s.row.status, 'CANCELLED')
  assert.equal(s.row.googleCalendarEventId, 'event')
  assert.equal(s.row.googleCalendarSyncedAt, null)
  s.deleteStatus = 204
  await s.sync()
  assert.equal((await s.remove()).status, 200)
  assert.deepEqual(s.requests, ['DELETE', 'DELETE'])
  assert.equal(s.row, null)
})

test('disconnected account with an existing event retains its cancellation', async () => {
  const s = setup({ googleCalendarEventId: 'event' })
  assert.equal((await s.remove()).status, 503)
  assert.equal(s.row.status, 'CANCELLED')
  assert.equal(s.row.googleCalendarEventId, 'event')
  assert.deepEqual(s.requests, [])
})

test('concurrent reactivation prevents permanent deletion', async () => {
  const s = setup({ googleCalendarEventId: 'event' }, true)
  s.beforeDelete = () => { s.row.status = 'CONFIRMED' }
  assert.equal((await s.remove()).status, 409)
  assert.equal(s.row.status, 'CONFIRMED')
})

test('a concurrent Google writer cannot outlive permanent deletion', async () => {
  const s = setup({ googleCalendarEventId: 'event' }, true)
  s.duringPut = async () => {
    assert.equal((await s.remove()).status, 503)
    assert.equal(s.row.status, 'CANCELLED')
  }
  await s.sync()
  assert.equal((await s.remove()).status, 200)
  assert.deepEqual(s.requests, ['PUT', 'DELETE'])
  assert.equal(s.row, null)
})

test('a cron retry can recover a crashed writer even after refreshing the attempt timestamp', async () => {
  const s = setup({
    status: 'CANCELLED', googleCalendarEventId: 'event', googleCalendarSyncAttemptedAt: new Date(),
    googleCalendarSyncError: 'Sincronizare Google Calendar în curs până la 2020-01-01T10:00:00.000Z',
  }, true)
  assert.equal(await s.sync(), 'removed')
  assert.equal(s.row.googleCalendarSyncError, null)
  assert.deepEqual(s.requests, ['DELETE'])
})
