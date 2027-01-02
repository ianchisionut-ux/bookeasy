// Run node scripts/test-contract-proofs.cjs. All operations stay in memory.
// The imports are allowlisted. No mail client, production credentials or network.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const { PGlite } = require('@electric-sql/pglite')
const { PrismaClient } = require('@prisma/client')
const { PrismaPg } = require('@prisma/adapter-pg')
const { Pool } = require('pg')
const db = new PGlite()
class MemoryPool extends Pool {
  async connect() { return this }
  release() {}
  async query({text, values, rowMode, types}) {
    const parsers = Object.fromEntries([1114,20,3802,114].map(n=>[n,types.getTypeParser(n,'text')]))
    const result = await db.query(text, values, {rowMode,parsers})
    return {...result, rowCount:result.affectedRows}
  }
}
const read = file => fs.readFileSync(path.resolve(__dirname,'..',file),'utf8')
const sql = new PrismaClient({adapter:new PrismaPg(new MemoryPool())})
const owner = {id:'owner',email:'owner@example.invalid',businessId:'test',role:'OWNER'}
const provider = {id:'provider',email:'provider@example.invalid',role:'SUPER_ADMIN'}
const business = {id:'test', name:'TEST', slug:'test', accountActive:true, category:'NAILS',city:'Test',billingClientType:'PJ',
  billingLegalName:'Test Business SRL',billingCif:'TEST',billingAddress:'Test',billingEmail:'billing@example.invalid',
  billingCity:'Test',contractRepresentativeName:'Test Owner',contractRepresentativeRole:'Administrator',planName:'Standard',
  billingStatus:'NEPLATIT',billingCurrency:'RON',billingAmount:79,billingSubtotal:Number((79/1.21).toFixed(6)),billingVatRate:21}
