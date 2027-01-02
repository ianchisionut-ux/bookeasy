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
  let cnasEnabled = false
  let lastBooking
  let attempts = 0
  let expectedIgnored
  const saved = { name: 'Initial', archived: true }
  const customer = { upsert: async () => { saved.archived = false; return { id: 'customer' } } }
  const tx = { customer, clientProfile: {
    findUnique: async () => null,
    upsert: async ({update}) => { saved.name = update.firstName; return { id: 'profile' } },
  }, $queryRaw: async () => [{ id: 'customer' }], booking: {
    findUnique: async () => previous,
    updateMany: async ({ where }) => {
      if (previous.status !== 'PENDING' || previous.customerConfirmed !== null) return { count: 0 }
      if (where.cnasRequest?.is === null && previous.cnasRequest) return { count: 0 }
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
      lastBooking = data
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
  let agreement = false
  const route = load('app/api/public/bookings/route.ts', {
    '@/lib/contact-phone': load('lib/contact-phone.ts'),
    '@/lib/dpa-status': { mayTakeBooking: async () => agreement },
    '@/lib/business-categories': load('lib/business-categories.ts'),
    '@/lib/cnas': { canRequestCnas: async (client, businessId, serviceId) => {
      assert.equal(client, tx)
      assert.equal(businessId, 'business')
      assert.equal(serviceId, 'service')
      return cnasEnabled
    } },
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
  for (const customerPhone of ['0000000000', '9999999999', '+40 000 000 000', '+40 0712345678', 'text0712345678']) {
    const invalid = await route.POST({ ...req, json: async () => ({ ...input, customerPhone }) })
    assert.equal(invalid.status, 400)
    assert.match(invalid.body.error, /telefon/)
  }
  business.teamSize = 2
  assert.equal((await route.POST(req)).status, 400, 'team appointments require a practitioner')
  business.teamSize = 1
  const ordinary = { ...req, json: async () => ({ ...input, reschedule: undefined }) }
  assert.equal((await route.POST(ordinary)).status, 409)
  assert.equal(attempts, 0, 'missing DPA blocks intake before writes')
  agreement = true
  assert.equal((await route.POST(ordinary)).status, 409)
  assert.equal(attempts, 1)
  agreement = false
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

  assert.equal(lastBooking.cnasRequest, undefined, 'ordinary bookings have no coverage request')
  expectedIgnored = undefined
  agreement = true
  const withCnas = (cnas) => route.POST({ ...req, json: async () => ({ ...input, reschedule: undefined, cnas }) })
  for (const category of ['SALON', 'MEDICAL', 'MEDICAL_ESTETIC', 'PSIHOLOGIE', 'KINETOTERAPIE']) {
    business.category = category
    assert.equal((await withCnas(true)).status, 400, category)
  }
  business.category = 'CLINICA'
  assert.equal((await withCnas('true')).status, 400)
  assert.equal((await withCnas(true)).status, 409, 'reject a stale or disabled option')
  assert.equal(created, 1)
  assert.equal((await withCnas(false)).status, 200)
  assert.equal(lastBooking.cnasRequest, undefined)
  cnasEnabled = true
  const accepted = await withCnas(true)
  assert.equal(accepted.status, 200)
  assert.deepEqual(lastBooking.cnasRequest, { create: { businessId: 'business' } })
  assert.equal(lastBooking.notes, undefined)
  assert.doesNotMatch(JSON.stringify(accepted.body), /cnas/i)
  console.log('PASS public CNAS requests are clinic-only, opt-in and saved in the booking transaction')

  expectedIgnored = 'old'
  Object.assign(previous, { status: 'PENDING', customerConfirmed: null, cnasRequest: { status: 'ACCEPTED' } })
  const transfer = cnas => route.POST({ ...req, json: async () => ({ ...input, cnas }) })
  const blocked = await transfer(undefined)
  assert.equal(blocked.status, 409)
  assert.doesNotMatch(JSON.stringify(blocked.body), /cnas|accepted/i)
  assert.equal(previous.status, 'PENDING')
  cnasEnabled = false
  assert.equal((await transfer(true)).status, 409)
  assert.equal(previous.status, 'PENDING')
  assert.equal((await transfer(false)).status, 200)
  assert.equal(previous.status, 'CANCELLED')
  assert.equal(lastBooking.cnasRequest, undefined)
  Object.assign(previous, { status: 'PENDING', customerConfirmed: null })
  cnasEnabled = true
  assert.equal((await transfer(true)).status, 200)
  assert.deepEqual(lastBooking.cnasRequest, { create: { businessId: 'business' } })
  console.log('PASS old CNAS bookings stay active until an explicit private transfer or a fresh coverage request')
}

async function testBotTransfers() {
  const business = { id: 'clinic', category: 'CLINICA', accountActive: true }
  const messages = []
  let status = 'PENDING', hasRequest = true, syncs = 0
  const matches = where => where.businessId === 'clinic' && where.id === 'old' &&
    where.customer.facebookUserId === 'patient' && where.confirmationRequestToken === token &&
    where.confirmationRequestSent && where.customerConfirmed === null && where.status.in.includes(status)
  const prisma = {
    business: { findUnique: async () => business }, channel: { findUnique: async () => ({ status: 'ACTIVE' }) },
    chatMessage: { create: async ({ data }) => messages.push(data.text) },
    conversation: { findFirst: async () => null, create: async () => {} },
    booking: {
      findUnique: async () => ({ businessId: 'clinic', serviceId: 's' }),
      findFirst: async ({ where }) => matches(where) && where.startAt.gt && hasRequest && where.cnasRequest.is.businessId === 'clinic' ? { id: 'old' } : null,
      updateMany: async ({ where, data }) => {
        if (business.category !== 'CLINICA') assert.equal(where.cnasRequest, undefined)
        if (!matches(where) || (where.cnasRequest?.is === null && hasRequest)) return { count: 0 }
        status = data.status
        return { count: 1 }
      },
    },
  }
  const { processIncomingMessage } = load('lib/bot-engine.ts', {
    './prisma': { prisma }, './rate-limit': { rateLimit: async () => ({ allowed: true }) },
    './business-plan-access': { businessHasPlan: async () => true },
    './conversation-state-machine': { proceedToDaySelection: async () => ({ reply: { kind: 'text', text: 'pick a day' }, newState: {} }) },
    './channel-senders': { sendMessage: async ({ text }) => messages.push(text) }, './email': {},
    './google-calendar': { syncBookingToGoogle: async () => { syncs++ } },
  })
  const move = (user, key) => processIncomingMessage({
    businessId: 'clinic', channel: 'FACEBOOK', externalUserId: user, channelId: 'channel',
    text: 'REMINDER_RESCHEDULE_old.' + key,
  })
  await move('patient', 'stale')
  await move('other', token)
  assert.doesNotMatch(messages.join(' '), /clinica/)
  await move('patient', token)
  assert.match(messages.at(-1), /contactează direct clinica/)
  assert.doesNotMatch(messages.join(' '), /cnas|decontare/i)
  assert.equal(status, 'PENDING')
  assert.equal(syncs, 0)
  hasRequest = false
  for (const category of ['CLINICA', 'SALON']) {
    business.category = category
    status = 'PENDING'
    await move('patient', token)
    assert.equal(status, 'CANCELLED')
    assert.equal(messages.at(-1), 'pick a day')
  }
  assert.equal(syncs, 2)
  console.log('PASS bot preserves covered bookings, rejects stale or foreign replies and leaves ordinary reschedules intact')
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
    '@/lib/dpa-status': { dpaStatus: async () => ({ allowed: true }) },
    '@/lib/business-categories': load('lib/business-categories.ts'),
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

function testCnasBookingForm() {
  const { createElement } = require('react')
  const { renderToStaticMarkup } = require('react-dom/server')
  const BookingFlow = load('app/[slug]/rezerva/booking-flow.tsx', {
    'next/link': () => null,
    '@/components/ui/input': { Input: () => null },
    '@/components/ui/button': { Button: ({ children }) => children },
    '@/components/arrival-opt-in': () => null,
    '@/lib/fetch-with-timeout': {}, '@/lib/cookie-consent': {}, '@/lib/analytics-conversion': {},
    '@/lib/business-categories': load('lib/business-categories.ts'),
    '@/lib/public-booking-dates': load('lib/public-booking-dates.ts'),
  }).default
  const render = props => renderToStaticMarkup(createElement(BookingFlow, {
    businessId: 'b', businessSlug: 'test', category: 'CLINICA', isMultiPractitioner: false,
    accentColor: '#111111', accentSoftColor: '#fafafa',
    services: [{ id: 's', name: 'Test', price: 150, durationMin: 30 }, { id: 'p', name: 'Privat', price: null, durationMin: 20 }],
    cnasOptions: { serviceIds: ['s'], referralServiceIds: ['s'] }, ...props,
  }))
  for (const variant of ['page', 'panel']) {
    const form = render({ variant })
    assert.match(form, /150 lei \(tarif privat\)/)
    assert.match(form, /checked=""[^>]*\/>Regim privat/)
    assert.match(form, /Prin CNAS/)
    assert.doesNotMatch(form, /biletul de trimitere/i)
    assert.doesNotMatch(render({ variant, initialServiceId: 'p' }), /booking-coverage/)
    assert.doesNotMatch(render({ variant, cnasOptions: null }), /CNAS|booking-coverage/)
    assert.doesNotMatch(render({ variant, category: 'MEDICAL' }), /CNAS|booking-coverage/)
  }
  const move = render({ reschedule: { bookingId: 'old', token } })
  assert.match(move, /Alege din nou tipul/)
  assert.doesNotMatch(move, /checked=""/)
  const transfer = { reschedule: { bookingId: 'old', token }, cnasOptions: null, confirmPrivateTransfer: true }
  assert.match(render(transfer), /Confirm reprogramarea în regim privat/)
  assert.doesNotMatch(render(transfer), /checked=""/)
  assert.doesNotMatch(render({ ...transfer, category: 'SALON' }), /Confirm reprogramarea/)
  assert.doesNotMatch(render({ ...transfer, confirmPrivateTransfer: false }), /Confirm reprogramarea/)
  console.log('PASS both booking forms offer CNAS only on enabled clinic services, default to private and ask again for transfers')
}

async function testReschedulePage() {
  const { renderToStaticMarkup } = require('react-dom/server')
  const business = { id: 'clinic', name: 'Test', category: 'SALON', slug: 'test', services: [{ id: 's', name: 'Test' }], resources: [], workingHours: [], publicListed: true, accountActive: true }
  const prisma = {
    business: { findUnique: async () => business },
    booking: { findFirst: async ({ where, select }) => {
      assert.equal(business.category, 'CLINICA')
      assert.equal(where.businessId, 'clinic')
      assert.equal(where.cnasRequest.is.businessId, 'clinic')
      assert.ok(where.startAt.gt instanceof Date)
      assert.equal(where.confirmationRequestSent, true)
      assert.equal(where.customerConfirmed, null)
      assert.deepEqual(where.status.in, ['PENDING', 'CONFIRMED'])
      assert.deepEqual(select, { id: true })
      return where.id === 'old' && where.confirmationRequestToken === token ? { id: 'old' } : null
    } },
  }
  const stay = load('lib/stay-rooms.ts', { './room-catalog': load('lib/room-catalog.ts') })
  const room = { id: 'secret-id', name: '  Studio   verde ', capacity: 2, basePrice: { toString: () => '199.95' } }
  const publicRoom = { title: 'Studio verde', capacity: 2, nightlyBani: 19995 }
  const hidden = { ...publicRoom, nightlyBani: null }
  assert.deepEqual(stay.publicStayRooms([{ ...room, get basePrice() { throw Error('private price read') } }], false), [hidden])
  for (const basePrice of [null, 'NaN', '0', '-4', '1000000', '50.005']) {
    assert.deepEqual(stay.publicStayRooms([{ ...room, basePrice }], true), [hidden])
  }
  for (const capacity of [null, 0, 1.5, 1001]) {
    assert.deepEqual(stay.publicStayRooms([{ ...room, capacity }], true), [])
  }
  let roomData
  const page = load('app/[slug]/rezerva/page.tsx', {
    '@/lib/dpa-status': { dpaStatus: async () => ({ allowed: true }) },
    './stay-inquiry': ({rooms}) => { roomData = rooms; return 'STAY_INQUIRY' },
    '@/lib/public-booking-dates': load('lib/public-booking-dates.ts'),
    '@/lib/stay-rooms': stay,
    '@/lib/cnas': { getCnasOptions: async () => null },
    '@/lib/public-booking-services': load('lib/public-booking-services.ts', { './business-categories': load('lib/business-categories.ts'), './venue-services': {} }),
    '@/lib/hero-image-position': load('lib/hero-image-position.ts'),
    '@/lib/business-public-slug': { redirectPublicAlias: async () => {} },
    '@/lib/prisma': { prisma }, 'next/navigation': {}, 'next/link': () => null, 'next/image': () => null,
    '@/components/ui/public-header': { PublicHeader: () => null }, '@/components/ui/back-link': { BackLink: () => null },
    '@/lib/venue-services': {}, '@/lib/business-categories': load('lib/business-categories.ts'),
    '@/lib/public-offers': load('lib/public-offers.ts', { './business-categories': load('lib/business-categories.ts'), './venue-services': {} }),
    '@/lib/auth': { auth: async () => null }, '@/lib/seo': {}, '@/lib/business-preview': {},
    '@/lib/public-booking-rules': load('lib/public-booking-rules.ts', { './prisma': { prisma } }),
    '@/components/business-preview-notice': () => null, '@/components/customer-google-account': () => 'GOOGLE_AUTH',
    './booking-flow': ({ reschedule, confirmPrivateTransfer }) => confirmPrivateTransfer ? 'CONFIRM_PRIVATE' : reschedule?.token === token && reschedule.bookingId === 'old' ? 'MOVE_FORM' : 'NEW_FORM',
  })
  const render = async searchParams => renderToStaticMarkup(await page.default({ params: { slug: 'test' }, searchParams }))
  assert.match(await render({}), /GOOGLE_AUTH/)
  const move = await render({ rescheduleId: 'old', rescheduleToken: token })
  assert.match(move, /MOVE_FORM/)
  assert.doesNotMatch(move, /GOOGLE_AUTH|NEW_FORM/)
  assert.doesNotMatch(await render({ rescheduleId: 'old' }), /GOOGLE_AUTH|NEW_FORM|MOVE_FORM/)
  business.category = 'CLINICA'
  assert.match(await render({ rescheduleId: 'old', rescheduleToken: token }), /CONFIRM_PRIVATE/)
  assert.doesNotMatch(await render({ rescheduleId: 'old', rescheduleToken: token.replace(/1$/, '2') }), /CONFIRM_PRIVATE/)
  business.services = []
  assert.doesNotMatch(await render({}), /GOOGLE_AUTH/)
  for (const type of load('lib/business-categories.ts').ACCOMMODATION_CATEGORIES) {
    business.category = type
    business.resources = []
    const inquiry = await render({})
    assert.match(inquiry, /STAY_INQUIRY/)
    assert.doesNotMatch(inquiry, /NEW_FORM|GOOGLE_AUTH|MOVE_FORM/)
    assert.deepEqual(roomData, [])
    business.resources = [room]
    business.showServicePrices = false
    await render({})
    assert.deepEqual(roomData, [hidden])
    business.showServicePrices = true
    await render({})
    assert.deepEqual(roomData, [publicRoom])
  }
  console.log('PASS stay inquiry projects only public room details and valid nightly rates in bani')
  console.log('PASS all lodging categories open an availability request instead of a time slot')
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
  const offers = load('lib/public-offers.ts', { './business-categories': load('lib/business-categories.ts'), './venue-services': venue })
  const business = { name: 'Test', slug: 'test', city: null, category: 'SALON', publicListed: true, accountActive: true,
    services: [], resources: [], photos: [], reviews: [], contactPhone: '0000000000' }
  const orphan = { ...business, slug: 'room', category: 'EVENT_VENUE', resources: [{ id: 'A' }], services: [{ id: venue.venueServiceId('B') }] }
  const shared = {
    '@/lib/category-seo': load('lib/category-seo.ts', { './business-categories': categories }),
    '@/lib/curiosities': load('lib/curiosities.ts'),
    '@/lib/booking-guides': load('lib/booking-guides.ts'),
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
    '@/lib/dpa-status': { dpaStatus: async () => ({ allowed: true }) },
    '@/lib/cnas': { getCnasOptions: async () => ({ serviceIds: ['s'], referralServiceIds: [] }) },
    '@/lib/hero-image-position': load('lib/hero-image-position.ts'),
    '@/lib/photo-limits': load('lib/photo-limits.ts'),
    '@/lib/google-place-links': load('lib/google-place-links.ts'),
    '@/lib/romanian-cities': load('lib/romanian-cities.ts'),
    '@/lib/public-booking-services': load('lib/public-booking-services.ts', { './business-categories': load('lib/business-categories.ts'), './venue-services': venue }),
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
  assert.doesNotMatch(open, /CNAS/)
  business.category = 'CLINICA'
  business.showServicePrices = true
  business.services[0].price = 150
  const clinic = await render()
  assert.match(clinic, /CNAS la cerere/)
  assert.match(clinic, /tarif privat/)
  for (const type of categories.ACCOMMODATION_CATEGORIES) {
    business.category = type
    const lodging = await render()
    assert.match(lodging, /Cere disponibilitatea/)
    assert.doesNotMatch(lodging, /BOOKING_FORM|CNAS la cerere/)
  }
  console.log('PASS inactive offers keep contact links and profiles, booking URLs return only for active services and matching rooms')
}

async function testDiscovery() {
  const { renderToStaticMarkup } = require('react-dom/server')
  const { createElement } = require('react')
  const category = load('lib/business-categories.ts')
  const catalog = category.SIGNUP_CATEGORY_GROUPS.flatMap(group => group.categories)
  assert.deepEqual([...new Set(catalog)].sort(), [...category.BUSINESS_CATEGORIES].sort())
  assert.equal(new Set(catalog).size, catalog.length)
  const beauty = category.SIGNUP_CATEGORY_GROUPS.find(group => group.id === 'beauty')
  for (const type of ['NAILS', 'LASHES', 'MAKE_UP', 'COSMETICA']) {
    assert.ok(beauty.categories.includes(type))
    assert.deepEqual(category.categoryDatabaseValues(type), [type])
  }
  assert.ok(!catalog.includes('CONSTRUCTII') && category.isPublicCategory('CONSTRUCTII'))
  assert.ok(category.ACCOMMODATION_CATEGORIES.every(type => !category.isAppointmentCategory(type)))
  const { BOOKING_GUIDES } = load('lib/booking-guides.ts')
  const { CURIOSITIES } = load('lib/curiosities.ts')
  const helpers = load('lib/marketplace-offers.ts')
  const { searchTerms, matchOffers, showDiscoveryAd, offerHref } = helpers
  const venue = load('lib/venue-services.ts', { './prisma': {} })
  const { publicBookingServices } = load('lib/public-booking-services.ts', { './business-categories': load('lib/business-categories.ts'), './venue-services': venue })
  const salon = { name: 'Salon', city: 'Zalău', slug: 'salon', category: 'SALON', resources: [],
    showServicePrices: false, services: [
      { id: 'a', name: 'Șuvițe', price: 789, durationMin: 120 },
      { id: 'b', name: 'Tuns scurt', price: 456, durationMin: 30 },
    ] }
  const offers = publicBookingServices(salon)
  assert.equal(offers[0].price, null)
  assert.equal(publicBookingServices({ ...salon, showServicePrices: true })[0].price, 789)
  const fields = [salon.name, salon.city]
  assert.deepEqual(matchOffers(searchTerms('ZALAU suvite'), fields, offers), [offers[0]])
  assert.equal(matchOffers(searchTerms('suvite scurt'), fields, offers), null)
  assert.deepEqual(matchOffers(searchTerms('salon'), fields, []), [])
  assert.equal(offerHref('salon', 'a + b'), '/salon/rezerva?serviciu=a%20%2B%20b')
  const filters = { city: 'ALL', group: 'ALL', category: 'ALL', when: 'ANY', query: '', favoritesOnly: false }
  assert.ok(showDiscoveryAd(filters, 'beauty', 3))
  assert.ok(!showDiscoveryAd(filters, 'health', 5))
  assert.ok(!showDiscoveryAd(filters, 'beauty', 2))
  for (const change of [{ city: 'Zalau' }, { query: 'tuns' }, { favoritesOnly: true }, { when: 'TODAY' }, { group: 'beauty' }, { category: 'NAILS' }]) {
    assert.ok(!showDiscoveryAd({ ...filters, ...change }, 'beauty', 5))
  }
  const { GuideQuestions } = load('app/stiai-ca/guide-questions.tsx', { '@/lib/interface-language': load('lib/interface-language.ts') })
  assert.deepEqual(Object.keys(BOOKING_GUIDES).sort(), [...category.PUBLIC_CATEGORIES].sort())
  for (const key of category.PUBLIC_CATEGORIES) {
    assert.ok(CURIOSITIES.some(entry => entry.category === key))
    const { questions } = BOOKING_GUIDES[key]
    assert.equal(new Set(questions).size, 3)
    const html = renderToStaticMarkup(createElement(GuideQuestions, { questions }))
    assert.equal(html.match(/type="checkbox"/g).length, 3)
  }
  const cities = load('lib/romanian-cities.ts')
  const common = {
    '@/components/ui/brand-logo': () => null,
    '@/lib/marketplace-offers': helpers, '@/lib/business-categories': category, '@/lib/romanian-cities': cities,
    '@/lib/hero-image-position': load('lib/hero-image-position.ts'), 'next/image': () => null,
    'next/link': ({ children }) => children, '@/lib/client-geolocation': {}, '@/lib/client-location': {},
    '@/lib/romanian-city-coordinates': { ROMANIAN_CITY_COORDINATES: [] }, './marketplace.css': {},
    '@/components/marketplace-hero-videos': () => null, '@/components/client-install-banner': () => null,
    '@/components/discover-ad': load('components/discover-ad.tsx', { '@/lib/adsense': load('lib/adsense.ts') }),
  }
  const { OfferComparison } = load('app/descopera/offer-comparison.tsx', {
    ...common, 'next/link': ({ children, href }) => createElement('a',{href},children),
  })
  const compare = renderToStaticMarkup(createElement(OfferComparison, {
    open:true, bookable: new Set(['active']),
    listings: ['active','paused'].map(slug => ({slug,name:slug, city:'Zalău',offers:[{name:'Tuns',id:'s',price:null,durationMin:30}]})),
  }))
  assert.match(compare,/href="\/active\/rezerva\?serviciu=s"/)
  assert.match(compare,/href="\/paused"/)
  assert.doesNotMatch(compare,/\/paused\/rezerva/)
  const client = load('app/descopera/marketplace-client.tsx', {
    '@/components/interface-language': { LanguageSwitch: () => 'EN' },
    ...common, './offer-comparison': load('app/descopera/offer-comparison.tsx', common),
  })
  const marketplace = load('lib/public-marketplace.ts', { './business-categories': category, './romanian-cities': cities })
  const render = async count => {
    const page = load('app/descopera/page.tsx', {
      ...common, './marketplace-client': client, '@/lib/public-booking-services': { publicBookingServices },
      '@/lib/public-offers': load('lib/public-offers.ts', { './business-categories': load('lib/business-categories.ts'), './venue-services': venue }),
      '@/lib/prisma': { prisma: { business: { findMany: async ({ select }) => {
        assert.deepEqual(select.services.where, { active: true })
        return Array.from({ length: count }, (_, i) => ({ ...salon, slug: 'salon' + i, rating: null }))
      } } } },
      '@/lib/public-marketplace': marketplace, '@/lib/seo': { jsonLd: JSON.stringify },
      '@/components/ui/public-footer': { PublicFooter: () => null },
    })
    const content = await page.default()
    const props = content.props.children[0].props.businesses
    assert.doesNotMatch(JSON.stringify(props), /789|456|resources|showServicePrices/)
    return renderToStaticMarkup(content)
  }
  assert.doesNotMatch(await render(0), /adsbygoogle|Compară servicii/)
  const single = await render(1)
  const navbar = single.slice(single.indexOf('<header'), single.indexOf('</header>'))
  assert.match(navbar, /role="search"[\s\S]*id="marketplace-query"[\s\S]*aria-controls="marketplace-search-fields"[\s\S]*aria-controls="marketplace-location"[\s\S]*id="client-city"[\s\S]*Locația mea[\s\S]*EN/)
  assert.equal((single.match(/id="marketplace-query"/g) ?? []).length, 1)
  assert.doesNotMatch(single, /marketplace-search-card|marketplace-search-section/)
  assert.match(single, /marketplace-hero-heading[\s\S]*marketplace-when-label[\s\S]*Când\?[\s\S]*marketplace-categories-title/)
  assert.match(single, /Șuvițe/)
  assert.match(single, /Compară servicii/)
  assert.doesNotMatch(single, /adsbygoogle|Clinică/)
  assert.doesNotMatch(await render(3), /adsbygoogle/)
  process.env.NEXT_PUBLIC_DISCOVERY_ADS = 'true'
  try {
    assert.equal((await render(3)).match(/class="adsbygoogle"/g)?.length, 1)
  } finally { delete process.env.NEXT_PUBLIC_DISCOVERY_ADS }
  console.log('PASS discovery: filtered service search, hidden prices, meaningful categories, guides, ad eligibility and server-rendered pages')
}

async function main() {
  if (process.argv.includes('--discovery')) return testDiscovery()
  if (process.argv.includes('--signal')) return testAtomicTransfer()
  await testPublicOffers()
  await testDiscovery()
  testCnasBookingForm()
  await testRoomIsolation()
  await testDaylightSaving()
  await testRescheduleLink()
  await testAtomicTransfer()
  await testBotTransfers()
  await testRescheduleAvailability()
  await testPractitionerEligibility()
  await testReschedulePage()
}
main().catch(error => { console.error(error); process.exitCode = 1 })
