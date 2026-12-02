import assert from 'node:assert/strict'
import {
  bookingDateKey,
  bucharestDateKey,
  isPastBucharestDate,
  nextBucharestBookingDays,
} from '../lib/public-booking-dates.ts'

const winterBeforeMidnight = new Date('2026-12-01T21:59:00.000Z')
const winterAfterMidnight = new Date('2026-12-01T22:00:00.000Z')
const summerBeforeMidnight = new Date('2026-07-01T20:59:00.000Z')
const summerAfterMidnight = new Date('2026-07-01T21:00:00.000Z')

for (const visitorTimeZone of ['UTC', 'Asia/Tokyo', 'America/Los_Angeles']) {
  process.env.TZ = visitorTimeZone

  assert.equal(bucharestDateKey(winterBeforeMidnight), '2026-12-01')
  assert.equal(bucharestDateKey(winterAfterMidnight), '2026-12-02')
  assert.equal(bucharestDateKey(summerBeforeMidnight), '2026-07-01')
  assert.equal(bucharestDateKey(summerAfterMidnight), '2026-07-02')

  const days = nextBucharestBookingDays(3, winterAfterMidnight)
  assert.deepEqual(days.map(bookingDateKey), ['2026-12-02', '2026-12-03', '2026-12-04'])
  assert.equal(days[0].getUTCDate(), 2)
  assert.equal(days[0].getUTCDay(), 3) // Wednesday: day number and label refer to the same date.
  assert.equal(isPastBucharestDate('2026-12-01', winterAfterMidnight), true)
  assert.equal(isPastBucharestDate('2026-12-02', winterAfterMidnight), false)

  // The Romanian DST transition must not skip or duplicate a booking day.
  assert.deepEqual(
    nextBucharestBookingDays(3, new Date('2026-03-28T22:30:00.000Z')).map(bookingDateKey),
    ['2026-03-29', '2026-03-30', '2026-03-31'],
  )
}

console.log('Public booking calendar dates use Europe/Bucharest across visitor timezones and DST.')
