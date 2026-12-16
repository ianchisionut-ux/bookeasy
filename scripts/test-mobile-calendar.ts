import assert from 'node:assert/strict'
import { format } from 'date-fns'
import { blockLabel, calendarBlock, wholeDayBlock } from '../app/dashboard/calendar/calendar-blocks'
import { canPreviewBusiness } from '../lib/business-preview'

// An all-day block is stored as Bucharest midnights. The last selected
// day is inclusive in the dialog and exclusive on the server.
for (const [first, last, after, duration, label] of [
  ['2026-03-29', '2026-03-29', '2026-03-30', 23, '29 martie 2026'],
  ['2026-10-25', '2026-10-25', '2026-10-26', 25, '25 octombrie 2026'],
  ['2026-09-10', '2026-09-12', '2026-09-13', 72, '10–12 septembrie 2026'],
  ['2026-12-30', '2027-01-02', '2027-01-03', 96, '30 dec 2026–2 ian 2027'],
] as const) {
  const { start, end } = wholeDayBlock(first, last)
  assert.equal((+end - +start) / 3_600_000, duration)
  const block = calendarBlock(start, end)
  assert.equal(block.allDay, true)
  assert.equal(format(block.start, 'yyyy-MM-dd'), first)
  assert.equal(format(block.end, 'yyyy-MM-dd'), after)
  assert.equal(blockLabel(block.start, block.end), label)
  assert.equal(calendarBlock(start, new Date(+end - 60_000)).allDay, false)
}
assert.equal(canPreviewBusiness('a', { role: 'OWNER', businessId: 'a' }), true)
assert.equal(canPreviewBusiness('a', { role: 'OWNER', businessId: 'b' }), false)
assert.equal(canPreviewBusiness('a', { role: 'SUPER_ADMIN' }), true)
assert.equal(canPreviewBusiness('a', { role: 'CUSTOMER', businessId: 'a' }), false)
console.log('PASS mobile calendar periods, DST, inclusive labels and public links access')
