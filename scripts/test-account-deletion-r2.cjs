const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

function load(file, mocks) {
  const source = fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
  }).outputText
  const module = { exports: {} }
  new Function('require', 'module', 'exports', code)(
    name => name in mocks ? mocks[name] : require(name), module, module.exports,
  )
  return module.exports
}

async function main() {
  const storage = load('lib/r2-storage.ts', {
    '@opennextjs/cloudflare': { getCloudflareContext: () => ({ env: {} }) },
  })
  const businessId = 'business-1'
  const queued = []
  const archives = []
  let contractRows = [], reviewRows = [], paymentPending = false, paymentHistory = []
  const locks = []
  let businessDeleted = false
  const noOpModel = new Proxy({}, { get: () => async () => ({ count: 0 }) })
  const models = {
    business: {
      findUnique: async () => ({ id: businessId, name: 'Salon',
        heroImageUrl: '/api/storage/public/public/business-1/hero.jpg' }),
      delete: async () => { businessDeleted = true },
    },
    user: {
      findUnique: async () => ({ id: 'owner-1', role: 'OWNER', businessId }),
      findMany: async () => [],
      updateMany: async () => ({ count: 0 }),
      deleteMany: async () => ({ count: 0 }),
    },
    contractSignature: { findMany: async () => contractRows, deleteMany: async () => ({ count: 0 }) },
    launchEnrollment: { findUnique: async () => null },
    subscription: { findUnique: async () => null, deleteMany: async () => ({ count: 0 }) },
    businessPhoto: {
      findMany: async () => [
        { url: '/api/storage/public/public/businesses/business-1/gallery.jpg' },
        { url: '/api/storage/public/public/business-10/unrelated.jpg' },
        { url: 'https://legacy.public.blob.vercel-storage.com/business-1/old.jpg' },
      ],
      deleteMany: async () => ({ count: 0 }),
    },
    patientDocument: {
      findMany: async () => [
        { url: 'r2://patients/business-1/patient/document.pdf' },
        { url: 'r2://patients/business-10/other/document.pdf' },
      ],
      deleteMany: async () => ({ count: 0 }),
    },
    practitioner: {
      findMany: async () => [{ photoUrl: 'r2://public/business-1/staff.jpg' }],
      deleteMany: async () => ({ count: 0 }),
    },
  }
  const tx = new Proxy({
    $queryRaw: async (strings,...values) => {
      const sql = strings.join('?')
      if(sql.includes('AccountDeletionChallenge')) return [{tokenHash:'valid'}]
      assert.deepEqual(values,[businessId])
      assert.ok(!sql.includes('ContractSigningChallenge'))
      if(sql.includes('FOR UPDATE')) {locks.push(businessId); return [{id:businessId}]}
      if(sql.includes('DpaReview')) return reviewRows
      if(sql.includes('BillingModeChange')) return paymentHistory
      if(sql.includes('SignupAcceptance')) return [{ownerEmail:'example@example.invalid',checksum:'accepted'}]
      if(sql.includes('ContractSignatureProof')) return [{seal:'seal-one'}]
      if(sql.includes('ContractSignatureDelivery')) return [{state:'ACCEPTED'}]
      throw Error('Unexpected raw SQL')
    },
    $executeRaw: async (strings, ...values) => {
      if (strings[0].includes('ClosedBusinessRecord')) {
        assert.equal(values[0],'business:business-1')
        const row = JSON.parse(values[1])
        assert.ok(row.encrypted.startsWith('encrypted:'))
        archives.push(JSON.parse(row.encrypted.slice('encrypted:'.length)))
      }
      if (strings[0].includes('AccountFileDeletion')) queued.push(values.at(-1))
      return 1
    },
  }, { get: (target, name) => target[name] ?? models[name] ?? noOpModel })
  const prisma = { $transaction: async callback => callback(tx) }
  const { deleteAccount } = load('lib/account-deletion.ts', {
    stripe: class Stripe {},
    './prisma': { prisma },
    './client-profile': { clientIdentity: () => null },
    './session-revocation': { accountHash: value => value },
    './crypto': { encrypt: value => 'encrypted:' + value },
    './billing-ipay': {hasUnresolvedIpayPayment:()=>paymentPending},
    './r2-storage': storage,
  })

  await deleteAccount({ kind: 'BUSINESS', actorKey: 'user:owner-1', targetKey: 'business:business-1',
    confirmation: 'Salon', businessId, userId: 'owner-1' }, 'a'.repeat(64), 'Salon')

  assert.equal(businessDeleted, true)
  assert.deepEqual(queued.sort(), [
    '/api/storage/public/public/business-1/hero.jpg',
    '/api/storage/public/public/businesses/business-1/gallery.jpg',
    'r2://patients/business-1/patient/document.pdf',
    'r2://public/business-1/staff.jpg',
  ].sort())
  console.log('PASS account deletion queues current and historical business R2 objects only')
  const remove = ()=>deleteAccount({kind:'BUSINESS',actorKey:'user:owner-1',targetKey:'business:business-1',
    confirmation:'Salon',businessId,userId:'owner-1'},'a'.repeat(64),'Salon')
  assert.equal(archives.length,0,'A normal trial must not leave a signup archive')
  businessDeleted=false
  paymentPending=true
  await assert.rejects(remove,/BT iPay/)
  assert.equal(businessDeleted,false)
  paymentPending=false
  contractRows=[{id:'doc-1'}]
  await remove()
  assert.deepEqual(archives[0].contracts,contractRows)
  assert.deepEqual(archives[0].proofs,[{seal:'seal-one'}])
  assert.deepEqual(archives[0].deliveries,[{state:'ACCEPTED'}])
  assert.equal(archives[0].signupAcceptance.checksum,'accepted')
  contractRows=[]
  reviewRows=[{decision:'APPROVED'},{decision:'REVOKED'}]
  await remove()
  assert.deepEqual(archives[1].dpaReviews,reviewRows)
  assert.deepEqual(archives[1].proofs,[])
  reviewRows=[]
  paymentHistory=[{previousBillingStatus:'PLATIT'}]
  await remove()
  assert.deepEqual(archives[2].billingHistory,paymentHistory)
  assert.equal(locks.length,5)
  console.log('PASS closure archives only justified evidence and preserves signed history, without OTP or trial records')
}

main().catch(error => { console.error(error); process.exitCode = 1 })
