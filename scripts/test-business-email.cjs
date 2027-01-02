const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const root = path.join(__dirname, '..')
function load(file, mocks) {
  const m = { exports: {} }
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {fileName: file, compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true, jsx: ts.JsxEmit.ReactJSX}}).outputText
  new Function('require', 'module', 'exports', code)(n => n in mocks ? mocks[n] : require(n), m, m.exports)
  return m.exports
}
async function main() {
  let config
  class CredentialsSignin extends Error {}
  let user = {id: 'user', email: 'test@example.invalid', password: 'correct', role: 'OWNER', accountKind: 'BUSINESS', businessId: 'business', emailVerificationRequired: true, emailVerifiedAt: null}
  load('lib/auth.ts', {
    'next-auth': {__esModule: true, default: c => {config = c; return {auth: async () => null}}, CredentialsSignin},
    './native-google-auth': {consumeNativeGoogleFlow: async () => null},
    'next-auth/providers/credentials': {__esModule: true, default: c => c},
    'next-auth/providers/google': {__esModule: true, default: c => c},
    './prisma': {prisma: {user: {findMany: async ({where}) => [user].filter(account =>
      account.email === where.email && where.accountKind.in.includes(account.accountKind)
    )}}},
    'bcryptjs': {__esModule: true, default: {compare: async (password, hash) => password === hash}},
    './rate-limit': {rateLimit: async () => ({allowed: true})},
    'next/headers': {cookies: async () => ({get: () => null})},
    './superadmin-business-access': {SUPERADMIN_BUSINESS_COOKIE: 'test'},
    './session-revocation': {accountSessionRevoked: async () => false},
  })
  const authorize = config.providers[0].authorize
  const request = {headers: new Headers()}
  const credentials = {email: user.email, password: 'correct', accountType: 'business'}
  assert.equal((await authorize(credentials, request)).id, 'user')
  assert.equal(await authorize({...credentials, password: 'wrong'}, request), null)
  assert.equal(await authorize({...credentials, email: 'other@example.invalid'}, request), null)
  assert.equal(await authorize({...credentials, accountType: 'customer'}, request), null)
  user = {...user, role: 'CUSTOMER'}
  assert.equal(await authorize(credentials, request), null)
  user = {...user, accountKind: 'CUSTOMER', businessId: null}
  assert.equal(await authorize(credentials, request), null)
  await assert.rejects(authorize({...credentials, accountType: 'customer'}, request), e => e.code === 'email_not_verified')
  console.log('PASS existing unconfirmed business login; wrong password and account type rejected; customer verification preserved')
  let created, existing = false
  const events = []
  const { SIGNUP_TERMS_VERSION } = load('lib/signup-agreement.ts', { './plan-pricing-display': load('lib/plan-pricing-display.ts', {}) })
  const tx = { business: { create: async input => { created = input.data; return input.data } } }
  const registration = load('app/api/auth/register/route.ts', {
    'next/server': {NextResponse: {json: (body, options) => ({body, status: options?.status ?? 200})}},
    '@/lib/prisma': {prisma: {user: {findUnique: async () => existing ? { id: 'existing' } : null}, $transaction: fn => fn(tx)}},
    '@/lib/signup-agreement': { SIGNUP_TERMS_VERSION },
    '@/lib/signup-acceptance': { signupSelection: {}, saveSignupAcceptance: async db => assert.equal(db, tx) },
    '@/lib/business-categories': load('lib/business-categories.ts', {}),
    '@/lib/romanian-cities': load('lib/romanian-cities.ts', {}),
    'bcryptjs': {__esModule: true, default: {hash: async () => 'hashed-password'}},
    '@/lib/rate-limit': {getClientIp: () => '127.0.0.1', rateLimit: async () => ({allowed: true})},
    '@/lib/launch-campaign': {LaunchSignupError: class extends Error { status = 400 }, launchSignupData: async (code, db, offerVersion, version, plan) => code ? { launchEnrollment: { create: {} } } : { planName: plan, billingAmount: 79 }},
    '@/lib/signup-funnel': {recordSignupFunnel: async (...args) => { events.push(args) }},
    '@/lib/email-verification': {sendVerificationEmail: async () => {throw Error('Email must not be sent')}},
  })
  const register = fields => registration.POST({headers: new Headers({origin: 'https://bookeasy.ro'}), nextUrl: {origin: 'https://bookeasy.ro'}, json: async () => ({email: 'new@example.invalid', password: 'password123', acceptSubscriptionTerms: true, termsVersion: SIGNUP_TERMS_VERSION, acceptSpecialClauses: true, ...fields})})
  const response = await register({})
  assert.equal(response.status, 200)
  assert.equal(response.body.requiresEmailVerification, false)
  assert.equal(created.users.create.emailVerificationRequired, false)
  assert.equal(created.users.create.password, 'hashed-password')
  assert.equal(created.name, 'Afacerea mea')
  assert.equal(created.category, 'SALON')
  assert.equal(created.city, undefined)
  console.log('PASS new business registration requires no email and creates a password-protected account')
  created = undefined
  const campaignProfile = { name: ' Studio Demo  ', city: 'Zalau', category: 'NAILS' }
  for (const invalid of [{ name: ' x ' }, { name: 'a\nb' }, { name: 'A'.repeat(121) }, { city: 'Unknown' }, { category: 'ADMIN' }, { category: 'MEDICAL' }, { publicListed: true }, { latitude: 47, longitude: 23 }]) {
    assert.equal((await register({ campaignProfile: { ...campaignProfile, ...invalid } })).status, 400)
  }
  assert.equal((await register({ campaignProfile, acceptSubscriptionTerms: false })).status, 400)
  assert.equal((await register({ campaignProfile, acceptSpecialClauses: false })).status, 400)
  assert.equal((await register({ campaignProfile, termsVersion: 'obsolete' })).status, 409)
  assert.equal((await register({ campaignProfile, promoCode: 'TEST' })).status, 400)
  existing = true
  assert.equal((await register({ campaignProfile })).status, 409)
  assert.equal(created, undefined)
  assert.equal(events.length, 1)
  existing = false
  const result = await register({ campaignProfile, utmCampaign: 'AD_TEST', plan: 'PRO', address: 'ignored', publicListed: true, role: 'SUPER_ADMIN' })
  assert.equal(result.status, 200)
  assert.equal(created.planName, 'PRO')
  assert.equal(created.users.create.role, 'OWNER')
  assert.equal(created.publicListed, false)
  assert.equal(created.onboardingStep, 1)
  assert.equal(created.onboardingDone, false)
  assert.match(created.slug, /^afacere-[a-f0-9]{12}$/)
  for (const key of ['address', 'latitude', 'longitude', 'mapLocationConfirmed', 'launchEnrollment']) assert.equal(created[key], undefined)
  assert.deepEqual(events[1], ['created', undefined, 'AD_TEST'])
  const step = load('app/onboarding/step-1/page.tsx', {
    '@/lib/auth': { auth: async () => ({ businessId: 'new-id' }) },
    '@/lib/prisma': { prisma: { business: { findUnique: async ({ where, select }) => {
      assert.equal(where.id, 'new-id')
      return Object.fromEntries(Object.keys(select).map(key => [key, created[key]]))
    } } } },
    'next/navigation': { redirect: () => assert.fail('Unexpected redirect') },
    './step1-form': () => null,
  })
  const { props } = await step.default()
  assert.equal(props.initialCity, 'Zalău')
  assert.equal(props.initialName, 'Studio Demo')
  assert.equal(props.currentCategory, 'NAILS')
  console.log('PASS campaign profile validation, terms, attribution, private registration and onboarding prefill')
  for (const file of ['lib/auth.ts', 'app/api/auth/register/route.ts', 'app/signup/signup-form.tsx', 'app/login/page.tsx', 'app/onboarding/step-1/page.tsx', 'app/onboarding/step-1/step1-form.tsx', 'components/access-request-form.tsx']) {
    const result = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {fileName: file, reportDiagnostics: true, compilerOptions: {module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.Preserve}})
    assert.equal(result.diagnostics.filter(d => d.category === ts.DiagnosticCategory.Error).length, 0, file)
  }
  console.log('PASS syntax checks for all changed files')
}
main().catch(error => {console.error(error); process.exitCode = 1})
