// node scripts/test-dpa-gate.cjs. Only in-memory PGlite; no external DB, email or HTTP.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const { PGlite } = require('@electric-sql/pglite')
const { Prisma, PrismaClient } = require('@prisma/client')
const { PrismaPg } = require('@prisma/adapter-pg')
const { Pool } = require('pg')

const db = new PGlite()
class MemoryPool extends Pool {
  async connect() { return this }
  release() {}
  async query({text, values, rowMode, types}) {
    const parsers = Object.fromEntries([1114,20,3802,114].map(n => [n,types.getTypeParser(n,'text')]))
    const result = await db.query(text, values, {rowMode,parsers})
    return {...result, rowCount:result.affectedRows}
  }
}
const read = file => fs.readFileSync(path.resolve(__dirname,'..',file),'utf8')
const prisma = new PrismaClient({adapter:new PrismaPg(new MemoryPool())})
const superAdmin = {userId:'admin',isSuperAdmin:true}
let session = superAdmin
const company = {representativeName:'Test Provider',representativeRole:'Administrator',legalName:'TEST PROVIDER SRL',legalEmail:'provider@example.invalid'}
const deps = {
  zod:require('zod'),'node:crypto':require('node:crypto'),'@prisma/client':{Prisma},
  'next/server':{NextResponse:{json:(data,opt)=>({data,status:opt?.status??200})}},
  '@/lib/prisma':{prisma},'@/lib/auth':{auth:async()=>session},
  './company':{company},'@/lib/company':{company},'@/lib/business-categories':{CATEGORY_LABEL:{NAILS:'Nails'}},
  './rate-limit':{getClientIp:()=> '192.0.2.1'},
}
function load(file) {
  const {outputText} = ts.transpileModule(read(file),{fileName:file,compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}})
  const out = {}
  new Function('require','exports','process',outputText)(name=>{
    assert.ok(Object.hasOwn(deps,name),'unexpected dependency '+name)
    return deps[name]
  },out,{env:{ENCRYPTION_KEY:'ae'.repeat(32)}})
  return out
}
for(const name of ['business-contracts','contract-signing-text','contract-signature','contract-proof','dpa-status']) {
  deps['./'+name] = deps['@/lib/'+name] = load('lib/'+name+'.ts')
}
const {getDpaStates,dpaStatus,mayTakeBooking,dpaParty} = deps['./dpa-status']
const {saveContractProof} = deps['./contract-proof']
const {buildContractDocument,documentHash} = deps['./business-contracts']
const route = load('app/api/superadmin/businesses/[id]/dpa/route.ts')

