// Offline. Run node scripts/test-cnas.cjs after prisma generate.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const { PGlite } = require('@electric-sql/pglite')
const { PrismaClient, Prisma } = require('@prisma/client')
const { PrismaPg } = require('@prisma/adapter-pg')
const { Pool } = require('pg')

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
function load(file, dependencies) {
  const { outputText } = ts.transpileModule(read(file), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const exports = {}
  new Function('require', 'exports', outputText)(name => {
    if (Object.hasOwn(dependencies, name)) return dependencies[name]
    throw new Error('Unexpected dependency ' + name)
  }, exports)
  return exports
}

// Keep Prisma's actual SQL predicates and transactions. All queries go into
// PGlite, never to the application's database or the network.
const db = new PGlite()
class MemoryPool extends Pool {
  async connect() { return this }
  release() {}
  async query({ text, values, rowMode, types }) {
    const parsers = { 1114: types.getTypeParser(1114, 'text'), 20: types.getTypeParser(20, 'text') }
    const result = await db.query(text, values, { rowMode, parsers })
    return { ...result, rowCount: result.affectedRows }
  }
}
const prisma = new PrismaClient({ adapter: new PrismaPg(new MemoryPool()) })
let session
const access = load('lib/cnas-access.ts', {
  '@/lib/business-auth': { auth: async () => session }, '@/lib/prisma': { prisma },
})
const { getCnasOptions, canRequestCnas } = load('lib/cnas.ts', { '@/lib/prisma': { prisma } })
const { PATCH } = load('app/api/business/cnas/route.ts', {
  'next/server': require('next/server'), zod: require('zod'),
  '@/lib/cnas-access': access, '@/lib/prisma': { prisma },
  '@/lib/cnas-types': load('lib/cnas-types.ts', {}),
})
async function patch(data, status) {
  const res = await PATCH(new Request('https://test.invalid/api/business/cnas', {
    method: 'PATCH', body: JSON.stringify(data),
  }))
  const body = await res.json()
  assert.equal(res.status, status, JSON.stringify({ data, status: res.status, body }))
  return body
}

const owner = { businessId: 'a', userId: 'owner' }
const staff = { businessId: 'a', userId: 'staff' }
const setup = {
  action: 'configure', enabled: true, serviceIds: ['sa'], referralServiceIds: ['sa'],
  casName: 'CAS Test', contractNumber: 'test',
}
const recordVersion = '2026-01-01T10:00:00.000Z'
const check = { action: 'check', customerId: 'ca', result: 'INSURED', lastCheck: null, recordVersion }
const review = { action: 'review', bookingId: 'ba', previous: 'REQUESTED', status: 'ACCEPTED', startAt: '2027-01-01T10:00:00.000Z' }

async function migrate() {
  await db.exec(`
    CREATE TYPE "BusinessType" AS ENUM ('CLINICA', 'SALON', 'MEDICAL', 'MEDICAL_ESTETIC', 'PSIHOLOGIE', 'KINETOTERAPIE');
    CREATE TYPE "Role" AS ENUM ('OWNER', 'STAFF', 'SUPER_ADMIN', 'CUSTOMER');
    CREATE TYPE "ServiceType" AS ENUM ('APPOINTMENT', 'VENUE_RENTAL');
    CREATE TYPE "BookingStatus" AS ENUM ('PENDING','CONFIRMED','CANCELLED','NO_SHOW','COMPLETED');
    CREATE TYPE "ChannelType" AS ENUM ('WEB');
    CREATE TABLE "Business" (id text PRIMARY KEY, category "BusinessType", "accountActive" boolean);
    CREATE TABLE "User" (id text PRIMARY KEY, "businessId" text, role "Role");
    CREATE TABLE "Service" (id text PRIMARY KEY, "businessId" text, type "ServiceType", active boolean);
    CREATE TABLE "Customer" (id text PRIMARY KEY, "businessId" text, "archivedAt" timestamp, name text DEFAULT 'Pacient Șablon');
    CREATE TABLE "PatientMedicalRecord" (id text PRIMARY KEY, "customerId" text UNIQUE, "updatedAt" timestamp(3));
    CREATE TABLE "Booking" (id text PRIMARY KEY, "businessId" text, "customerId" text, status "BookingStatus",
      "serviceId" text DEFAULT 'sa', "contactName" text, "startAt" timestamp DEFAULT '2027-01-01 10:00', "endAt" timestamp, channel "ChannelType",
      "depositPaid" boolean, "reminder24hSent" boolean, "reminder1hSent" boolean,
      "confirmationRequestSent" boolean, "confirmationSeenByAdmin" boolean,
      "unconfirmedAlertSent" boolean, "createdAt" timestamp, "arrivalSamples" integer);
    INSERT INTO "Business" VALUES ('a','CLINICA',true), ('b','CLINICA',true);
    INSERT INTO "User" VALUES ('owner','a','OWNER'), ('staff','a','STAFF'), ('customer','a','CUSTOMER'),
      ('admin',NULL,'SUPER_ADMIN'), ('other','b','OWNER');
    INSERT INTO "Service" VALUES ('sa','a','APPOINTMENT',true), ('sb','b','APPOINTMENT',true),
      ('inactive','a','APPOINTMENT',false), ('room','a','VENUE_RENTAL',true);
    INSERT INTO "Customer" VALUES ('ca','a',NULL), ('cb','b',NULL), ('archived','a',now()), ('plain','a',NULL);
    INSERT INTO "PatientMedicalRecord" VALUES ('pa','ca','2026-01-01 10:00');
    INSERT INTO "Booking" (id,"businessId","customerId",status) VALUES ('ba','a','ca','PENDING'), ('bb','b','cb','CONFIRMED'),
      ('cancelled','a','ca','CANCELLED'), ('archived','a','archived','PENDING'),
      ('absent','a','ca','NO_SHOW'), ('private','a','ca','PENDING'), ('done','a','ca','COMPLETED');
  `)
  const sql = read('prisma/migrations/20261227100000_clinic_cnas/migration.sql')
  await db.exec(sql)
  await db.exec(`
    INSERT INTO "CnasRequest" ("bookingId","businessId") SELECT id, "businessId" FROM "Booking" WHERE id <> 'private';
    INSERT INTO "CnasConfig" ("businessId","updatedAt") VALUES ('b',now());
  `)
  await db.exec(sql)
  assert.equal(await prisma.cnasRequest.count({ where: { status: 'REQUESTED' } }), 6)
  assert.equal((await prisma.cnasConfig.findUnique({ where: { businessId: 'b' } })).enabled, false)
  for (const statement of [
    'UPDATE "CnasConfig" SET enabled=true',
    'UPDATE "CnasConfig" SET "referralServiceIds"=ARRAY[\'sb\']',
    'UPDATE "CnasRequest" SET status=\'OTHER\'',
    'INSERT INTO "CnasCheck" ("customerId","businessId",result,"checkedBy") VALUES (\'ca\',\'a\',\'CLEAR\',\'owner\')',
  ]) await assert.rejects(db.exec(statement), { code: '23514' })
  console.log('PASS migration is repeatable, preserves data, defaults off and enforces constraints')
}

async function testAccess() {
  for (session of [null, {}, { businessId: 'a' }, { userId: 'admin', isSuperAdmin: true },
    { ...owner, userId: 'customer' }, { ...owner, userId: 'other' }, { ...owner, isSuperAdmin: true },
    { ...owner, userId: 'admin' }]) {
    assert.equal(await access.clinicAccess(), null)
    await patch(check, 403)
  }
  session = owner
  for (const category of ['MEDICAL', 'MEDICAL_ESTETIC', 'SALON', 'PSIHOLOGIE', 'KINETOTERAPIE']) {
    await db.query('UPDATE "Business" SET category=$1 WHERE id=\'a\'', [category])
    assert.equal(await access.clinicAccess(), null)
    await patch(setup, 403)
  }
  await db.exec(`UPDATE "Business" SET category='CLINICA', "accountActive"=false WHERE id='a'`)
  await patch(review, 403)
  await db.exec(`UPDATE "Business" SET "accountActive"=true WHERE id='a'`)
  assert.deepEqual(await access.clinicAccess(), { ...owner, canConfigure: true })
  session = { ...owner, userId: 'admin', isSuperAdmin: true }
  assert.deepEqual(await access.clinicAccess(), { businessId: 'a', userId: 'admin', canConfigure: true })
  session = staff
  assert.deepEqual(await access.clinicAccess(), { ...staff, canConfigure: false })
  await patch(setup, 403)
  console.log('PASS session, stored clinic category, active account, tenant, staff and superadmin guards')
}

async function testConfiguration() {
  session = owner
  for (const data of [{ businessId: 'b' }, { enabled: 'true' }, { serviceIds: [] }, { referralServiceIds: ['sb'] }]) {
    await patch({ ...setup, ...data }, 400)
  }
  for (const id of ['sb', 'room', 'inactive', 'missing']) {
    await patch({ ...setup, serviceIds: [id], referralServiceIds: [] }, 409)
  }
  assert.equal(await getCnasOptions('a', 'CLINICA'), null)
  await patch({ ...setup, serviceIds: ['sa', ' sa '], referralServiceIds: ['sa', 'sa'] }, 200)
  assert.deepEqual(await getCnasOptions('a', 'CLINICA'), { serviceIds: ['sa'], referralServiceIds: ['sa'] })
  assert.equal(await getCnasOptions('a', 'MEDICAL'), null)
  assert.equal(await getCnasOptions('b', 'CLINICA'), null)
  assert.equal(await canRequestCnas(prisma, 'a', 'sa'), true)
  assert.equal(await canRequestCnas(prisma, 'a', 'sb'), false)
  assert.equal(await canRequestCnas(prisma, 'b', 'sa'), false)
  await db.exec(`UPDATE "Business" SET category='MEDICAL' WHERE id='a'`)
  assert.equal(await getCnasOptions('a', 'CLINICA'), null)
  assert.equal(await canRequestCnas(prisma, 'a', 'sa'), false)
  await db.exec(`UPDATE "Business" SET category='CLINICA' WHERE id='a'`)
  await db.exec(`UPDATE "Service" SET active=false WHERE id='sa'`)
  assert.equal(await canRequestCnas(prisma, 'a', 'sa'), false)
  await db.exec(`UPDATE "Service" SET active=true WHERE id='sa'`)
  await patch({ ...setup, enabled: false }, 200)
  assert.equal(await getCnasOptions('a', 'CLINICA'), null)
  assert.equal(await canRequestCnas(prisma, 'a', 'sa'), false)
  await patch(setup, 200)
  console.log('PASS configure validates service ownership, deduplicates, redacts private fields and rechecks availability')
}

async function testBookingTransaction() {
  const create = tx => tx.booking.create({
    data: {
      id: 'public', businessId: 'a', customerId: 'ca', serviceId: 'sa', channel: 'WEB', status: 'PENDING',
      startAt: new Date('2027-01-01T10:00:00Z'), endAt: new Date('2027-01-01T10:30:00Z'),
      cnasRequest: { create: { businessId: 'a' } },
    },
    select: { cnasRequest: { select: { businessId: true, status: true } } },
  })
  await assert.rejects(prisma.$transaction(async tx => {
    assert.equal(await canRequestCnas(tx, 'a', 'sa'), true)
    await create(tx)
    throw new Error('test rollback')
  }), /test rollback/)
  assert.equal(await prisma.cnasRequest.count({ where: { bookingId: 'public' } }), 0)
  const booking = await prisma.$transaction(create)
  assert.deepEqual(booking.cnasRequest, { businessId: 'a', status: 'REQUESTED' })
  console.log('PASS nested public booking and CNAS request roll back and commit together')
}

async function testReview() {
  session = staff
  for (const bookingId of ['bb', 'archived', 'absent', 'cancelled', 'private']) {
    await patch({ ...review, bookingId }, 409)
  }
  await patch({ ...review, reviewedBy: 'owner' }, 400)
  await patch({ ...review, startAt: '2027-01-01T11:00:00.000Z' }, 409)
  await db.exec(`UPDATE "Booking" SET "contactName"='Alt Pacient' WHERE id='ba'`)
  await patch(review, 409)
  await db.exec(`UPDATE "Booking" SET "contactName"='Sablon PACIENT' WHERE id='ba'`)
  await patch(review, 200)
  await patch({ ...review, status: 'DECLINED' }, 409)
  const row = await prisma.cnasRequest.findUnique({ where: { bookingId: 'ba' } })
  assert.equal(row.status, 'ACCEPTED')
  assert.equal(row.reviewedBy, staff.userId)
  assert.ok(row.reviewedAt instanceof Date)
  await patch({ ...review, previous: 'ACCEPTED', status: 'DECLINED' }, 200)
  await patch({ ...review, bookingId: 'done' }, 200)
  assert.equal((await prisma.cnasRequest.findUnique({ where: { bookingId: 'bb' } })).status, 'REQUESTED')
  console.log('PASS review blocks foreign, stale, archived and cancelled bookings and records the actual actor')
}

async function testChecks() {
  session = staff
  await patch({ ...check, cnp: 'forbidden' }, 400)
  await patch({ ...check, customerId: 'cb', recordVersion: null }, 404)
  await patch({ ...check, customerId: 'archived', recordVersion: null }, 404)
  await patch({ ...check, recordVersion: null }, 409)
  await patch({ ...check, result: 'CLEAR' }, 409)
  const first = (await patch(check, 200)).check
  assert.deepEqual(Object.keys(first).sort(), ['checkedAt', 'result'])
  assert.equal(first.result, 'INSURED')
  assert.equal((await prisma.cnasCheck.findUnique({ where: { customerId: 'ca' } })).checkedBy, staff.userId)
  await patch(check, 409)
  const change = { ...check, lastCheck: first.checkedAt, result: 'UNINSURED' }
  const second = (await patch(change, 200)).check
  assert.equal(second.result, 'UNINSURED')
  await patch(change, 409)
  await patch({ ...change, result: 'CLEAR' }, 409)
  const clear = { ...change, result: 'CLEAR', lastCheck: second.checkedAt }
  await db.exec(`UPDATE "PatientMedicalRecord" SET "updatedAt"='2026-01-02 10:00' WHERE id='pa'`)
  await patch(clear, 409)
  assert.deepEqual(await patch({ ...clear, recordVersion: '2026-01-02T10:00:00.000Z' }, 200), { check: null })
  assert.equal(await prisma.cnasCheck.count(), 0)
  await patch({ ...check, customerId: 'plain', recordVersion: null, result: 'INCONCLUSIVE' }, 200)
  console.log('PASS manual checks reject extra data, enforce tenant and record versions, prevent stale updates and clear safely')
}

async function testIdentityChange() {
  const { PATCH: edit } = load('app/api/business/patients/[id]/medical-record/route.ts', {
    'next/server': require('next/server'), zod: require('zod'),
    '@/lib/cnas-access': access, '@/lib/prisma': { prisma },
  })
  const record = Prisma.dmmf.datamodel.models.find(model => model.name === 'PatientMedicalRecord')
  const types = { String: 'text', Boolean: 'boolean', DateTime: 'timestamp(3)', Json: 'jsonb' }
  for (const field of record.fields) {
    if (field.kind !== 'scalar' || ['id', 'customerId', 'updatedAt'].includes(field.name)) continue
    await db.exec(`ALTER TABLE "PatientMedicalRecord" ADD COLUMN "${field.name}" ${types[field.type]}`)
  }
  const update = (id, body) => edit({ json: async () => body }, { params: Promise.resolve({ id }) })
  await db.exec(`UPDATE "PatientMedicalRecord" SET "cnp"='synthetic-A' WHERE id='pa'`)
  await patch({ ...check, recordVersion: '2026-01-02T10:00:00.000Z' }, 200)
  assert.equal((await update('cb', { cnp: 'another-tenant' })).status, 404)
  assert.equal((await update('ca', { cnp: 'synthetic-A', city: 'Test' })).status, 200)
  assert.equal(await prisma.cnasCheck.count({ where: { customerId: 'ca' } }), 1)
  assert.equal((await update('ca', { cnp: 'synthetic-B' })).status, 200)
  assert.equal(await prisma.cnasCheck.count({ where: { customerId: 'ca' } }), 0)
  assert.equal(await prisma.cnasCheck.count({ where: { customerId: 'plain' } }), 1)
  console.log('PASS medical record edits invalidate a check only when the patient identifier changes')
}

async function main() {
  try {
    await migrate()
    await testAccess()
    await testConfiguration()
    await testBookingTransaction()
    await testReview()
    await testChecks()
    await testIdentityChange()
    await db.exec(`DELETE FROM "Customer" WHERE id='plain'; DELETE FROM "Booking" WHERE id='ba'; DELETE FROM "Business" WHERE id='a'`)
    assert.equal(await prisma.cnasCheck.count(), 0)
    assert.equal(await prisma.cnasRequest.count({ where: { bookingId: 'ba' } }), 0)
    assert.deepEqual(await prisma.cnasConfig.findMany({ select: { businessId: true } }), [{ businessId: 'b' }])
    console.log('PASS booking, customer and business deletions cascade without affecting the other clinic')
  } finally {
    await prisma.$disconnect()
    await db.close()
  }
}
main().catch(error => { console.error(error); process.exitCode = 1 })
