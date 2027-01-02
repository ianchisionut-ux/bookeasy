const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const root = path.join(__dirname, '..')
function load(file, mocks) {
  const module = { exports: {} }
  const output = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  new Function('require', 'module', 'exports', output)(name => name in mocks ? mocks[name] : require(name), module, module.exports)
  return module.exports
}

const json = (body, options) => ({ body, status: options?.status ?? 200 })
const request = body => ({
  headers: new Headers({ origin: 'https://bookeasy.ro' }),
  nextUrl: { origin: 'https://bookeasy.ro' },
  json: async () => body,
})

async function testUnifiedLogin() {
  let authConfig
  let accounts = []
  let allowed = true
  const limits = []
  const nextAuth = config => { authConfig = config; return {} }
  const passAccount = { email: 'test@example.invalid', emailVerificationRequired: false, emailVerifiedAt: null }
  const customer = { ...passAccount, id: 'customer', accountKind: 'CUSTOMER', role: 'CUSTOMER', password: 'personal-password', businessId: null }
  const business = { ...passAccount, id: 'business-user', accountKind: 'BUSINESS', role: 'OWNER', password: 'business-password', businessId: 'business' }
  load('lib/auth.ts', {
    'next-auth': { __esModule: true, default: nextAuth, CredentialsSignin: class extends Error {} },
    'next-auth/providers/credentials': options => options,
    'next-auth/providers/google': options => options,
    './native-google-auth': { consumeNativeGoogleFlow: async () => ({ id: 'google:fixture', role: 'CUSTOMER' }) },
    './prisma': { prisma: { user: { findMany: async ({ where }) => accounts.filter(user =>
      user.email === where.email && where.accountKind.in.includes(user.accountKind)) } } },
    bcryptjs: { compare: async (password, hash) => password === hash },
    './rate-limit': { rateLimit: async key => { limits.push(key); return { allowed } } },
    'next/headers': {},
    './superadmin-business-access': {},
    './session-revocation': { accountSessionRevoked: async () => false },
  })
  const { authorize } = authConfig.providers[0]
  const login = (password, accountType = 'auto') => authorize({
    email: ' TEST@example.invalid ', password, accountType,
  }, request({}))
  accounts = [customer]
  assert.equal((await login('personal-password')).id, 'customer')
  assert.equal(limits.length, 2)
  accounts = [business]
  assert.equal((await login('business-password')).role, 'OWNER')
  accounts = [customer, business]
  assert.equal((await login('personal-password')).role, 'CUSTOMER')
  assert.equal((await login('business-password')).businessId, 'business')
  assert.equal(await login('wrong-password'), null)
  assert.equal(await login('business-password', 'customer'), null)
  accounts = [customer, { ...business, password: customer.password }]
  await assert.rejects(login('personal-password'), { code: 'account_choice_required' })
  assert.equal((await login('personal-password', 'business')).id, 'business-user')
  assert.equal((await login('personal-password', 'customer')).id, 'customer')
  accounts = [{ ...customer, emailVerificationRequired: true }]
  await assert.rejects(login('personal-password'), { code: 'email_not_verified' })
  accounts = [{ ...business, role: 'CUSTOMER' }]
  assert.equal(await login('business-password'), null)
  accounts = [{ ...business, role: 'SUPER_ADMIN' }]
  assert.equal((await login('business-password')).role, 'SUPER_ADMIN')
  const providerProfile = { sub: 'fixture', email: passAccount.email, email_verified: true }
  const providerAccount = { provider: 'google', providerAccountId: providerProfile.sub }
  assert.equal(await authConfig.callbacks.signIn({ account: providerAccount, profile: providerProfile }), true)
  assert.equal((await authConfig.callbacks.jwt({ token: {}, account: providerAccount, profile: providerProfile })).role, 'CUSTOMER')
  assert.equal((await authorize({ accountType: 'customer', nativeFlowId: 'test', nativeVerifier: 'test' }, request({}))).role, 'CUSTOMER')
  assert.equal(await authorize({ accountType: 'business', nativeFlowId: 'test', nativeVerifier: 'test' }, request({})), null)
  allowed = false
  await assert.rejects(login('business-password'), /Prea multe încercări/)
  console.log('PASS unified login matches passwords, preserves separate account roles and handles duplicate credentials')
}

