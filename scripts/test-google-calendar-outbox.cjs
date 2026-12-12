const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function load(file, mocks) {
  const moduleRef = { exports: {} }
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
  new Function('require', 'module', 'exports', code)(name => name in mocks ? mocks[name] : require(name), moduleRef, moduleRef.exports)
  return moduleRef.exports
}
const booking = {
  id: 'booking-1', businessId: 'business-1', seriesId: 'series-1',
  startAt: new Date('2030-01-01T10:00:00Z'), status: 'CONFIRMED',
  googleCalendarEventId: 'event-1', googleCalendarSyncedAt: new Date(),
  googleCalendarSyncAttemptedAt: null,
}
const cronRows = [booking, ...Array.from({ length: 30 }, (_, index) => ({
  id: `old-${index}`, businessId: 'business-1', status: 'CONFIRMED',
  startAt: new Date('2030-01-01T10:00:00Z'), googleCalendarSyncedAt: null,
  googleCalendarSyncAttemptedAt: new Date(Date.now() - 3600000),
}))]
const synced = []
let afterCalled = false
const prisma = {
  $transaction: async callback => callback(prisma),
  bookingSeries: { findFirst: async () => ({ id: 'series-1', businessId: 'business-1' }), update: async () => ({}) },
  booking: {
    findFirst: async ({ where }) => {
      assert.equal(where.OR, undefined, 'the remaining check must include bookings cooling down')
      return cronRows.find(row => row.googleCalendarSyncedAt === null) ?? null
    },
    findMany: async ({ where, orderBy, take }) => {
      if (orderBy) {
        assert.equal(orderBy[0].googleCalendarSyncAttemptedAt.nulls, 'first')
        return cronRows.filter(row => row.googleCalendarSyncedAt === null)
          .sort((a, b) => a.googleCalendarSyncAttemptedAt === null ? -1 : b.googleCalendarSyncAttemptedAt === null ? 1 : a.googleCalendarSyncAttemptedAt - b.googleCalendarSyncAttemptedAt)
          .slice(0, take).map(row => ({ id: row.id, googleCalendarSyncAttemptedAt: row.googleCalendarSyncAttemptedAt }))
      }
      return where.seriesId === booking.seriesId ? [{ id: booking.id }] : []
    },
    updateMany: async ({ where, data }) => {
      const row = cronRows.find(item => item.id === where.id) ?? booking
      if (where.googleCalendarSyncAttemptedAt !== undefined && where.googleCalendarSyncAttemptedAt !== row.googleCalendarSyncAttemptedAt) return { count: 0 }
      Object.assign(row, data)
      return { count: 1 }
    },
  },
}
const series = load('app/api/business/booking-series/[id]/route.ts', {
  'next/server': { after: () => { afterCalled = true }, NextResponse: Response },
  '@/lib/business-auth': { auth: async () => ({ businessId: 'business-1' }) },
  '@/lib/prisma': { prisma },
  '@/lib/google-calendar': { syncBookingToGoogle: async id => synced.push(id) },
})
const cron = load('app/api/cron/google-calendar-sync/route.ts', {
  'next/server': { NextResponse: Response },
  '@/lib/cron-auth': { isAuthorizedCronRequest: () => true },
  '@/lib/prisma': { prisma },
  '@/lib/google-calendar': { syncBookingToGoogle: async id => synced.push(id) },
})

async function main() {
  const result = await series.DELETE(new Request('https://bookeasy.ro/api/business/booking-series/series-1', { method: 'DELETE' }), { params: Promise.resolve({ id: 'series-1' }) })
  assert.equal(result.status, 200)
  assert.equal(afterCalled, true)
  assert.equal(synced.length, 0, 'simulate worker termination before after()')
  assert.equal(booking.status, 'CANCELLED')
  assert.equal(booking.googleCalendarSyncedAt, null, 'series mutation must persist the pending marker')
  const retried = await (await cron.GET(new Request('https://bookeasy.ro/api/cron/google-calendar-sync'))).json()
  assert.equal(retried.claimed, 30)
  assert.equal(retried.pending, true)
  assert.equal(synced[0], booking.id, 'NULL-first ordering must prioritize the new cancellation over old retries')
  console.log('PASS Google Calendar cron: dropped after() is recovered before 30 old retries')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
