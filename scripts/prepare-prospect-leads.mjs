import { readFile } from 'node:fs/promises'
import { Client } from 'pg'

if (process.env.VERCEL_ENV === 'production') {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString?.startsWith('postgres')) {
    throw new Error('DATABASE_URL de producție lipsește pentru migrarea listei de prospectare.')
  }

  const migration = await readFile(
    new URL('../prisma/migrations/20261210190000_prospect_leads/migration.sql', import.meta.url),
    'utf8',
  )
  const client = new Client({ connectionString, connectionTimeoutMillis: 10_000, statement_timeout: 15_000 })
  await client.connect()
  try {
    await client.query('BEGIN')
    await client.query('SELECT pg_advisory_xact_lock(20261210190000::bigint)')
    await client.query(migration)
    await client.query('COMMIT')
    console.log('Schema listei de prospectare este pregătită.')
  } catch (error) {
    await client.query('ROLLBACK')
    throw error
  } finally {
    await client.end()
  }
}
