import { readFile } from 'node:fs/promises'
import { Client } from 'pg'

if (process.env.VERCEL_ENV === 'production' && process.env.BOOKEASY_CLOUDFLARE_PRODUCTION_MIGRATION === 'true') {
  const client = new Client({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 10000, statement_timeout: 15000 })
  await client.connect()
  try {
    await client.query(await readFile(new URL('../prisma/migrations/20261227100000_clinic_cnas/migration.sql', import.meta.url), 'utf8'))
    console.log('Clinic CNAS tables ready. No clinic settings changed.')
  } finally {
    await client.end()
  }
}