const pj = {billingClientType:'PJ',billingLegalName:'Test SRL',billingCif:'12345'}
const pf = {billingClientType:'PF',billingLegalName:'Nume Exemplu',billingCif:null}
async function business(id, party=pj) {
  await db.query('INSERT INTO "Business" VALUES ($1,$2,$3,$4)',[id,party.billingClientType,party.billingLegalName,party.billingCif])
}
const changeCif = (id,cif) => db.query('UPDATE "Business" SET "billingCif"=$2 WHERE id=$1',[id,cif])
async function sign(id, party=pj, {version, pending=false, type='DPA'}={}) {
  const document = buildContractDocument({...party,name:'TEST',slug:'test',category:'NAILS',city:'test',
    billingEmail:'test@example.invalid',billingAddress:'test',billingCity:'test',billingStatus:'GRATUIT',
    contractRepresentativeName:'Test Owner',contractRepresentativeRole:'Administrator'},type)
  if (version) document.version = version
  return prisma.contractSignature.create({data:{
    id:'sig-'+id,businessId:id,type,version:document.version,document,documentHash:documentHash(document),
    customerSignature:'customer drawing',customerSignerName:'Test Owner',customerUserId:'owner',
    customerEmail:'owner@example.invalid',customerSignedAt:new Date('2026-11-26T09:00:00Z'),
    ...(!pending && {providerSignature:'provider drawing',providerSignerName:'Test Provider',providerUserId:'admin',
      providerSignedAt:new Date('2026-11-26T10:00:00Z'),providerEmail:'provider@example.invalid'}),
  }})
}
async function internal() {
  assert.equal((await getDpaStates([])).size,0)
  assert.equal(await mayTakeBooking('missing'),false)
  assert.equal(dpaParty({...pj,billingCif:'  ro 12345 '}),'PJ:12345')
  assert.equal(dpaParty({...pj,billingCif:'RO '}),'')
  assert.equal(dpaParty({...pf,billingLegalName:' '}),'')
  for (const id of ['empty','pending','services','legacy','unknown','modern']) await business(id)
  // An accepted commercial offer by itself never authorizes client intake.
  await db.query('INSERT INTO "SignupAcceptance" ("businessId","ownerId","ownerEmail","businessName","source","ip","userAgent","termsVersion","termsText","offer","statement","checksum") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)',
    ['empty','owner','owner@example.invalid','Test SRL','DIRECT','192.0.2.1','Test','1','Test terms','{}','Test offer','a'.repeat(64)])
  await business('individual',pf)
  await sign('pending',pj,{pending:true})
  await sign('services',pj,{type:'SERVICES',version:'2026-11-25.1'})
  await sign('legacy',{...pj,billingCif:'RO 12345'},{version:'2026-10-09.1'})
  await sign('individual',{...pf,billingLegalName:'NUME EXEMPLU'},{version:'2026-11-25.1'})
  await sign('unknown',pj,{version:'2026-12-01.1'})
  const states = await getDpaStates(['empty','pending','services','legacy','individual','unknown','missing'])
  assert.equal(states.size,6)
  assert.equal(states.get('empty').hasOffer,true)
  assert.equal(states.get('pending').hasOffer,false)
  assert.equal(states.get('pending').pending,true)
  assert.equal(states.get('legacy').outdated,true)
  assert.equal(states.get('individual').outdated,false)
  assert.equal(states.get('unknown').needsReview,true)
  for(const [id,state] of states) {
    const expected = ['legacy','individual'].includes(id)
    assert.equal(state.allowed,expected,id)
    assert.equal(await mayTakeBooking(id),expected,id)
  }
  await db.query('UPDATE "Business" SET "billingLegalName"=$2 WHERE id=$1',['individual','Another Name'])
  assert.equal(await mayTakeBooking('individual'),false)
  await changeCif('legacy','RO54321')
  assert.equal(await mayTakeBooking('legacy'),false)
  await changeCif('legacy','12345')
  await prisma.contractSignature.update({where:{id:'sig-legacy'},data:{documentHash:'0'.repeat(64)}})
  assert.equal(await mayTakeBooking('legacy'),false)

  const row = await sign('modern')
  assert.equal(await mayTakeBooking('modern'),false)
  await saveContractProof(prisma,row,'CUSTOMER','a'.repeat(32),'Administrator',null,null)
  assert.equal(await mayTakeBooking('modern'),false)
  const {rows:[{seal}]} = await db.query('SELECT seal FROM "ContractSignatureProof" WHERE "contractId"=$1',[row.id])
  await saveContractProof(prisma,row,'PROVIDER','b'.repeat(32),'Administrator',seal,'Test registry')
  assert.equal(await mayTakeBooking('modern'),true)
  await changeCif('modern','RO12345')
  assert.equal(await mayTakeBooking('modern'),true)
  await changeCif('modern','12346')
  assert.equal(await mayTakeBooking('modern'),false)
  await changeCif('modern','12345')
  const amend = data => prisma.contractSignature.update({where:{id:row.id},data})
  await amend({document:{...row.document,title:'Changed'}})
  assert.equal((await dpaStatus('modern')).needsReview,true)
  assert.equal((await dpaStatus('modern')).allowed,false)
  assert.equal(await mayTakeBooking('modern'),false)
  await amend({document:row.document,providerSignature:'changed'})
  assert.equal(await mayTakeBooking('modern'),false)
  await amend({providerSignature:row.providerSignature})
  assert.equal(await mayTakeBooking('modern'),true)
  await db.query('UPDATE "ContractSignatureProof" SET seal=$2 WHERE "contractId"=$1 AND party=$3',[row.id,'0'.repeat(64),'CUSTOMER'])
  assert.equal(await mayTakeBooking('modern'),false)
}

