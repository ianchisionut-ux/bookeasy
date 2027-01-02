// Match Prisma's UTC handling of timestamp columns on developer machines in any time zone.
process.env.TZ = 'UTC'
process.env.VERCEL_ENV = 'test'
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const {PGlite}=require('@electric-sql/pglite'),{NextRequest,NextResponse}=require('next/server');
const root=path.join(__dirname,'..');
function load(file,mocks={}){const m={exports:{}};new Function('require','module','exports',ts.transpileModule(fs.readFileSync(path.join(root,file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText)(n=>n in mocks?mocks[n]:require(n),m,m.exports);return m.exports}
const request=(url,method,body)=>new NextRequest('https://bookeasy.ro'+url,{method,headers:{origin:'https://bookeasy.ro','Content-Type':'application/json'},body:JSON.stringify(body)});

async function checkSignupPromotions({admin, promotions, launch, prisma, db, body, publicMigration}) {
 const path = '/api/superadmin/promotions'
 async function save(method, payload, expected = 200) {
   const result = await admin[method](request(path, method, payload))
   const json = await result.json()
   assert.equal(result.status, expected, JSON.stringify({method,payload,json}))
   if (expected === 200) assert.equal(json.success, true)
 }
 const stamp = row => ({id:row.id, expectedUpdatedAt:row.updatedAt.toISOString()})
 const list = () => promotions.listSignupPromotions(prisma)
 const read = code => promotions.findPromotion(code,prisma)
 const now = Date.now()
 const past = new Date(now - 86400000).toISOString()
 const future = new Date(now + 86400000).toISOString()
 const paid = {...body,code:'PUBLIC_3',freeUntilNotice:false,freeMonths:3,regularMinor:7900,startsAt:past,endsAt:future}
 await save('POST', paid)
 const original = await read(paid.code)
 assert.equal(original.showOnSignup,false)
 assert.deepEqual(await list(),[])
 const version = promotions.promotionVersion(original)
 const manual = await launch.launchSignupData('  public_3 ',prisma,version)
 assert.equal(manual.launchEnrollment.create.campaignId,original.id)

 const publish = {...stamp(original),showOnSignup:true}
 for (const invalid of [
   {id:original.id,showOnSignup:true}, stamp(original), {...publish,showOnSignup:'true'},
   {...publish,unexpected:true}, {...publish,regularMinor:0}, {...publish,expectedUpdatedAt:'invalid'},
   {...paid,id:original.id,showOnSignup:true},
 ]) await save('PATCH',invalid,400)
 assert.deepEqual(await read(paid.code),original)
 await save('PATCH',publish)
 const visible = await read(paid.code)
 assert.ok(visible.updatedAt > original.updatedAt)
 assert.deepEqual(visible,{...original,showOnSignup:true,updatedAt:visible.updatedAt})
 const exposed = {code:paid.code,freeMonths:3,freeUntilNotice:false,regularMinor:7900,endsAt:future,version}
 assert.deepEqual(await list(),[exposed])
 await save('PATCH',{...publish,showOnSignup:false},409)
 await save('PATCH',{...paid,...publish,freeMonths:12},409)
 assert.deepEqual(await read(paid.code),visible)
 await save('PATCH',{...stamp(visible),showOnSignup:false})
 assert.deepEqual(await list(),[])
 assert.deepEqual(await launch.launchSignupData(paid.code,prisma,version),manual)
 await save('PATCH',{...paid,...stamp(await read(paid.code)),showOnSignup:true,freeMonths:4})
 const edited = await read(paid.code)
 const newVersion = promotions.promotionVersion(edited)
 assert.notEqual(newVersion,version)
 await assert.rejects(launch.launchSignupData(paid.code,prisma,version),e=>e.status===409)

 for (const fixture of [
   {code:'PRIVATE',showOnSignup:false},
   {code:'FUTURE',startsAt:future},
   {code:'EXPIRED',endsAt:past},
   {code:'PAUSED',enrollmentOpen:false},
   {code:'ARCHIVED'},
   {code:'FOREVER'},
 ]) await save('POST',{...body,showOnSignup:true,...fixture})
 // Simulate an older archive with an enabled flag. Eligibility must also check deletedAt.
 await db.query('UPDATE "LaunchCampaign" SET "deletedAt"=CURRENT_TIMESTAMP WHERE code=$1',['ARCHIVED'])
 await db.exec(publicMigration)
 const unrestricted = await read('FOREVER')
 const free = {code:'FOREVER',freeMonths:body.freeMonths,freeUntilNotice:true,regularMinor:0,
   endsAt:null,version:promotions.promotionVersion(unrestricted)}
 assert.deepEqual(await promotions.listSignupPromotions(),[{...exposed,freeMonths:4,version:newVersion},free])
 for (const code of ['FUTURE','EXPIRED','PAUSED','ARCHIVED']) {
   await assert.rejects(launch.launchSignupData(code,prisma),e=>e.status===409)
 }
 await save('DELETE',stamp(visible),409)
 await save('DELETE',stamp(edited))
 const archived = await read(paid.code)
 assert.equal(archived.showOnSignup,false)
 await save('PATCH',{...stamp(archived),showOnSignup:true},409)
 await save('PATCH',{...paid,...stamp(archived),restore:true})
 const restored = await read(paid.code)
 assert.equal(restored.deletedAt,null)
 assert.equal(restored.showOnSignup,false)
 assert.equal(promotions.promotionIsOpen(restored),true)
 assert.deepEqual(await list(),[free])
 console.log('PASS signup offers: opt-in, private codes, eligible public fields, visibility versions, archive and private restoration')
}

(async()=>{
 const db=new PGlite();await db.exec(`CREATE TABLE "LaunchCampaign" ("id" TEXT PRIMARY KEY,"code" TEXT UNIQUE,"name" TEXT,"freeMonths" INTEGER DEFAULT 2,"startsAt" TIMESTAMP,"endsAt" TIMESTAMP,"enrollmentOpen" BOOLEAN DEFAULT true,"updatedAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
 CREATE TABLE "LaunchEnrollment" ("id" TEXT PRIMARY KEY,"campaignId" TEXT REFERENCES "LaunchCampaign"("id"),"freeMonths" INTEGER DEFAULT 2,"promoMonths" INTEGER DEFAULT 0,"promoMinor" INTEGER DEFAULT 0,"regularMinor" INTEGER DEFAULT 5500);
 CREATE TABLE "BusinessInvitation" ("id" TEXT PRIMARY KEY,"email" TEXT,"name" TEXT,"offeredPlan" TEXT,"promoCode" TEXT,"headerImageUrl" TEXT,"expiresAt" TIMESTAMP,"acceptedAt" TIMESTAMP,"revokedAt" TIMESTAMP,"businessId" TEXT,"sentAt" TIMESTAMP,"lastError" TEXT,"createdAt" TIMESTAMP DEFAULT CURRENT_TIMESTAMP);
 INSERT INTO "LaunchCampaign" ("id","code","name") VALUES ('bookeasy-launch-2026','LANSARE2','Lansare');
 INSERT INTO "LaunchEnrollment" ("id","campaignId") VALUES ('existing','bookeasy-launch-2026');`);
 const migration=fs.readFileSync(path.join(root,'prisma/migrations/20261111170000_campaign_management/migration.sql'),'utf8');await db.exec(migration);await db.exec(migration);
 const publicMigration=fs.readFileSync(path.join(root,'prisma/migrations/20270102153500_public_signup_promotions/migration.sql'),'utf8')
 await db.exec(publicMigration)
 const query=async(strings,...values)=>db.query(strings.map((s,i)=>s+(i<values.length?'$'+(i+1):'')).join(''),values);
 const prisma={$queryRaw:async(...args)=>(await query(...args)).rows,$executeRaw:async(...args)=>(await query(...args)).affectedRows};prisma.$transaction=async fn=>fn(prisma);
 const pricing=load('lib/plan-pricing.ts',{'./prisma':{prisma},'./plan-pricing-display':load('lib/plan-pricing-display.ts')});
 const terms=load('lib/free-campaign-terms.ts');const policy=load('lib/launch-policy.ts');
 const promotions=load('lib/promotion-campaigns.ts',{'./prisma':{prisma},'./free-campaign-terms':terms});
 const launch=load('lib/launch-campaign.ts',{'./prisma':{prisma},'./launch-policy':policy,'./promotion-campaigns':promotions,'./plan-pricing':pricing,'./free-campaign-terms':terms,'./billing-ipay':{resetIpayPaymentFields:()=>({})}});
 let authorized=true;const adminAction=async req=>!authorized?NextResponse.json({error:'forbidden'},{status:401}):req.method!=='GET'&&req.headers.get('origin')!==req.nextUrl.origin?NextResponse.json({error:'origin'},{status:403}):null;
 const admin=load('app/api/superadmin/promotions/route.ts',{'@/lib/admin-action':{adminAction},'@/lib/prisma':{prisma},'@/lib/promotion-campaigns':promotions,'@/lib/signup-funnel':{signupFunnelLastSevenDays:async()=>[]},'@/lib/plan-pricing':pricing});
 const body={code:'GRATUIT2026',name:'Campanie gratuită',freeMonths:2,freeUntilNotice:true,regularMinor:9999,enrollmentOpen:true,startsAt:null,endsAt:null};
 assert.equal((await promotions.findPromotion('LANSARE2')).showOnSignup,false)
 assert.deepEqual(await promotions.listSignupPromotions(),[])
 assert.equal((await admin.POST(request('/api/superadmin/promotions','POST',body))).status,200);
 let campaign=await promotions.findPromotion(body.code);assert.equal(campaign.regularMinor,0);assert.equal(campaign.freeUntilNotice,true);
 const offer=await launch.launchSignupData(body.code,prisma,promotions.promotionVersion(campaign));const snapshot=offer.launchEnrollment.create;
 assert.equal(snapshot.regularMinor,0);assert.equal(snapshot.termsVersion,terms.FREE_CAMPAIGN_TERMS_VERSION);
 for(const cycle of [0,1,2,12,120,1200])assert.equal(policy.launchPrice(snapshot,cycle),0);
 const view=policy.launchView({...snapshot,activatedAt:new Date('2026-01-01'),cancelledAt:null},new Date('2040-03-02'));assert.equal(view.currentMinor,0);assert.equal(view.freeEndsAt,null);assert.equal(view.nextAt,null);
 let activation,periods=0,change;const freeTx={launchEnrollment:{findUnique:async()=>({...snapshot,id:'free',activatedAt:null,cancelledAt:null}),updateMany:async({data})=>activation=data,update:async()=>{}},business:{update:async({data})=>change=data},launchBillingPeriod:{createMany:async()=>periods++}};
 await launch.activateLaunch(freeTx,'free',new Date());assert.equal(activation.nextSyncAt,null);assert.equal(activation.freeEndsAt,null);
 freeTx.launchEnrollment.findUnique=async()=>({...snapshot,id:'free',activatedAt:new Date('2026-01-01'),cancelledAt:null});await launch.syncLaunchInTransaction(freeTx,'free',new Date('2040-01-01'));assert.equal(periods,0);assert.equal(change.billingAmount,0);
 assert.equal((await admin.PATCH(request('/api/superadmin/promotions','PATCH',{...body,id:campaign.id,code:'GRATUIT_NOU',name:'Editată',freeUntilNotice:false,freeMonths:4,regularMinor:7500}))).status,200);
 campaign=await promotions.findPromotion('GRATUIT_NOU');assert.equal(campaign.regularMinor,7500);assert.equal(snapshot.regularMinor,0);assert.equal(snapshot.freeUntilNotice,true);
 await assert.rejects(launch.launchSignupData('GRATUIT_NOU',prisma,'old-version'),e=>e.status===409);
 assert.equal((await admin.DELETE(request('/api/superadmin/promotions','DELETE',{id:campaign.id}))).status,200);assert.equal(promotions.promotionIsOpen(await promotions.findPromotion('GRATUIT_NOU')),false);
 await assert.rejects(launch.launchSignupData('GRATUIT_NOU',prisma,promotions.promotionVersion(campaign)),e=>e.status===409);
 const legacy = await promotions.findPromotion('LANSARE2');
 await admin.DELETE(request('/api/superadmin/promotions','DELETE',{id:legacy.id}));
 assert.equal((await promotions.listPromotions()).length, 0);
 const adminList = await (await admin.GET(new NextRequest('https://bookeasy.ro/api/superadmin/promotions'))).json();
 assert.ok(adminList.campaigns.some(c => c.id === legacy.id && c.deletedAt && c.enrollments === 1));
 const restoreOffer = { ...body, code: 'LANSARE2', name: 'Lansare reluată' };
 const duplicate = await admin.POST(request('/api/superadmin/promotions','POST',restoreOffer));
 assert.equal(duplicate.status, 409);
 assert.deepEqual((await duplicate.json()).conflict, { id: legacy.id, archived: true });
 assert.equal((await admin.PATCH(request('/api/superadmin/promotions','PATCH',{...restoreOffer,id:legacy.id}))).status,404);
 assert.equal((await admin.PATCH(request('/api/superadmin/promotions','PATCH',{...restoreOffer,id:legacy.id,restore:true,code:'ALT_COD'}))).status,409);
 assert.equal((await admin.PATCH(request('/api/superadmin/promotions','PATCH',{...restoreOffer,id:legacy.id,restore:true}))).status,200);
 const restored = await promotions.findPromotion('LANSARE2');
 assert.equal(restored.id, legacy.id);
 assert.equal(restored.deletedAt, null);
 assert.ok(promotions.promotionIsOpen(restored));
 assert.equal((await launch.launchSignupData(restored.code,prisma,promotions.promotionVersion(restored))).launchEnrollment.create.campaignId, legacy.id);
 const activeDuplicate = await admin.POST(request('/api/superadmin/promotions','POST',restoreOffer));
 assert.deepEqual((await activeDuplicate.json()).conflict, { id: legacy.id, archived: false });
 assert.equal((await admin.PATCH(request('/api/superadmin/promotions','PATCH',{...restoreOffer,id:legacy.id,restore:true}))).status,409);
 assert.equal((await admin.DELETE(request('/api/superadmin/promotions','DELETE',{id:legacy.id,permanent:true}))).status,409);
 assert.equal((await admin.DELETE(request('/api/superadmin/promotions','DELETE',{id:legacy.id}))).status,200);
 assert.equal((await admin.DELETE(request('/api/superadmin/promotions','DELETE',{id:legacy.id,permanent:true}))).status,200);
 assert.equal((await admin.DELETE(request('/api/superadmin/promotions','DELETE',{id:legacy.id,permanent:true}))).status,409);
 assert.equal(await promotions.findPromotion(legacy.code),null);
 assert.ok(!(await promotions.listPromotions({includeArchived:true})).some(c=>c.id===legacy.id));
 assert.equal((await admin.PATCH(request('/api/superadmin/promotions','PATCH',{...restoreOffer,id:legacy.id,restore:true}))).status,409);
 const {preparePromotionCampaigns}=await import('./prepare-promotion-campaigns.mjs');
 const migrationClient={query:(sql,values)=>values?db.query(sql,values):db.exec(sql)};
 await preparePromotionCampaigns(migrationClient);
 assert.equal(await promotions.findPromotion(legacy.code),null);
 assert.equal((await admin.POST(request('/api/superadmin/promotions','POST',restoreOffer))).status,200);
 const replacement=await promotions.findPromotion(legacy.code);
 assert.notEqual(replacement.id,legacy.id);
 await preparePromotionCampaigns(migrationClient);
 assert.equal((await promotions.findPromotion(legacy.code)).id,replacement.id);
 assert.equal((await db.query('SELECT "campaignId" FROM "LaunchEnrollment" WHERE "id"=$1',['existing'])).rows[0].campaignId,legacy.id);
 assert.equal((await db.query('SELECT "regularMinor" FROM "LaunchEnrollment" WHERE "id"=$1',['existing'])).rows[0].regularMinor,5500);
 await checkSignupPromotions({admin,promotions,launch,prisma,db,body,publicMigration})
 const pricesRoute=load('app/api/superadmin/plan-prices/route.ts',{'@/lib/admin-action':{adminAction},'@/lib/prisma':{prisma},'@/lib/plan-pricing':pricing});
 const initial=await pricing.getPlanPrices();assert.equal(initial.standardMinor,5500);
 assert.equal((await pricesRoute.PATCH(request('/api/superadmin/plan-prices','PATCH',{standardMinor:6900,proMinor:12900,version:initial.version}))).status,200);
 assert.equal((await launch.launchSignupData(undefined,prisma)).billingAmount,69);
 assert.equal((await pricesRoute.PATCH(request('/api/superadmin/plan-prices','PATCH',{standardMinor:7900,proMinor:null,version:initial.version}))).status,409);

 const current = await pricing.getPlanPrices()
 assert.equal((await pricesRoute.PATCH(request('/api/superadmin/plan-prices','PATCH',{standardMinor:7900,proMinor:14900,version:current.version}))).status,200)
 await assert.rejects(launch.launchSignupData(undefined,prisma,undefined,current.version,'PRO'),e=>e.status===409)
 const setup = new Date('2027-01-31T12:15:00Z')
 const ends = new Date('2027-03-02T12:15:00Z')
 const version = (await pricing.getPlanPrices()).version
 for(const [plan,price,limit] of [['STANDARD',79,3],['PRO',149,10]]) {
   const signup = await launch.launchSignupData(undefined,prisma,undefined,version,plan)
   assert.equal(signup.billingAmount,price)
   assert.equal(signup.professionalLimit,limit)
   assert.equal(signup.planName,plan==='PRO'?'Pro':'Standard')
   for(const category of ['CLINICA','MEDICAL','SALON']) {
     let changes = 0
     const state = {...signup,category}
     const tx = {
       launchEnrollment:{findUnique:async()=>null},
       business:{
         findUniqueOrThrow:async()=>state,
         updateMany:async({where,data})=>{
           assert.equal(where.id,'demo')
           assert.equal(where.billingDueAt,null)
           assert.equal(where.subscriptionTrialEndsAt,null)
           assert.equal(where.billingStatus,'NEPLATIT')
           assert.ok(where.planName.in.includes(signup.planName))
           if (state.subscriptionTrialEndsAt || state.billingDueAt || !where.planName.in.includes(state.planName)) return {count:0}
           changes++
           Object.assign(state,data)
           return {count:1}
         }
       }
     }
     await launch.activateStandardSubscription(tx,'demo',setup)
     await launch.activateStandardSubscription(tx,'demo',new Date(setup.getTime()+86400000))
     assert.equal(changes,1)
     assert.deepEqual(state.subscriptionTrialEndsAt,ends)
     if(category==='SALON'){
       assert.deepEqual(state.billingDueAt,ends)
       assert.equal(state.billingAmount,price)
     } else {
       assert.equal(state.planName,'Personalizat')
       assert.equal(state.billingDueAt,null)
       assert.equal(state.billingAmount,null)
       assert.equal(state.professionalLimit,null)
     }
   }
 }
 await launch.activateStandardSubscription({launchEnrollment:{findUnique:async()=>({cancelledAt:null})}},'offer',setup)
 let legacyChange
 await launch.activateStandardSubscription({launchEnrollment:{findUnique:async()=>null},business:{findUniqueOrThrow:async()=>({category:'SALON',professionalLimit:null}),updateMany:async({data})=>{legacyChange=data}}},'old',setup)
 assert.deepEqual(legacyChange,{billingDueAt:setup})
 assert.equal(offer.professionalLimit,null)
 assert.equal(offer.subscriptionTrialEndsAt,null)
 console.log('PASS 30-day trials, clinic quotes, price snapshots, unchanged promotional and existing terms')
 const id='00000000-0000-4000-8000-000000000001';await db.query('INSERT INTO "BusinessInvitation" ("id","email","acceptedAt","businessId") VALUES ($1,$2,CURRENT_TIMESTAMP,$3)',[id,'fixture@example.invalid','business-kept']);
 const invites=load('app/api/superadmin/invitations/route.ts',{'@/lib/admin-action':{adminAction},'@/lib/prisma':{prisma},'@/lib/plan-pricing':pricing,'@/lib/launch-campaign':launch,'@/lib/promotion-campaigns':promotions,'@/lib/business-invitations':{InvitationError:class extends Error{},listInvitations:async()=>[],sendBusinessInvitation:async()=>{throw Error('No test email may be sent')}}});
 assert.equal((await invites.POST(request('/api/superadmin/invitations','POST',{action:'delete',id}))).status,200);
 let invite=(await db.query('SELECT * FROM "BusinessInvitation" WHERE "id"=$1',[id])).rows[0];assert(invite.deletedAt);assert(invite.revokedAt);assert.equal(invite.businessId,'business-kept');assert(invite.acceptedAt);
 assert.equal((await invites.POST(request('/api/superadmin/invitations','POST',{action:'restore',id}))).status,200);invite=(await db.query('SELECT * FROM "BusinessInvitation" WHERE "id"=$1',[id])).rows[0];assert.equal(invite.deletedAt,null);assert(invite.revokedAt);
 authorized=false;assert.equal((await admin.DELETE(request('/api/superadmin/promotions','DELETE',{id:campaign.id}))).status,401);assert.equal((await pricesRoute.PATCH(request('/api/superadmin/plan-prices','PATCH',{standardMinor:1,proMinor:null,version:initial.version}))).status,401);assert.equal((await invites.POST(request('/api/superadmin/invitations','POST',{action:'delete',id}))).status,401);
 assert.equal(policy.launchPrice({freeMonths:2,promoMonths:0,promoMinor:0,regularMinor:5500},2),5500);
 console.log('PASS: campaigns can be archived, restored or permanently deleted. Deleted codes can be reused, production prep does not reintroduce deleted codes, and historical enrollments and terms are preserved. Plan pricing, invitation archive and admin authorization passed. No live database, messages or payments used.');await db.close();
})().catch(e=>{console.error(e);process.exitCode=1});