const wrap = client => ({
  business:{findUnique:async({where})=>where.id===business.id?business:null},
  user:{findUnique:async({where})=>[owner,provider].find(o=>o.id===where.id)},
  contractSignature:client.contractSignature,
  $executeRaw:client.$executeRaw.bind(client),$queryRaw:client.$queryRaw.bind(client),
  $transaction:cb=>sql.$transaction(tx=>cb(wrap(tx))),
})
const prisma=wrap(sql)
let actor = owner
const auth = async()=>({userId:actor.id,user:actor,role:actor.role,businessId:actor.businessId,isSuperAdmin:actor===provider})
const company = {representativeName:'Test Provider',representativeRole:'Administrator',legalName:'TEST PROVIDER SRL',legalEmail:'provider@example.invalid'}
const messages=[]
let rejectMail=false
const deps={
  zod:require('zod'),'node:crypto':require('node:crypto'),
  'next/server':{NextResponse:{json:(data,opt)=>({data,status:opt?.status??200})}},
  './invitation-mail':{sendInvitationMail:async m=>{if(rejectMail) throw Error('rejected');messages.push(m);return 'msg-'+messages.length}},
  '@/lib/billing-ipay':{hasUnresolvedIpayPayment:()=>false},
  './company':{company},'@/lib/company':{company},'@/lib/business-categories':{CATEGORY_LABEL:{NAILS:'Nails'}},
  './prisma':{prisma},'@/lib/prisma':{prisma},'./auth':{auth},'@/lib/auth':{auth},'./business-auth':{auth},
  './rate-limit':{rateLimit:async()=>({allowed:true}),getClientIp:()=> '192.0.2.1'},
}
deps['@/lib/rate-limit']=deps['./rate-limit']
function load(file) {
  const {outputText}=ts.transpileModule(read(file),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  const out={}
  new Function('require','exports','process',outputText)(name=>{
    assert.ok(Object.hasOwn(deps,name),'unexpected dependency '+name)
    return deps[name]
  },out,{env:{ENCRYPTION_KEY:'ae'.repeat(32)}})
  return out
}
for(const name of ['business-contracts','contract-signing-text','contract-signature','contract-proof','contract-mail','contract-access','contract-signing']) {
  deps['./'+name]=deps['@/lib/'+name]=load('lib/'+name+'.ts')
}
const client=load('app/api/business/contracts/route.ts')
const seller=load('app/api/superadmin/businesses/[id]/contracts/[contractId]/sign/route.ts')
const resend=load('app/api/business/contracts/[contractId]/resend/route.ts')
const docs=deps['./business-contracts']
const verify=s=>deps['./contract-proof'].verifyContractProofs(prisma,s)
const origin='https://test.example.invalid'
const req = body=>({headers:new Headers({origin}),nextUrl:{origin},text:async()=>JSON.stringify(body)})
const strokes=[[[10,18],[70,32],[130,18],[193,48]]]
const otp = r => {
  assert.equal(r.status,200,JSON.stringify(r.data))
  assert.equal(messages.at(-1).to,actor.email)
  return {action:'sign',challengeId:r.data.challengeId,code:messages.at(-1).message.match(/\d{6}/)[0]}
}
async function test(type) {
  actor=owner
  const doc=docs.buildContractDocument(business,type)
  const base={action:'request-code',signerName:'Test Owner',signerRole:'Administrator',confirmed:true,strokes,type,documentHash:docs.documentHash(doc)}
  const send = overrides=>client.POST(req({...base,...overrides}))
  actor={...owner,role:'STAFF'}
  assert.equal((await send()).status,403)
  actor=owner
  assert.equal((await send({confirmed:false})).status,400)
  assert.equal((await send({strokes:[[[0,0],[0,0],[0,0],[0,0]]]})).status,400)
  assert.equal((await send({signerRole:'Other'})).status,409)
  assert.equal((await send({signerName:'Not Owner'})).status,409)
  rejectMail=true
  assert.equal((await send()).status,503)
  rejectMail=false
  const used=otp(await send())
  for(let i=0;i<5;i++) assert.equal((await send({...used,code:used.code==='000000'?'111111':'000000'})).status,400)
  assert.equal((await send(used)).status,400)
  const expired=otp(await send())
  await db.exec('UPDATE "ContractSigningChallenge" SET "expiresAt"=CURRENT_TIMESTAMP')
  assert.equal((await send(expired)).status,400)
  const replaced=otp(await send())
  const actual=otp(await send())
  assert.equal((await send(replaced)).status,400)
  assert.equal((await send({...actual,strokes:[[[4,12],[75,30],[140,28],[180,20]]]})).status,400)
  const signed=await send(actual)
  assert.equal(signed.status,200,JSON.stringify(signed.data))
  assert.equal((await send(actual)).status,400)
  const contractId=signed.data.id
  const params=Promise.resolve({id:business.id,contractId})
  const get=()=>sql.contractSignature.findUnique({where:{id:contractId}})
  const row=await get()
  assert.equal((await verify(row)).sealed,true)
  assert.equal((await verify({...row,customerEmail:'another@example.invalid'})).valid,false)
  assert.equal((await verify({...row,customerSignature:'bad'})).valid,false)
  assert.equal((await resend.POST(req({}),{params})).status,409)
  const countersign=overrides=>seller.POST(req({...base,signerName:company.representativeName,mandateVerified:true,mandateReference:'Registry example',...overrides}),{params})
  assert.equal((await countersign()).status,403)
  actor=provider
  assert.equal((await countersign({mandateReference:undefined})).status,400)
  assert.equal((await countersign({mandateVerified:false})).status,400)
  const approved=otp(await countersign())
  assert.equal((await countersign({...approved,mandateReference:'Other reference'})).status,400)
  business.billingCity='Changed'
  assert.equal((await countersign(approved)).status,409)
  business.billingCity='Test'
  rejectMail=type==='DPA'
  const result=await countersign(approved)
  assert.equal(result.status,200,JSON.stringify(result.data))
  assert.equal(result.data.sent,!rejectMail)
  assert.equal((await countersign(approved)).status,400)
  rejectMail=false
  const final=await get()
  assert.ok((await verify(final)).providerSeal)
  assert.equal((await verify({...final,providerSignedAt:new Date(0)})).valid,false)
  assert.equal((await resend.POST(req({}),{params})).status,200)
  assert.deepEqual(messages.slice(-2).map(m=>m.to).sort(),[owner.email,provider.email])
  assert.ok(messages.slice(-2).every(m=>m.ctaUrl==='https://bookeasy.ro/contracte/'+contractId))
  actor={...owner,role:'STAFF'}
  assert.equal((await resend.POST(req({}),{params})).status,404)
  actor=owner
  assert.equal((await resend.POST(req({}),{params})).status,200)
  assert.equal(messages.at(-1).to,owner.email)
  const oldDoc={...doc,version:'2026-11-25.1'}
  const legacy=await verify({...row,version:oldDoc.version,document:oldDoc,documentHash:docs.documentHash(oldDoc)})
  assert.ok(legacy.valid && !legacy.sealed)
  await db.query('DELETE FROM "ContractSignatureProof" WHERE "contractId"=$1 AND party=$2',[contractId,'PROVIDER'])
  assert.equal((await verify(final)).valid,false)
  console.log('PASS',type,'OTP, authority, version, tamper detection, protected delivery and retry')
}
async function main(){
  await db.exec('CREATE TABLE "Business" (id TEXT PRIMARY KEY); INSERT INTO "Business" VALUES (\'test\');')
  await db.exec(read('prisma/migrations/20261009100000_business_contract_signatures/migration.sql'))
  for(let i=0;i<2;i++) await db.exec(read('prisma/migrations/20270102134500_signature_proofs/migration.sql'))
  await test('SERVICES')
  await test('DPA')
  // The Superadmin deletion shortcut cannot bypass an encrypted owner closure.
  await db.exec(`CREATE TABLE "Subscription" ("businessId" TEXT);
    CREATE TABLE "LaunchEnrollment" (id TEXT, "businessId" TEXT);
    CREATE TABLE "LaunchBillingPeriod" ("enrollmentId" TEXT,"paidAt" TIMESTAMP,"invoiceUrl" TEXT,"invoiceExternalId" TEXT);
    CREATE TABLE "BillingModeChange" ("businessId" TEXT,"previousBillingStatus" TEXT,"previousInvoiceUrl" TEXT,"previousInvoiceExternalId" TEXT);`)
  await db.exec(read('prisma/migrations/20270102134700_external_dpa/migration.sql'))
  actor=provider
  const admin=load('app/api/superadmin/businesses/[id]/route.ts')
  const remove=()=>admin.DELETE(req({}),{params:Promise.resolve({id:business.id})})
  assert.equal((await remove()).status,409)
  await db.exec(`DELETE FROM "ContractSignature";
    INSERT INTO "DpaReview" (id,"businessId","actorId",decision,party,reference,"signedOn") VALUES ('review','test','provider','APPROVED','test','external',CURRENT_DATE)`)
  assert.equal((await remove()).status,409)
  await db.exec(`DELETE FROM "DpaReview"; INSERT INTO "BillingModeChange" ("businessId","previousBillingStatus") VALUES ('test','PLATIT')`)
  assert.equal((await remove()).status,409)
  console.log('PASS Superadmin preserves contractual, external DPA and billing history')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await sql.$disconnect();await db.close()})