function loadOnboarding(prisma, campaign = {}, role = 'OWNER') {
  class LaunchSignupError extends Error {
    constructor(message, status = 400) { super(message); this.status = status }
  }
  return load('app/api/onboarding/route.ts', {
    '@/lib/contact-phone': load('lib/contact-phone.ts', {}),
    '@/lib/business-public-slug': { setPublicSlug: async () => {} },
    'next/server': { NextResponse: { json } },
    '@/lib/prisma': { prisma },
    '@/lib/business-auth': { auth: async () => ({ businessId: 'venue', role }) },
    '@/lib/venue-services': load('lib/venue-services.ts', { './prisma': { prisma } }),
    '@/lib/onboarding-hours': load('lib/onboarding-hours.ts', {}),
    '@/lib/romanian-cities': { canonicalCity: value => value },
    '@/lib/business-categories': { BUSINESS_CATEGORIES: ['SALON', 'EVENT_VENUE'], isAccommodationCategory: () => false, isAppointmentCategory: value => value === 'SALON' },
    '@/lib/launch-campaign': { LaunchSignupError, activateLaunch: async () => {}, activateStandardSubscription: async () => {}, launchSignupData: async () => ({}), lockLaunchBusiness: async () => {}, ...campaign },
    '@/lib/promotion-campaigns': { hasOpenPromotion: async () => false },
  })
}

const validHours = [{ weekday: 1, startTime: '09:00', endTime: '18:00' }]

