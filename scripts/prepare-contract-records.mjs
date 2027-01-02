import { readFile } from 'node:fs/promises'
import { Client } from 'pg'

if (process.env.BOOKEASY_CLOUDFLARE_PRODUCTION_MIGRATION !== 'true' || process.env.VERCEL_ENV !== 'production') {
  throw new Error('Use npm run migrate:cloudflare for production preparation.')
}

const database = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000, statement_timeout: 30000 })
await database.connect()
try {
  await database.query('BEGIN')
  for (const migration of ['20270102134500_signature_proofs', '20270102134600_signup_proof', '20270102134700_external_dpa']) {
    const sql = await readFile(new URL(`../prisma/migrations/${migration}/migration.sql`, import.meta.url), 'utf8')
    await database.query(sql.replace('CREATE TABLE "SignupAcceptance"', 'CREATE TABLE IF NOT EXISTS "SignupAcceptance"'))
  }
  await database.query('COMMIT')
} catch (error) {
  await database.query('ROLLBACK')
  throw error
} finally {
  await database.end()
}
