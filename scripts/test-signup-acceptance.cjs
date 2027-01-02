// Isolate all services. Use real offer resolution, legal copy, approval checks and inserts.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
function load(file, mocks = {}) {
  const m = { exports: {} }
  const { outputText } = ts.transpileModule(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), {
    fileName: file, compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  })
  new Function('require', 'module', 'exports', outputText)(name => {
    if (Object.hasOwn(mocks, name)) return mocks[name]
    if (!['node:crypto', 'zod', 'react', 'react/jsx-runtime', 'next/link'].includes(name)) throw Error('Unmocked import ' + name)
    return require(name)
  }, m, m.exports)
  return m.exports
}

async function main() {
  const display = load('lib/plan-pricing-display.ts')
  const free = load('lib/free-campaign-terms.ts')
  const agreement = load('lib/signup-agreement.ts', { './plan-pricing-display': display })
  const legal = load('lib/signup-terms.tsx', { './company': load('lib/company.ts'), './free-campaign-terms': free, './signup-agreement': agreement })
  const proof = load('lib/signup-acceptance.ts', { './signup-terms': legal, './signup-agreement': agreement })
  assert.ok(legal.signupTermsText.includes(free.FREE_CAMPAIGN_TERMS))
  assert.match(legal.signupTermsText, /NEXTLEVEL AUTOMATION/)
  assert.match(legal.signupTermsText, /12\. Rezervările clienților/)
  assert.match(legal.signupTermsText, /Răspunderea totală/)
  const info = { id: 'a', pending: true, email: 'owner@example.invalid', expiresAt: new Date(Date.now() + 3600000), offeredPlan: 'CAMPAIGN', promoCode: 'PROMO' }
  const promo = { id: 'x', code: 'PROMO', freeMonths: 1, regularMinor: 5800, enrollmentOpen: true, freeUntilNotice: false }
  const prices = { standardMinor: 7900, proMinor: 14900, version: 'v1' }
  const pricing = { getPlanPrices: async () => prices }
  const trace = { ip: '192.0.2.1', userAgent: 'UA' }
  let inserted, failWrite = false, existing = false
  let commits = 0
  const tx = {
    user: { findUnique: async () => existing ? { id: 'o', role: 'OWNER', businessId: 'b' } : null, update: async () => {} },
    business: { create: async ({ data }) => ({ id: 'b', name: data.name, users: [{ id: 'o', email: data.users.create.email }] }) },
    $queryRaw: async strings => strings.join('').includes('LaunchCampaign') ? [promo] : [info],
    $executeRaw: async (strings, ...values) => {
      if (!strings.join('').includes('INSERT INTO "SignupAcceptance"')) return 1
      if (failWrite) return 0
      const [businessId,ownerId,ownerEmail,businessName,source,acceptedAt,ip,userAgent,termsVersion,termsText,offer,statement,checksum] = values
      inserted = { businessId, ownerId, ownerEmail, businessName, source, acceptedAt, ip, userAgent, termsVersion, termsText, offer: JSON.parse(offer), statement, checksum }
      return 1
    },
  }
  const db = { prisma: { user: tx.user, $transaction: async cb => { const result = await cb(tx); commits++; return result } } }
  const promotions = load('lib/promotion-campaigns.ts', { './prisma': db, './free-campaign-terms': free })
  const launch = load('lib/launch-campaign.ts', {
    './prisma': db, './plan-pricing': pricing, './promotion-campaigns': promotions, './launch-policy': load('lib/launch-policy.ts'),
    './free-campaign-terms': free, './billing-ipay': {},
  })
  const bcrypt = { __esModule: true, default: { hash: async () => 'stub-password-hash' } }
  const route = load('app/api/auth/register/route.ts', {
    'next/server': { NextResponse: { json: (body, options) => ({ body, status: options?.status ?? 200 }) } },
    'bcryptjs': bcrypt, '@/lib/prisma': db, '@/lib/signup-agreement': agreement, '@/lib/signup-acceptance': proof,
    '@/lib/business-categories': load('lib/business-categories.ts'), '@/lib/romanian-cities': load('lib/romanian-cities.ts'),
    '@/lib/launch-campaign': launch, '@/lib/rate-limit': { getClientIp: () => trace.ip, rateLimit: async () => ({ allowed: true }) },
    '@/lib/signup-funnel': { recordSignupFunnel: async () => {} },
  })
  const common = { termsVersion: agreement.SIGNUP_TERMS_VERSION, acceptSpecialClauses: true, password: 'test-password', planPriceVersion: prices.version }
  const signup = async fields => (await route.POST({
    nextUrl: { origin: 'https://example.invalid' }, headers: new Headers({ origin: 'https://example.invalid', 'user-agent': trace.userAgent }),
    json: async () => ({ ...common, email: info.email, acceptSubscriptionTerms: true, ...fields }),
  })).status
  assert.equal(await signup({ planPriceVersion: 'old' }), 409)
  assert.equal(await signup({ plan: 'PRO', locale: 'en', monthlyMinor: 0 }), 200)
  assert.equal(inserted.offer.regularMinor, 14900)
  assert.equal(inserted.offer.trialDays, 30)
  assert.match(inserted.statement, /expressly accept/)
  assert.equal(inserted.ownerEmail, info.email)
  assert.equal(inserted.ip, trace.ip)
  assert.equal(inserted.userAgent, trace.userAgent)
  assert.equal(inserted.termsText, legal.signupTermsText)
  assert.equal(proof.signupChecksum({ ...inserted, offer: Object.fromEntries(Object.entries(inserted.offer).reverse()) }), inserted.checksum)
  assert.notEqual(proof.signupChecksum({ ...inserted, businessId: 'other' }), inserted.checksum)
  assert.doesNotMatch(JSON.stringify(inserted), /test-password|stub-password-hash/)
  let session = null
  const receiptPage = load('app/cont/oferta-acceptata/page.tsx', {
    '@/lib/auth': { auth: async () => session },
    '@/lib/prisma': { prisma: { $queryRaw: async (sql, businessId, ownerId) => {
      assert.match(sql.join(''), /owner\."role" = 'OWNER'/)
      return businessId === inserted.businessId && ownerId === inserted.ownerId ? [inserted] : []
    } } },
    '@/lib/signup-acceptance': proof,
    './receipt': () => null,
    'next/navigation': { redirect: () => { throw Error('login') }, notFound: () => { throw Error('denied') } },
  }).default
  await assert.rejects(receiptPage(), /login/)
  for (const role of ['STAFF', 'CUSTOMER', 'SUPER_ADMIN']) {
    session = { role, userId: 'o', businessId: 'b' }
    await assert.rejects(receiptPage(), /denied/)
  }
  session = { role: 'OWNER', userId: 'o', businessId: 'other' }
  assert.equal((await receiptPage()).props.data, null)
  session.businessId = 'b'
  const receipt = (await receiptPage()).props.data
  assert.equal(receipt.termsText, legal.signupTermsText)
  assert.equal(receipt.ip, undefined)
  assert.equal(receipt.userAgent, undefined)
  inserted.statement = 'tampered'
  assert.equal((await receiptPage()).props.invalid, true)
  assert.equal(await signup({ promoCode: 'promo', acceptLaunchTerms: true, launchOfferVersion: promotions.promotionVersion(promo) }), 200)
  assert.equal(inserted.offer.regularMinor, 5800)
  assert.equal(inserted.offer.freeMonths, 1)
  assert.equal(inserted.offer.promoCode, 'PROMO')
  assert.equal(inserted.source, 'DIRECT')
  assert.equal(inserted.offer.trialDays, 0)
  const invites = load('lib/business-invitations.ts', {
    'bcryptjs': bcrypt, './prisma': db, './signup-agreement': agreement, './signup-acceptance': proof,
    './launch-campaign': launch, './promotion-campaigns': promotions, './free-campaign-terms': free, './plan-pricing': pricing,
    './invitation-mail': {}, './business-invitation-email': {}, './business-invitation-history': {},
  })
  const accept = overrides => invites.acceptBusinessInvitation('a'.repeat(64), {
    ...common, acceptTerms: true, promoCode: info.promoCode, acceptPromo: true, offerVersion: promotions.promotionVersion(promo), ...overrides,
  }, trace)
  await assert.rejects(accept({ termsVersion: 'old' }), /Termenii/)
  await assert.rejects(accept({ acceptSpecialClauses: false }), /separat/)
  await assert.rejects(accept({ offerVersion: 'old' }), /din nou codul/)
  await assert.rejects(accept({ acceptPromo: false }), /condițiile codului/)
  await assert.rejects(accept({ promoCode: 'DIFFERENT' }), /modificat/)
  promo.freeUntilNotice = true
  await accept()
  assert.equal(inserted.offer.freeUntilNotice, true)
  assert.equal(inserted.offer.regularMinor, 0)
  assert.equal(inserted.source, 'INVITATION')
  assert.equal(commits, 3)
  info.offeredPlan = 'FREE'
  info.promoCode = null
  await accept()
  assert.equal(inserted.offer.regularMinor, 0)
  assert.equal(inserted.offer.trialDays, 0)
  info.offeredPlan = 'PRO'
  prices.proMinor = null
  await accept()
  assert.equal(inserted.offer.regularMinor, null)
  assert.equal(inserted.offer.trialDays, 0)
  info.offeredPlan = 'STANDARD'
  await accept()
  assert.equal(inserted.offer.regularMinor, 7900)
  assert.equal(inserted.offer.trialDays, 30)
  assert.equal(commits, 6)
  failWrite = true
  await assert.rejects(accept(), /acceptance not persisted/)
  assert.equal(commits, 6)
  existing = true
  inserted = null
  assert.deepEqual(await accept(), { existing: true })
  assert.equal(inserted, null)
  console.log('PASS direct and invitation receipts, owner-only access, stale terms, snapshots, validated prices, promotions, rollback and existing-account protection')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