async function testOnboardingRetries() {
  let state = {
    business: { category: 'SALON', city: 'Zalău', onboardingDone: false, showServicePrices: true },
    hours: validHours,
    services: [{ id: 'existing', businessId: 'venue', active: true, type: 'APPOINTMENT', name: 'Tuns', durationMin: 30, price: '50.00' }],
    rooms: [],
  }
  let failHours = false
  let activations = 0
  const prisma = {
    $transaction: async operation => {
      const draft = structuredClone(state)
      const rentalMatches = (row, where) => row.businessId === where.businessId &&
        where.id.in.includes(row.id) && row.type === where.type && row.active === where.active
      const tx = {
        business: {
          findUnique: async () => {
            assert.equal(tx.locked, true)
            return { ...draft.business, workingHours: draft.hours, resources: draft.rooms.map(({ id }) => ({ id })) }
          },
          update: async ({ data }) => Object.assign(draft.business, data),
          updateMany: async ({ data }) => Object.assign(draft.business, data),
        },
        workingHours: {
          deleteMany: async () => { draft.hours = [] },
          createMany: async ({ data }) => {
            if (failHours) throw new Error('simulated write failure')
            draft.hours = data
          },
        },
        service: {
          findFirst: async ({ where }) => draft.services.find(row => rentalMatches(row, where)) ?? null,
          updateMany: async ({ where, data }) => draft.services.filter(row => rentalMatches(row, where)).forEach(row => Object.assign(row, data)),
          findMany: async ({ where }) => draft.services.filter(row => row.businessId === where.businessId &&
            (where.id ? where.id.in.includes(row.id) : row.active === where.active && row.type === where.type)),
          createMany: async ({ data }) => draft.services.push(...data.map(row => ({ ...row, active: true }))),
          upsert: async ({ where, create, update }) => {
            const existing = draft.services.find(row => row.id === where.id)
            if (existing) Object.assign(existing, update)
            else draft.services.push(create)
          },
        },
        resource: {
          findMany: async () => [...draft.rooms],
          create: async ({ data }) => {
            const room = { ...data, id: 'room-' + draft.rooms.length }
            draft.rooms.push(room)
            return room
          },
        },
      }
      const result = await operation(tx)
      state = draft
      return result
    },
  }
  const campaign = {
    lockLaunchBusiness: async (tx, businessId) => { assert.equal(businessId, 'venue'); tx.locked = true },
    activateStandardSubscription: async () => { activations++ },
  }
  const route = loadOnboarding(prisma, campaign)
  const submit = (step, data = {}) => route.POST(request({ step, data }))
  for (const workingHours of [
    [], [{ ...validHours[0], weekday: 7 }], [{ ...validHours[0], weekday: 1.5 }],
    [{ ...validHours[0], endTime: '25:00' }], [{ ...validHours[0], endTime: '09:00' }],
    [{ ...validHours[0], endTime: '08:00' }],
    [validHours[0], validHours[0]],
    [{ weekday: 1, startTime: '15:00', endTime: '19:00' }, validHours[0]],
    [validHours[0], { weekday: 1, startTime: '10:00', endTime: '11:00' }],
  ]) {
    assert.equal((await submit(2, { workingHours })).status, 400)
    assert.deepEqual(state.hours, validHours)
    state.hours = workingHours
    const invalidHours = await submit(5)
    assert.equal(invalidHours.status, 400)
    assert.equal(invalidHours.body.repairStep, 2)
    assert.equal(state.business.onboardingDone, false)
    assert.equal(activations, 0)
    state.hours = validHours
  }
  const replacement = { workingHours: [{ weekday: 6, startTime: '00:00', endTime: '23:59' }] }
  failHours = true
  await assert.rejects(submit(2, replacement), /simulated write failure/)
  assert.deepEqual(state.hours, validHours)
  failHours = false
  assert.equal((await submit(2, { workingHours: [
    { weekday: 1, startTime: '12:30', endTime: '16:15' },
    { weekday: 1, startTime: '09:00', endTime: '12:30' },
    { weekday: 2, startTime: '09:00', endTime: '12:30' },
  ] })).status, 200, 'adjacent shifts and matching times on different days are valid')
  assert.equal((await submit(2, replacement)).status, 200)
  assert.deepEqual(state.hours, [{ ...replacement.workingHours[0], businessId: 'venue' }])
  console.log('PASS invalid hours blocked on save and activation, failed replacement preserves hours')

  const item = { name: 'Tuns', durationMin: 30, price: 50 }
  const longer = { ...item, durationMin: 60 }
  const salon = { services: [item, longer, longer] }
  assert.equal((await submit(3, salon)).status, 200)
  assert.equal((await submit(3, salon)).status, 200)
  assert.equal((await submit(3, { services: [] })).status, 200)
  assert.equal(state.services.length, 2)
  assert.equal(state.services[0].id, 'existing')
  assert.equal(state.services[1].durationMin, 60)
  assert.equal(state.business.showServicePrices, true)
  console.log('PASS repeated service submissions preserve prior records, distinct durations and price visibility')

  state.business.category = 'EVENT_VENUE'
  const room = { name: 'Sala A', capacity: 100, price: 1200 }
  const venue = { services: [room, room], showServicePrices: false }
  assert.equal((await submit(3, venue)).status, 200)
  assert.equal((await submit(3, venue)).status, 200)
  const rental = state.services.find(row => row.type === 'VENUE_RENTAL')
  rental.name = 'Denumire personalizată'
  rental.active = false
  assert.equal((await submit(3, venue)).status, 400, 'replaying the room must not reactivate it')
  assert.equal((await submit(3, { services: [] })).status, 400)
  const inactive = await submit(5)
  assert.equal(inactive.status, 400)
  assert.equal(inactive.body.repairStep, 3)
  assert.match(inactive.body.error, /sală activă/)
  assert.equal(activations, 0)
  const reactivate = { services: [], reactivateRoomIds: [state.rooms[0].id] }
  const staff = loadOnboarding(prisma, campaign, 'STAFF')
  assert.equal((await staff.POST(request({ step: 3, data: reactivate }))).status, 403)
  assert.equal((await submit(3, { services: [], reactivateRoomIds: ['other-business'] })).status, 400)
  assert.equal(state.rooms.length, 1)
  assert.equal(state.services.filter(row => row.type === 'VENUE_RENTAL').length, 1)
  assert.deepEqual(state.services.find(row => row.type === 'VENUE_RENTAL'), rental)
  assert.equal(state.business.showServicePrices, false)
  assert.equal((await submit(3, { services: [{ ...room, name: 'Sala B' }] })).status, 200)
  assert.deepEqual(state.services.find(row => row.id === rental.id), rental, 'another active room leaves the original disabled')
  assert.equal((await submit(3, reactivate)).status, 200)
  assert.equal((await submit(3, reactivate)).status, 200)
  assert.deepEqual(state.services.find(row => row.id === rental.id), { ...rental, active: true })
  state.services.find(row => row.id === rental.id).active = false
  assert.equal((await submit(5)).status, 200)
  assert.equal((await submit(5)).status, 200)
  assert.equal(state.business.publicListed, true)
  assert.equal(activations, 1)
  assert.equal((await submit(3, venue)).status, 409)
  assert.equal(state.services.find(row => row.id === rental.id).active, false)
  console.log('PASS a bookable room is required, only the admin can opt in to reactivation, and retries preserve custom room details')
}

