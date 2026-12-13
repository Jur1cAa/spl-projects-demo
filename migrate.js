import { pgPool, pgTransaction, provision, setupMessage } from './postgres.js'
import { resolve } from 'node:path'

let pool
try {
  if (!process.env.DATABASE_URL || process.argv.length !== 3) {
    throw new Error('usage')
  }
  pool = pgPool(process.env.DATABASE_URL)
  const source = resolve(process.argv[2])
  const { totals } = await pgTransaction(pool, (client) => provision(client, { source, explicit: true }))
  console.log('Prijenos u PostgreSQL je potvrđen. Izvorna baza ostaje sačuvana.')
  console.table(totals)
} catch (e) {
  console.error(
    e.message === 'usage'
      ? 'Postavi DATABASE_URL i pokreni node migrate.js PUTANJA_DO_KOPIJE.sqlite'
      : setupMessage(e),
  )
  process.exitCode = 1
} finally {
  await pool?.end()
}
