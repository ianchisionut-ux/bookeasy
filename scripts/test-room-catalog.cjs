// node scripts/test-room-catalog.cjs — isolated Prisma + PGlite, no remote connections.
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
    const parsers = Object.fromEntries([1114,20,3802,114,1700].map(n => [n,types.getTypeParser(n,'text')]))
    const result = await db.query(text, values, {rowMode,parsers})
    return {...result, rowCount:result.affectedRows}
  }
}
const prisma = new PrismaClient({adapter:new PrismaPg(new MemoryPool())})
const owner = {userId:'owner',businessId:'ours',role:'OWNER'}
let session = owner
let venues = 0
const venue = {venueServiceId:id=>'venue-service-'+id,ensureVenueService:async()=>{ venues++ }}
const deps = {
  zod: require('zod'), 'next/server': { NextResponse: { json:(data,options)=>({data,status:options?.status??200}) } },
  '@/lib/prisma': { prisma }, '@/lib/business-auth': { auth: async()=>session }, '@/lib/venue-services': venue,
}
function load(file) {
  const code = fs.readFileSync(path.resolve(__dirname,'..',file),'utf8')
  const out = {}
  new Function('require','exports','process',ts.transpileModule(code,{compilerOptions:{
    module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,
  }}).outputText)(name=>{
    assert.ok(Object.hasOwn(deps,name),'unexpected dependency '+name)
    return deps[name]
  },out,{env:{APP_URL:'https://test.invalid'}})
  return out
}
const categories = deps['@/lib/business-categories'] = load('lib/business-categories.ts')
const rooms = deps['@/lib/room-catalog'] = load('lib/room-catalog.ts')
deps['./rooms'] = deps['../rooms'] = deps['../resources/rooms'] = load('app/api/business/resources/rooms.ts')
const {POST} = load('app/api/business/resources/route.ts')
const {PATCH,DELETE} = load('app/api/business/resources/[id]/route.ts')
const price = load('app/api/business/service-prices/route.ts').PATCH
const service = load('app/api/business/services/route.ts').POST
const origin = 'https://test.invalid'
const request = (data, from=origin, tenant) => ({
  json:async()=>data,nextUrl:{origin},headers:new Headers({ origin:from,...(tenant?{'x-bookeasy-rooms':tenant}:{}) }),
})
const room = {name:'  Camera   101  ',capacity:2,basePrice:260.75}
const params = id=>({params:Promise.resolve({id})})
const post = (item=room)=>POST(request(item))
const edit = (id,item)=>PATCH(request(item),params(id))
const remove = id=>DELETE(request(null),params(id))
const status = (r,n)=>assert.equal(r.status,n,JSON.stringify(r.data))
async function main() {
  await db.exec(`
    CREATE TABLE "Business" (id TEXT PRIMARY KEY, category TEXT NOT NULL, "showServicePrices" BOOLEAN DEFAULT FALSE, "accountActive" BOOLEAN DEFAULT TRUE);
    CREATE TABLE "User" (id TEXT PRIMARY KEY, role TEXT, "businessId" TEXT);
    CREATE TABLE "Resource" (id TEXT PRIMARY KEY, "businessId" TEXT REFERENCES "Business"(id), name TEXT NOT NULL, capacity INT, "basePrice" NUMERIC);
    CREATE TABLE "Booking" (id TEXT PRIMARY KEY, "resourceId" TEXT REFERENCES "Resource"(id));
    INSERT INTO "Business" (id,category) VALUES ('ours','HOTEL'),('other','PENSIUNE');
    INSERT INTO "User" VALUES ('owner','OWNER','ours'),('other','OWNER','other'),('admin','SUPER_ADMIN',null),('staff','STAFF','ours');
    INSERT INTO "Resource" VALUES ('theirs','other','Camera 101',2,350);
  `)
  await db.exec(fs.readFileSync(path.resolve(__dirname,'../prisma/migrations/20270102140500_hotel_stays/migration.sql'),'utf8'))
  for (const actor of [null,{...owner,userId:'other'},{...owner,userId:'staff'},{...owner,role:'STAFF'}, {...owner,userId:'admin',role:'SUPER_ADMIN',isSuperAdmin:true}]) {
    session = actor
    status(await post(),actor?403:401)
    status(await price(request({showServicePrices:true})),actor?403:401)
  }
  session = owner
  status(await POST(request(room,'https://other.invalid')),403)
  await db.exec('UPDATE "Business" SET "accountActive" = false')
  status(await post(),403)
  status(await price(request({showServicePrices:true})),403)
  await db.exec('UPDATE "Business" SET "accountActive" = true')
  status(await POST(request(room,origin,'other')),409)
  status(await service(request({name:'Hidden service',price:1,durationMin:60})),409)
  for (const invalid of [{name:''},{name:'  '},{name:'---'},{name:'a\nb'},{name:'a'.repeat(101)},
    {businessId:'other'},{capacity:null},{capacity:0},{capacity:1.5},{capacity:1001},
    {basePrice:null},{basePrice:0},{basePrice:-1},{basePrice:1.234},{basePrice:1000000}]) {
    status(await post({...room,...invalid}),400)
  }
  status(await edit('theirs',room),404)
  status(await remove('theirs'),404)
  const created = await post()
  status(created,200)
  const {id} = created.data.resource
  assert.deepEqual(created.data.resource,{...room,id,businessId:'ours',name:'Camera 101'})
  status(await post({...room,name:'camera 101'}),409)
  status(await edit(id,{...room,capacity:0}),400)
  status(await edit(id,{...room,name:'Cameră dublă',basePrice:299.99}),200)
  status(await post({...room,name:'CAMERĂ DUBLĂ'.normalize('NFD')}),409)
  const next = await post()
  status(next,200)
  status(await edit(id,room),409)
  status(await remove(next.data.resource.id),200)
  status(await price(request({showServicePrices:true})),200)
  assert.equal((await db.query('SELECT "showServicePrices" FROM "Business" WHERE id=$1',['ours'])).rows[0].showServicePrices,true)
  session = {...owner,userId:'admin',role:'SUPER_ADMIN',isSuperAdmin:true,isImpersonatingBusiness:true}
  status(await price(request({showServicePrices:false})),200)
  status(await edit('theirs',room),404)
  session = owner
  await db.query('INSERT INTO "Booking" VALUES ($1,$2)',['old',id])
  status(await remove(id),409)
  await db.exec('DELETE FROM "Booking"')
  await db.query(`INSERT INTO "HotelStay" (id,"businessId","roomId",arrival,departure,guest,guests,rate,status)
    VALUES ('stay',$1,$2,CURRENT_DATE+7,CURRENT_DATE+8,'Test Guest',2,299.99,'CONFIRMED')`,['ours',id])
  status(await edit(id,{...room,capacity:1}),409)
  status(await edit(id,{...room,basePrice:260}),200)
  assert.equal((await db.query('SELECT rate::text FROM "HotelStay"')).rows[0].rate,'299.99')
  await db.exec(`UPDATE "HotelStay" SET status = 'CANCELLED'`)
  status(await edit(id,{...room,capacity:1}),200)
  const linked = await remove(id)
  status(linked,409)
  assert.match(linked.data.error,/Recepție și cazare/)
  await db.exec('DELETE FROM "HotelStay"')
  status(await remove(id),200)
  for(const category of categories.ACCOMMODATION_CATEGORIES) {
    await db.query('UPDATE "Business" SET category=$1 WHERE id=$2',[category,'ours'])
    const r = await post({...room,name:category})
    status(r,200)
    status(await remove(r.data.resource.id),200)
  }
  await db.exec(`INSERT INTO "Resource" SELECT 'r'||i,'ours','Test '||i,2,350 FROM generate_series(1,${rooms.MAX_ROOMS}) i`)
  status(await post(),409)
  status(await edit('r1',room),200)
  assert.equal(venues,0)
  assert.equal((await prisma.resource.findUnique({where:{id:'theirs'}})).name,'Camera 101')
  await db.query('UPDATE "Business" SET category=$1 WHERE id=$2',['EVENT_VENUE','ours'])
  status(await POST(request(room,origin,'ours')),409)
  status(await post(),200)
  assert.equal(venues,1)
  console.log('PASS rooms: five lodging categories, owner and tenant checks, rates, visibility, history, cap, venue isolation')

  Object.assign(deps, {
    './prisma': {prisma:{business:{findUnique:async()=>({category:'HOTEL',slug:'test',publicListed:true,accountActive:true})}}},
    './business-categories':categories, './availability':{}, './google-calendar':{}, './customer-phone':{}, './customer-lookup':{},
  })
  const {runBotStep} = load('lib/conversation-state-machine.ts')
  for (const step of ['IDLE','CONFIRMING']) {
    const result = await runBotStep({businessId:'ours',currentState:{step},incomingText:'NEW_BOOKING',
      channel:'FACEBOOK',externalUserId:'local',conversationUpdatedAt:new Date()})
    assert.equal(result.newState.step,'IDLE')
    assert.match(result.reply.text,/https:\/\/test.invalid\/test\/rezerva/)
  }
  console.log('PASS lodging conversations redirect to the stay inquiry instead of creating hourly bookings')
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await prisma.$disconnect();await db.close()})