async function main() {
  await testUnifiedLogin()
  await testOnboardingRetries()
  let savedProfile
  const prisma = {
    business: {
      findUnique: async () => ({ category: 'EVENT_VENUE', categoryLocked: false, onboardingDone: false, city: 'Zalău', workingHours: validHours, resources: [] }),
      findUniqueOrThrow: async () => ({ slug: 'test-venue' }),
      update: async ({ data }) => { savedProfile = data },
      updateMany: async () => ({ count: 1 }),
    },
    $executeRaw: async () => {},
    $transaction: async (operation) => operation(prisma),
  }
  const onboarding = loadOnboarding(prisma)
  const profile = { name: 'Afacere de test', city: 'Zalău', address: 'Adresă de test', contactPhone: '+1 (202) 555-0104' }
  for (const contactPhone of ['', '0000000000', '07 11', '0040000000000', '07aa12345678']) {
    const bad = await onboarding.POST(request({ step: 1, data: { ...profile, contactPhone } }))
    assert.equal(bad.status, 400)
    assert.match(bad.body.error, /telefon/)
    assert.equal(savedProfile, undefined)
  }
  const profileStep = await onboarding.POST(request({ step: 1, data: { ...profile, latitude: 47, longitude: 23, mapLocationConfirmed: true } }))
  assert.equal(profileStep.status, 200)
  assert.deepEqual(savedProfile, profile)
  console.log('PASS onboarding saves the business address without setting a public pin')

  const emptyStep = await onboarding.POST(request({ step: 3, data: { services: [] } }))
  assert.equal(emptyStep.status, 400)
  assert.match(emptyStep.body.error, /cel puțin o sală/)
  const emptyActivation = await onboarding.POST(request({ step: 5, data: {} }))
  assert.equal(emptyActivation.status, 400)
  assert.match(emptyActivation.body.error, /cel puțin o sală/)
  console.log('PASS venue requires a room both at onboarding step 3 and activation')

  const originalKey = process.env.RESEND_API_KEY
  let accounts = []
  let lookupCount = 0
  const mail = []
  const recovery = load('app/api/auth/forgot-password/route.ts', {
    'next/server': { NextResponse: { json } },
    '@/lib/prisma': { prisma: { user: { findMany: async ({ where }) => {
      lookupCount++
      return accounts.filter(user => where.accountKind.in.includes(user.accountKind))
    } } } },
    '@/lib/password-tokens': {
      createPasswordToken: async id => 'token-for-' + id,
      sendPasswordResetEmail: async (email, token, accountType) => { mail.push({ email, token, accountType }) },
      withEmailTimeout: async pending => { await pending; return null },
    },
    '@/lib/rate-limit': { rateLimit: async () => ({ allowed: true }), getClientIp: () => '127.0.0.1' },
  })
  const recoveryRequest = () => request({ email: 'test@example.invalid', accountType: 'business' })
  try {
    delete process.env.RESEND_API_KEY
    const unavailable = await recovery.POST(recoveryRequest())
    assert.equal(unavailable.status, 503)
    assert.equal(lookupCount, 0)
    process.env.RESEND_API_KEY = 'test-key'
    const missingAccount = await recovery.POST(recoveryRequest())
    accounts = [
      { id: 'business', email: 'test@example.invalid', accountKind: 'BUSINESS' },
      { id: 'customer', email: 'test@example.invalid', accountKind: 'CUSTOMER' },
    ]
    const failedDelivery = await recovery.POST(recoveryRequest())
    assert.deepEqual(failedDelivery, missingAccount)
    assert.deepEqual(mail.map(({ accountType }) => accountType), ['business'])
    mail.length = 0
    const unifiedRecovery = await recovery.POST(request({ email: 'test@example.invalid' }))
    assert.deepEqual(unifiedRecovery, missingAccount)
    assert.deepEqual(mail.map(({ token, accountType }) => ({ token, accountType })), [
      { token: 'token-for-business', accountType: 'business' },
      { token: 'token-for-customer', accountType: 'customer' },
    ])
    console.log('PASS mail configuration, private failure responses, and reset links scoped to each account')
  } finally {
    if (originalKey === undefined) delete process.env.RESEND_API_KEY
    else process.env.RESEND_API_KEY = originalKey
  }
}

main().catch(error => { console.error(error); process.exitCode = 1 })
