const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const root = path.join(__dirname, '..')
function load(file, mocks = {}) {
  const module = { exports: {} }
  const source = fs.readFileSync(path.join(root, file), 'utf8')
  const code = ts.transpileModule(source, {
    fileName: file,
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText
  new Function('require', 'module', 'exports', code)(name => name in mocks ? mocks[name] : require(name), module, module.exports)
  return module.exports
}

const json = (body, options) => ({ body, status: options?.status ?? 200 })
const token = '00000000-0000-4000-8000-000000000001'

async function testDaylightSaving() {
  const prisma = {
    service: {
      findFirst: async () => ({ id: 'service', type: 'APPOINTMENT', durationMin: 30 }),
      findMany: async () => [{ durationMin: 30 }],
    },
    business: { findUnique: async () => ({ slotIntervalMinutes: 30, minLeadTimeMinutes: 0 }) },
    workingHours: { findMany: async () => [{ startTime: '09:00', endTime: '10:00' }] },
    booking: { findMany: async () => [] },
    blockedSlot: { findMany: async () => [] },
  }
  const { getDaySlotsWithStatus } = load('lib/availability.ts', { './prisma': { prisma } })
  for (const day of ['2026-03-29', '2026-10-25']) {
    const slots = await getDaySlotsWithStatus('business', 'service', new Date(`${day}T00:00:00Z`), true)
    const times = slots.map(slot => new Date(slot.time).toLocaleTimeString('en-GB', {
      timeZone: 'Europe/Bucharest', hour: '2-digit', minute: '2-digit', hour12: false,
    }))
    assert.deepEqual(times, ['09:00', '09:30'], day)
  }
  console.log('PASS Bucharest slots stay at 09:00 across both DST transitions')
}

async function testRescheduleLink() {
  const booking = {
    id: 'old', status: 'PENDING', startAt: new Date('2027-12-10T10:00:00Z'),
    confirmationRequestToken: token, confirmationRequestSent: true, customerConfirmed: null,
    business: { slug: 'salon' },
  }
  const route = load('app/api/public/bookings/[id]/sms-confirmation/route.ts', {
    'next/server': { NextResponse: { json } },
    '@/lib/prisma': { prisma: { booking: {
      findUnique: async () => booking,
      updateMany: async () => { throw new Error('Reschedule must not cancel before selection') },
    } } },
    '@/lib/google-calendar': { syncBookingToGoogle: async () => {} },
  })
  const response = await route.POST({ json: async () => ({ token, action: 'RESCHEDULE' }) }, { params: Promise.resolve({ id: 'old' }) })
  assert.equal(response.status, 200)
  assert.equal(response.body.rebookUrl, `/salon/rezerva?rescheduleId=old&rescheduleToken=${token}`)
  assert.equal(booking.status, 'PENDING')
  console.log('PASS reprogram link preserves original booking')
}

async function testAtomicTransfer() {
  const startAt = new Date('2027-12-11T10:00:00Z')
  const previous = {
    businessId: 'business', status: 'PENDING', startAt: new Date('2027-12-10T10:00:00Z'), signalCampaign: 'curiozitati',
    confirmationRequestToken: token, confirmationRequestSent: true, customerConfirmed: null,
  }
  let failCreate = true
  let created = 0
  let attempts = 0
  let expectedIgnored
  const saved = { name: 'Initial', archived: true }
  const customer = { upsert: async () => { saved.archived = false; return { id: 'customer' } } }
  const tx = { customer, clientProfile: {
    findUnique: async () => null,
    upsert: async ({update}) => { saved.name = update.firstName; return { id: 'profile' } },
  }, $queryRaw: async () => [{ id: 'customer' }], booking: {
    findUnique: async () => previous,
    updateMany: async () => {
      if (previous.status !== 'PENDING' || previous.customerConfirmed !== null) return { count: 0 }
      previous.status = 'CANCELLED'
      previous.customerConfirmed = false
      return { count: 1 }
    },
    create: async ({ data }) => {
      attempts++
      assert.equal(data.signalCampaign, expectedIgnored ? 'curiozitati' : 'bookeasy_30_zile_20261214')
      assert.equal(data.clientProfileId, 'profile')
      assert.equal(data.customerId, 'customer')
      if (failCreate) throw new Error('BOOKEASY_SLOT_CONFLICT')
      created++
      return { id: `new-${created}`, startAt: data.startAt, endAt: data.endAt }
    },
  } }
  const business = { id: 'business', publicListed: true, accountActive: true, latitude: null, longitude: null }
  const prisma = {
    business: { findUnique: async () => business },
    service: { findUnique: async () => ({ id: 'service', businessId: 'business', active: true, type: 'APPOINTMENT', durationMin: 30, name: 'Tuns' }) },
    booking: {
      findUnique: async () => previous,
      create: async () => { throw new Error('Creation must happen in transaction') },
    },
    $transaction: async callback => {
      const state = { status: previous.status, customerConfirmed: previous.customerConfirmed }
      const before = { ...saved }
      try { return await callback(tx) }
      catch (error) { Object.assign(previous, state); Object.assign(saved, before); throw error }
    },
  }
  const route = load('app/api/public/bookings/route.ts', {
    '@/lib/signal-campaign': load('lib/signal-campaign.ts'),
    '@/lib/public-booking-rules': load('lib/public-booking-rules.ts', { './prisma': { prisma } }),
    '@/lib/booking-conflict': { isBookingConflict: error => String(error?.message).includes('BOOKEASY_SLOT_CONFLICT') },
    'next/server': { NextResponse: { json } },
    '@/lib/prisma': { prisma },
    '@/lib/auth': { auth: async () => ({ role: 'CUSTOMER', userId: 'owner', user: { email: 'test@example.invalid' } }) },
    '@/lib/availability': {
      getDaySlotsWithStatus: async (businessId, serviceId, day, ignoreLeadTime, ignored) => {
        assert.equal(ignored, expectedIgnored)
        return [{ time: startAt.toISOString(), available: true }]
      },
      getPractitionerDaySlotsWithStatus: async () => [], getVenueDaySlotsWithStatus: async () => [],
      isSlotStillAvailable: async (businessId, serviceId, time, ignored) => ignored === expectedIgnored,
      isIntervalBlocked: async () => false,
      isWithinLeadTime: async () => false, isPractitionerSlotStillAvailable: async () => true,
      isWithinWorkingHours: async () => true,
    },
    '@/lib/venue-services': { venueServiceId: () => 'venue' },
    '@/lib/google-calendar': { syncBookingToGoogle: async () => {} },
    '@/lib/public-booking-calendar-sync': { schedulePublicBookingCalendarSync: () => {} },
    '@/lib/rate-limit': { getClientIp: () => '127.0.0.1', rateLimit: async () => ({ allowed: true }) },
    '@/lib/client-profile': load('lib/client-profile.ts', { './prisma': { prisma } }),
    '@/lib/customer-phone': { canonicalCustomerPhone: value => value },
    '@/lib/customer-lookup': load('lib/customer-lookup.ts', {
      '@/lib/prisma': { prisma }, '@/lib/customer-phone': { canonicalCustomerPhone: () => '+40712345678' },
    }),
    '@/lib/google-wallet': { createBookingWalletRedirectUrl: () => null },
  })
  const input = {
    businessId: 'business', serviceId: 'service', startAt: startAt.toISOString(),
    customerName: 'Client', customerPhone: '0712345678',
    googleAnalyticsConsent: true,
    reschedule: { bookingId: 'old', token },
  }
  const req = { json: async () => input, cookies: { get: () => ({ value: `${Date.now()}.bookeasy_30_zile_20261214` }) }, nextUrl: { origin: 'https://bookeasy.ro' } }
  business.teamSize = 2
  assert.equal((await route.POST(req)).status, 400, 'team appointments require a practitioner')
  business.teamSize = 1
  const ordinary = { ...req, json: async () => ({ ...input, reschedule: undefined }) }
  assert.equal((await route.POST(ordinary)).status, 409)
  assert.equal(attempts, 1)
  assert.deepEqual(saved, { name: 'Initial', archived: true }, 'a failed booking cannot change the profile or unarchive the customer')
  expectedIgnored = 'old'
  assert.equal((await route.POST(req)).status, 409)
  assert.equal(attempts, 2)
  assert.equal(previous.status, 'PENDING', 'failed new booking restores old one')
  assert.deepEqual(saved, { name: 'Initial', archived: true })
  failCreate = false
  assert.equal((await route.POST(req)).status, 200)
  assert.deepEqual(saved, { name: 'Client', archived: false })
  assert.equal(previous.status, 'CANCELLED')
  assert.equal(created, 1)
  assert.equal((await route.POST(req)).status, 409)
  assert.equal(created, 1, 'replay cannot create another booking')
  console.log('PASS failed transfer rolls back; successful transfer cancels old; token replay rejected')
}

async function testRescheduleAvailability() {
  const business = { id: 'b', category: 'SALON', teamSize: 1, publicListed: true, accountActive: true, slotIntervalMinutes: 30 }
  const previous = {
    id: 'old', businessId: 'b', status: 'CONFIRMED', startAt: new Date('2039-02-11T08:00:00Z'),
    endAt: new Date('2039-02-11T09:00:00Z'), confirmationRequestToken: token,
    confirmationRequestSent: true, customerConfirmed: null,
  }
  const bookings = [previous]
  const matches = where => bookings.filter(item =>
    item.id !== where.id?.not && item.startAt < where.startAt.lt && item.endAt > where.endAt.gt)
  const hours = { findMany: async () => [{ startTime: '09:00', endTime: '14:00' }] }
  const prisma = {
    business: { findUnique: async () => business },
    booking: {
      findUnique: async ({ where }) => where.id === previous.id ? previous : null,
      findMany: async ({ where }) => matches(where),
      findFirst: async ({ where }) => matches(where)[0] ?? null,
    },
    practitioner: { findFirst: async () => ({ id: 'staff' }) },
    resource: { findFirst: async () => ({ id: 'room' }) },
    service: {
      findFirst: async () => ({ id: 's', type: 'APPOINTMENT', durationMin: 60 }),
      findMany: async () => [{ durationMin: 60 }],
    },
    workingHours: hours, practitionerWorkingHours: hours,
    blockedSlot: { findMany: async () => [], findFirst: async () => null },
  }
  const availability = load('lib/availability.ts', { './prisma': { prisma } })
  const route = load('app/api/public/availability/route.ts', {
    'next/server': { NextResponse: { json } },
    '@/lib/prisma': { prisma },
    '@/lib/availability': availability,
    '@/lib/public-booking-dates': load('lib/public-booking-dates.ts'),
    '@/lib/public-booking-rules': load('lib/public-booking-rules.ts', { './prisma': { prisma } }),
    '@/lib/rate-limit': { getClientIp: () => '127.0.0.1', rateLimit: async () => ({ allowed: true }) },
  })
  const nextUrl = new URL('https://example.invalid/api/public/availability?businessId=b&serviceId=s&date=2039-02-11')
  const req = { nextUrl, json: async () => ({ bookingId: 'old', token }) }
  const target = new Date('2039-02-11T08:30:00Z')
  const open = async method => {
    const result = await method(req)
    assert.equal(result.status, 200)
    const slot = result.body.allSlots.find(item => item.time === target.toISOString())
    assert.equal(result.body.slots.includes(target.toISOString()), slot.available)
    return slot.available
  }
  assert.equal(await open(route.GET), false)
  assert.equal(await open(route.POST), true)
  assert.equal(await availability.isSlotStillAvailable('b', 's', target, 'old'), true)
  assert.equal((await route.POST({ nextUrl, json: async () => ({ bookingId: 'old', token: token.replace(/1$/, '2') }) })).status, 409)
  for (const change of [{ businessId: 'other' }, { status: 'CANCELLED' }, { customerConfirmed: true },
    { confirmationRequestSent: false }, { startAt: new Date(0) }]) {
    const saved = { ...previous }
    Object.assign(previous, change)
    assert.equal((await route.POST(req)).status, 409)
    Object.assign(previous, saved)
  }
  business.teamSize = 2
  assert.equal((await route.GET(req)).status, 400)
  nextUrl.searchParams.set('practitionerId', 'staff')
  assert.equal(await open(route.GET), false)
  assert.equal(await open(route.POST), true)
  assert.equal(await availability.isPractitionerSlotStillAvailable('b', 's', 'staff', target, 'old'), true)
  bookings.push({ id: 'other', startAt: previous.endAt, endAt: new Date('2039-02-11T10:00:00Z') })
  assert.equal(await open(route.POST), false)
  assert.equal(await availability.isPractitionerSlotStillAvailable('b', 's', 'staff', target, 'old'), false)
  assert.equal(await availability.isSlotStillAvailable('b', 's', target, 'old'), false)
  business.category = 'EVENT_VENUE'
  nextUrl.searchParams.delete('practitionerId')
  nextUrl.searchParams.set('resourceId', 'room')
  nextUrl.searchParams.set('serviceId', 'venue-service-room')
  nextUrl.searchParams.set('durationMinutes', '120')
  target.setUTCHours(7, 0)
  assert.equal(await open(route.GET), false)
  assert.equal(await open(route.POST), true)
  target.setUTCHours(8, 0)
  assert.equal(await open(route.POST), false)
  console.log('PASS valid reschedules can overlap only their own original appointment or room rental')
}

async function testPractitionerEligibility() {
  const staff = [{ id: 'A', active: false }, { id: 'B', active: true }]
  const assigned = ['A']
  const prisma = {
    business: { findFirst: async () => ({ id: 'b' }) },
    service: { findFirst: async () => ({ _count: { practitioners: assigned.length } }) },
    practitioner: { findMany: async ({ where }) => staff.filter(person =>
      person.active === where.active && (!where.services || assigned.includes(person.id))) },
  }
  const route = load('app/api/public/practitioners/route.ts', {
    'next/server': { NextResponse: { json } },
    '@/lib/prisma': { prisma },
  })
  const nextUrl = new URL('https://example.invalid/api/public/practitioners?businessId=b&serviceId=s')
  const eligible = async () => (await route.GET({ nextUrl })).body.practitioners.map(item => item.id)
  assert.deepEqual(await eligible(), [], 'inactive assignment cannot make a service universal')
  staff[0].active = true
  assert.deepEqual(await eligible(), ['A'])
  assigned.pop()
  assert.deepEqual(await eligible(), ['A', 'B'])
  console.log('PASS only unassigned services are open to every active practitioner')
}

async function testReschedulePage() {
  const { renderToStaticMarkup } = require('react-dom/server')
  const business = { name: 'Test', category: 'SALON', slug: 'test', services: [{ id: 's', name: 'Test' }], resources: [], workingHours: [], publicListed: true, accountActive: true }
  const prisma = { business: { findUnique: async () => business } }
  const page = load('app/[slug]/rezerva/page.tsx', {
    '@/lib/public-booking-services': load('lib/public-booking-services.ts', { './venue-services': {} }),
    '@/lib/hero-image-position': load('lib/hero-image-position.ts'),
    '@/lib/business-public-slug': { redirectPublicAlias: async () => {} },
    '@/lib/prisma': { prisma }, 'next/navigation': {}, 'next/link': () => null, 'next/image': () => null,
    '@/components/ui/public-header': { PublicHeader: () => null }, '@/components/ui/back-link': { BackLink: () => null },
    '@/lib/venue-services': {}, '@/lib/business-categories': load('lib/business-categories.ts'),
    '@/lib/public-offers': load('lib/public-offers.ts', { './venue-services': {} }),
    '@/lib/auth': { auth: async () => null }, '@/lib/seo': {}, '@/lib/business-preview': {},
    '@/lib/public-booking-rules': load('lib/public-booking-rules.ts', { './prisma': { prisma } }),
    '@/components/business-preview-notice': () => null, '@/components/customer-google-account': () => 'GOOGLE_AUTH',
    './booking-flow': ({ reschedule }) => reschedule?.token === token && reschedule.bookingId === 'old' ? 'MOVE_FORM' : 'NEW_FORM',
  })
  const render = async searchParams => renderToStaticMarkup(await page.default({ params: { slug: 'test' }, searchParams }))
  assert.match(await render({}), /GOOGLE_AUTH/)
  const move = await render({ rescheduleId: 'old', rescheduleToken: token })
  assert.match(move, /MOVE_FORM/)
  assert.doesNotMatch(move, /GOOGLE_AUTH|NEW_FORM/)
  assert.doesNotMatch(await render({ rescheduleId: 'old' }), /GOOGLE_AUTH|NEW_FORM|MOVE_FORM/)
  business.services = []
  assert.doesNotMatch(await render({}), /GOOGLE_AUTH/)
  console.log('PASS reschedule pages never offer an account redirect or silently start a new booking')
}

async function testRoomIsolation() {
  const start = new Date('2039-02-11T09:00:00Z')
  const end = new Date('2039-02-11T10:00:00Z')
  const rows = [
    { id: 'legacy', resourceId: null, serviceId: 'venue-service-A' },
    { id: 'new', resourceId: 'B', serviceId: 'venue-service-B' },
  ]
  const prisma = { booking: { findFirst: async ({ where }) => {
    assert.equal(where.businessId, 'b')
    assert.equal(where.startAt.lt, end)
    assert.equal(where.endAt.gt, start)
    return rows.find(row => row.id !== where.id?.not && where.OR.some(
      filter => Object.entries(filter).every(([key, value]) => row[key] === value)
    ))
  } } }
  const { hasActiveBookingConflict } = load('lib/availability.ts', { './prisma': { prisma } })
  const occupied = (room, except) => hasActiveBookingConflict('b', null, start, end, except, room)
  assert.equal(await occupied('A'), true)
  assert.equal(await occupied('B'), true)
  assert.equal(await occupied('C'), false)
  assert.equal(await occupied('A', 'legacy'), false)
  assert.equal(await occupied('B', 'new'), false)
  console.log('PASS room conflicts respect both legacy services and explicit room IDs')
}

async function testPublicOffers() {
  const { renderToStaticMarkup } = require('react-dom/server')
  const categories = load('lib/business-categories.ts')
  const marketplace = load('lib/public-marketplace.ts', {
    './business-categories': categories, './romanian-cities': load('lib/romanian-cities.ts'),
  })
  const seo = load('lib/seo.ts', { './public-marketplace': marketplace, './business-categories': categories })
  const venue = load('lib/venue-services.ts', { './prisma': {} })
  const offers = load('lib/public-offers.ts', { './venue-services': venue })
  const business = { name: 'Test', slug: 'test', city: null, category: 'SALON', publicListed: true, accountActive: true,
    services: [], resources: [], photos: [], reviews: [], contactPhone: '0000000000' }
  const orphan = { ...business, slug: 'room', category: 'EVENT_VENUE', resources: [{ id: 'A' }], services: [{ id: venue.venueServiceId('B') }] }
  const shared = {
    '@/lib/category-seo': load('lib/category-seo.ts', { './business-categories': categories }),
    '@/lib/curiosities': load('lib/curiosities.ts'),
    '@/lib/prisma': { prisma: { business: {
      findUnique: async () => business,
      findMany: async ({ select }) => {
        assert.deepEqual(select.services.where, { active: true })
        return [business, orphan]
      },
    } } },
    '@/lib/public-offers': offers, '@/lib/public-marketplace': marketplace, '@/lib/seo': seo,
  }
  const sitemap = load('app/sitemap.ts', shared).default
  const urls = async () => (await sitemap()).map(({ url }) => new URL(url).pathname)
  const profile = load('app/[slug]/page.tsx', {
    '@/lib/hero-image-position': load('lib/hero-image-position.ts'),
    '@/lib/photo-limits': load('lib/photo-limits.ts'),
    '@/lib/google-place-links': load('lib/google-place-links.ts'),
    '@/lib/romanian-cities': load('lib/romanian-cities.ts'),
    '@/lib/public-booking-services': load('lib/public-booking-services.ts', { './venue-services': venue }),
    '@/lib/public-booking-rules': load('lib/public-booking-rules.ts', { './prisma': shared['@/lib/prisma'] }),
    './rezerva/booking-flow': () => 'BOOKING_FORM',
    '@/components/select-service-button': ({ children }) => children,
    ...shared, '@/lib/business-categories': categories, '@/lib/business-public-slug': { redirectPublicAlias: async () => {} },
    '@/lib/auth': {}, '@/lib/business-preview': {}, '@/lib/review-privacy': {}, 'next/navigation': {},
    'next/image': () => null, 'next/link': ({ href }) => href, '@/components/share-booking-link': ({ url }) => `SHARE_LINK ${url}`,
    '@/components/ui/public-header': { PublicHeader: () => null }, '@/components/ui/back-link': { BackLink: () => null },
    '@/components/nearby-businesses': () => null, '@/components/business-directions': () => null,
    '@/components/business-preview-notice': () => null, '@/components/business-photo-gallery': { BusinessPhotoGallery: () => null },
  })
  const render = async () => renderToStaticMarkup(await profile.default({ params: { slug: 'test' } }))
  const paths = await urls()
  assert.ok(paths.includes('/test') && paths.includes('/room'))
  assert.ok(!paths.some(path => path.endsWith('/rezerva')))
  const empty = await render()
  assert.match(empty, /tel:0000000000/)
  assert.doesNotMatch(empty, /BOOKING_FORM/)
  assert.doesNotMatch(empty, /\/test\/rezerva|SHARE_LINK/)
  assert.equal(seo.businessMetadata(business, true, false).robots.index, false)
  assert.notEqual(seo.businessMetadata(business, false, false).robots?.index, false)
  business.services.push({ id: 's', name: 'Test', durationMin: 30 })
  orphan.resources.push({ id: 'B' })
  const next = await urls()
  assert.ok(next.includes('/test/rezerva') && next.includes('/room/rezerva'))
  const open = await render()
  assert.match(open, /BOOKING_FORM/)
  assert.match(open, /\/test\/rezerva/)
  assert.match(open, /SHARE_LINK/)
  console.log('PASS inactive offers keep contact links and profiles, booking URLs return only for active services and matching rooms')
}

async function main() {
  if (process.argv.includes('--signal')) return testAtomicTransfer()
  await testPublicOffers()
  await testRoomIsolation()
  await testDaylightSaving()
  await testRescheduleLink()
  await testAtomicTransfer()
  await testRescheduleAvailability()
  await testPractitionerEligibility()
  await testReschedulePage()
}
main().catch(error => { console.error(error); process.exitCode = 1 })
