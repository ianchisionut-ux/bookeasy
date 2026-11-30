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

async function main() {
  await testUnifiedLogin()
  let roomCount = 0
  let savedProfile
  const prisma = {
    business: {
      findUnique: async () => ({ category: 'EVENT_VENUE', categoryLocked: false, onboardingDone: false, city: 'Zalău', _count: { services: 0, resources: roomCount, workingHours: 1 } }),
      findUniqueOrThrow: async () => ({ slug: 'test-venue' }),
      update: async ({ data }) => { savedProfile = data },
      updateMany: async () => ({ count: 1 }),
    },
    $executeRaw: async () => {},
    $transaction: async (operation) => operation(prisma),
  }
  const onboarding = load('app/api/onboarding/route.ts', {
    '@/lib/business-public-slug': { setPublicSlug: async () => {} },
    'next/server': { NextResponse: { json } },
    '@/lib/prisma': { prisma },
    '@/lib/business-auth': { auth: async () => ({ businessId: 'venue' }) },
    '@/lib/venue-services': { ensureVenueService: async () => {} },
    '@/lib/romanian-cities': { canonicalCity: value => value },
    '@/lib/business-categories': { PUBLIC_CATEGORIES: ['SALON', 'EVENT_VENUE'], isAppointmentCategory: value => value === 'SALON' },
    '@/lib/launch-campaign': { LaunchSignupError: class extends Error {}, activateLaunch: async () => {}, activateStandardSubscription: async () => {}, launchSignupData: async () => ({}), lockLaunchBusiness: async () => {} },
    '@/lib/promotion-campaigns': { hasOpenPromotion: async () => false },
  })
  const profile = { name: 'Afacere de test', city: 'Zalău', address: 'Adresă de test', contactPhone: '' }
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
