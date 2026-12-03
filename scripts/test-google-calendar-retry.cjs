const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const booking = {
  id: 'booking-1', businessId: 'business-1', practitionerId: null,
  status: 'PENDING', startAt: new Date('2030-01-01T10:00:00Z'), endAt: new Date('2030-01-01T11:00:00Z'),
  googleCalendarEventId: null, googleCalendarSyncedAt: null, googleCalendarSyncError: null,
  customer: { name: 'Fictiv', phone: '0700000000' }, service: { name: 'Consultație' },
  business: { teamSize: 1, timezone: 'Europe/Bucharest' }, practitioner: null,
}
const events = new Map()
let failBookingSave = false
let cancelDuringPut = false
let postCount = 0
const connection = { id: 'calendar-1', businessId: booking.businessId, calendarId: 'calendar-id', accessToken: 'token', refreshToken: null, expiresAt: null, syncEnabled: true, includeCustomerDetails: false }
const prisma = {
  booking: {
    findUnique: async () => ({ ...booking }),
    update: async ({ data }) => {
      Object.assign(booking, data)
      return booking
    },
    updateMany: async ({ where, data }) => {
      if (failBookingSave && data.googleCalendarEventId) { failBookingSave = false; throw new Error('database unavailable') }
      if (where.status !== booking.status || where.startAt.getTime() !== booking.startAt.getTime() || where.endAt.getTime() !== booking.endAt.getTime()) return { count: 0 }
      Object.assign(booking, data)
      return { count: 1 }
    },
  },
  googleCalendarConnection: { findFirst: async () => connection, update: async () => connection },
}
const mockFetch = async (input, init = {}) => {
  const url = new URL(input)
  const method = init.method ?? 'GET'
  const eventId = url.pathname.match(/\/events\/([^/]+)$/)?.[1]
  if (method === 'GET' && url.searchParams.has('privateExtendedProperty')) {
    const bookingId = url.searchParams.get('privateExtendedProperty').split('=')[1]
    return Response.json({ items: [...events.values()].filter(event => event.extendedProperties.private.bookeasyBookingId === bookingId) })
  }
  if (method === 'POST' && url.pathname.endsWith('/events')) {
    postCount++
    const event = JSON.parse(init.body)
    if (events.has(event.id)) return new Response(null, { status: 409 })
    events.set(event.id, event)
    return Response.json(event)
  }
  if (method === 'PUT' && eventId) {
    if (!events.has(eventId)) return new Response(null, { status: 404 })
    const event = { ...JSON.parse(init.body), id: eventId }
    events.set(eventId, event)
    if (cancelDuringPut) {
      cancelDuringPut = false
      booking.status = 'CANCELLED'
      booking.googleCalendarSyncedAt = null
    }
    return Response.json(event)
  }
  if (method === 'DELETE' && eventId) {
    events.delete(eventId)
    return new Response(null, { status: 204 })
  }
  throw new Error(`Unexpected Google request ${method} ${url}`)
}
const source = fs.readFileSync(path.join(__dirname, '../lib/google-calendar.ts'), 'utf8')
const moduleRef = { exports: {} }
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
const mocks = { '@/lib/prisma': { prisma }, '@/lib/crypto': { decrypt: value => value, encrypt: value => value } }
new Function('require', 'module', 'exports', code)(name => name in mocks ? mocks[name] : require(name), moduleRef, moduleRef.exports)

async function main() {
  const originalFetch = global.fetch
  const originalError = console.error
  global.fetch = mockFetch
  console.error = () => {}
  try {
    failBookingSave = true
    await moduleRef.exports.syncBookingToGoogle(booking.id)
    assert.equal(events.size, 1)
    assert.equal(postCount, 1)
    assert.match(booking.googleCalendarSyncError, /database unavailable/)

    await moduleRef.exports.syncBookingToGoogle(booking.id)
    assert.equal(events.size, 1)
    assert.equal(postCount, 1, 'retry must reuse the orphaned event')
    assert.ok(booking.googleCalendarSyncedAt instanceof Date)
    assert.equal(booking.googleCalendarSyncError, null)

    cancelDuringPut = true
    await moduleRef.exports.syncBookingToGoogle(booking.id)
    assert.equal(booking.status, 'CANCELLED')
    assert.equal(booking.googleCalendarSyncedAt, null, 'concurrent cancellation must remain pending')
    booking.googleCalendarEventId = null
    await moduleRef.exports.syncBookingToGoogle(booking.id)
    assert.equal(events.size, 0, 'cancellation must discover an orphaned event')
    console.log('PASS Google Calendar: crash retry reuses event and concurrent cancellation remains pending')
  } finally {
    global.fetch = originalFetch
    console.error = originalError
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