const origin = 'https://test.example.invalid'
const today = new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const post = (changes={}, from=origin, id='external') => route.POST({
  headers:new Headers(from ? {origin:from}:{}),nextUrl:{origin},
  json:async()=>({action:'APPROVED',reference:'Registry 2027/01',signedOn:today,expectedParty:'PJ:12345',confirmed:true,...changes}),
},{params:Promise.resolve({id})})
async function external() {
  await business('external')
  for (session of [null,{isSuperAdmin:true},{userId:'owner',role:'OWNER'},{...superAdmin,isImpersonatingBusiness:true}]) {
    assert.equal((await post()).status,403)
  }
  session = superAdmin
  assert.equal((await post({},null)).status,403)
  assert.equal((await post({},'https://other.invalid')).status,403)
  for(const bad of [{confirmed:false},{extra:'test'},{action:'INVALID'},{reference:'abc'},{reference:'x'.repeat(151)},
    {reference:'a\nbcd'},{reference:'1234567890123'},{reference:'123 456 789-0123'},{expectedParty:''},{signedOn:undefined},{signedOn:'1999-12-31'},
    {signedOn:'9999-12-31'},{signedOn:'2025-02-29'},{signedOn:'2024-01-01T10:20:30Z'}]) {
    assert.equal((await post(bad)).status,400,JSON.stringify(bad))
  }
  const revoke = {action:'REVOKED',reference:'Revoked 01',signedOn:undefined}
  assert.equal((await post(revoke)).status,409)
  assert.equal((await post({expectedParty:'PJ:54321'})).status,409)
  assert.equal((await post({},origin,'missing')).status,409)
  assert.equal((await dpaStatus('external')).review,null)
  assert.equal((await post()).status,200)
  assert.equal((await post()).status,409)
  const approved = await dpaStatus('external')
  assert.equal(approved.review.signedOn,today)
  assert.equal(approved.external,true)
  assert.equal(await mayTakeBooking('external'),true)
  await changeCif('external','12346')
  assert.equal(await mayTakeBooking('external'),false)
  assert.equal((await post(revoke)).status,409)
  await changeCif('external','12345')
  assert.equal((await post(revoke)).status,200)
  assert.equal((await post(revoke)).status,409)
  assert.equal((await dpaStatus('external')).review.signedOn,null)
  assert.equal(await mayTakeBooking('external'),false)
  const {rows} = await db.query('SELECT decision, "actorId" FROM "DpaReview" ORDER BY "recordedAt"')
  assert.deepEqual(rows,[{decision:'APPROVED',actorId:'admin'},{decision:'REVOKED',actorId:'admin'}])
  assert.equal((await post({signedOn:'2024-02-29'})).status,200)
  assert.equal(await mayTakeBooking('external'),true)
}
async function main() {
  await db.exec('CREATE TABLE "Business" (id TEXT PRIMARY KEY, "billingClientType" TEXT NOT NULL, "billingLegalName" TEXT, "billingCif" TEXT)')
  for(const name of ['20261009100000_business_contract_signatures','20270102134500_signature_proofs',
    '20270102134600_signup_proof','20270102134700_external_dpa']) {
    await db.exec(read('prisma/migrations/'+name+'/migration.sql'))
  }
  await internal()
  await external()
  console.log('DPA gate OK: legal identity, pending and legacy contracts, both proofs, integrity, authorization, review dates and revocation.')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await prisma.$disconnect();await db.close()})
