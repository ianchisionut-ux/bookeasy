// Offline regression test. Run node scripts/test-cnas-merge.cjs after prisma generate.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const { PGlite } = require('@electric-sql/pglite')
const { PrismaClient } = require('@prisma/client')
const { PrismaPg } = require('@prisma/adapter-pg')
const { Pool } = require('pg')

const read = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
function load(file, dependencies = {}) {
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

// Exercise the production Prisma predicates, constraints and transactions in memory.
const db = new PGlite()
class MemoryPool extends Pool {
  async connect() { return this }
  release() {}
  async query({ text, values, rowMode, types }) {
    const parsers = Object.fromEntries([1114, 20, 3802, 114].map(type => [type, types.getTypeParser(type, 'text')]))
    const result = await db.query(text, values, { rowMode, parsers })
    return { ...result, rowCount: result.affectedRows }
  }
}
const prisma = new PrismaClient({ adapter: new PrismaPg(new MemoryPool()) })
const { mergeBusinessCustomers, restoreCustomerMerge } = load('lib/customer-merge.ts', {
  '@/lib/prisma': { prisma }, '@/lib/customer-phone': load('lib/customer-phone.ts'),
})

async function main() {
  await db.exec(`
    CREATE TABLE "Business" (id text PRIMARY KEY);
    CREATE TABLE "Customer" (
      id text PRIMARY KEY, "businessId" text, name text, phone text, email text, "instagramUserId" text,
      "facebookUserId" text, notes text, "dateOfBirth" timestamp, allergies text, "medicalNotes" text,
      "createdAt" timestamp, "archivedAt" timestamp
    );
    CREATE TABLE "Booking" (id text PRIMARY KEY, "customerId" text REFERENCES "Customer"(id), "businessId" text DEFAULT 'clinic');
    CREATE TABLE "CustomerMergeArchive" (id text PRIMARY KEY, "businessId" text, "customerId" text,
      snapshot jsonb, "createdAt" timestamp DEFAULT now(), "restoredAt" timestamp);
    ${['BookingSeries', 'WaitlistEntry', 'PatientMedicalRecord', 'PatientDocument', 'MedicalLetter', 'FitnessMember']
      .map(table => `CREATE TABLE "${table}" (id text PRIMARY KEY, "customerId" text, "updatedAt" timestamp);`).join('\n')}
    ${read('prisma/migrations/20261227100000_clinic_cnas/migration.sql')}
    INSERT INTO "Customer" (id, "businessId", phone, "createdAt")
      SELECT 'target' || i, 'clinic', '+4070000000' || i, '2026-01-01' FROM generate_series(1,5) i;
    INSERT INTO "Customer" (id, "businessId", phone, "createdAt")
      SELECT 'source' || i, 'clinic', '070000000' || i, '2026-01-02' FROM generate_series(1,5) i;
    INSERT INTO "Booking" VALUES ('b3','source3'), ('b4','target4'), ('b5','source5');
    INSERT INTO "PatientMedicalRecord" VALUES ('m1','source1'), ('m2','source2'), ('m5','source5');
    INSERT INTO "CnasCheck" ("customerId","businessId",result,"checkedBy") VALUES
      ('source1','clinic','INSURED','owner'), ('target2','clinic','INCONCLUSIVE','owner');
    INSERT INTO "CnasRequest" ("bookingId","businessId",status) VALUES
      ('b3','clinic','DECLINED'), ('b4','clinic','REQUESTED');
  `)
  const result = await mergeBusinessCustomers('clinic')
  assert.equal(result.merged, 1)
  assert.equal(result.skipped.length, 4)
  assert.ok(result.skipped.every(message => message.includes('CNAS')))
  assert.equal(await prisma.customer.count(), 9)
  assert.equal(await prisma.cnasCheck.count(), 2)
  assert.equal(await prisma.cnasRequest.count(), 2)
  const patients = () => db.query('SELECT "customerId" FROM "PatientMedicalRecord" ORDER BY id').then(r => r.rows.map(row => row.customerId))
  const bookings = () => db.query('SELECT "customerId" FROM "Booking" ORDER BY id').then(r => r.rows.map(row => row.customerId))
  assert.deepEqual(await patients(), ['source1', 'source2', 'target5'])
  assert.deepEqual(await bookings(), ['source3', 'target4', 'target5'])
  const archives = await prisma.customerMergeArchive.findMany()
  assert.equal(archives.length, 1)
  const [archive] = archives
  assert.equal(archive.customerId, 'target5')
  assert.doesNotMatch(JSON.stringify(archive.snapshot), /cnas|INSURED|INCONCLUSIVE/i)
  console.log('PASS saved checks and requests on either side prevent merge, unrelated rows still merge without CNAS in snapshot')

  const undo = () => restoreCustomerMerge('clinic', archive.id)
  await db.exec(`INSERT INTO "CnasCheck" ("customerId","businessId",result,"checkedBy") VALUES ('target5','clinic','UNINSURED','owner')`)
  await assert.rejects(undo(), /CNAS/)
  assert.equal(await prisma.cnasCheck.count(), 3)
  await db.exec(`DELETE FROM "CnasCheck" WHERE "customerId"='target5';
    INSERT INTO "CnasRequest" ("bookingId","businessId",status) VALUES ('b5','clinic','ACCEPTED')`)
  await assert.rejects(undo(), /CNAS/)
  assert.deepEqual(await patients(), ['source1', 'source2', 'target5'])
  assert.deepEqual(await bookings(), ['source3', 'target4', 'target5'])
  assert.equal(await prisma.customer.count(), 9)
  assert.equal((await prisma.customerMergeArchive.findFirst()).restoredAt, null)
  await db.exec(`DELETE FROM "CnasRequest" WHERE "bookingId"='b5'`)
  await undo()
  assert.deepEqual(await patients(), ['source1', 'source2', 'source5'])
  assert.deepEqual(await bookings(), ['source3', 'target4', 'source5'])
  assert.equal(await prisma.customer.count(), 10)
  assert.ok((await prisma.customerMergeArchive.findFirst()).restoredAt)
  console.log('PASS undo blocked for new CNAS checks or requests, clean restore still works')
}
main().catch(error => { console.error(error); process.exitCode = 1 })
  .finally(async () => { await prisma.$disconnect(); await db.close() })
