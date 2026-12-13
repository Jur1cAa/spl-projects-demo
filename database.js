import { AsyncLocalStorage } from 'node:async_hooks'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, statSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { pgPool, pgTransaction, setupMessage } from './postgres.js'

export const demo = process.argv.includes('--sample')
export const render = process.env.RENDER === 'true' || !!process.env.RENDER_SERVICE_ID
const production = process.env.NODE_ENV === 'production' || render
const dsn = process.env.DATABASE_URL
if (demo && (production || dsn))
  throw new Error('Ogledni portal koristi samo odvojenu lokalnu bazu izvan produkcije.')
if (!dsn && (render || (production && process.env.SPL_STORAGE !== 'sqlite')))
  throw new Error('Nedostaje DATABASE_URL. Pokretanje je zaustavljeno radi zaštite podataka.')
const path = resolve(process.env.SPL_DATA || (demo ? 'preview-data' : 'portal-data'), 'portal.sqlite')
export function localSource() {
  try {
    statSync(path)
    return path
  } catch (e) {
    if (e.code === 'ENOENT') return null
    throw e
  }
}
let pool, store
if (dsn) {
  try {
    pool = pgPool(dsn)
  } catch (e) {
    throw new Error(setupMessage(e))
  }
} else {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  store = new DatabaseSync(path)
  store.exec(`
 PRAGMA journal_mode=WAL;
 PRAGMA busy_timeout=5000;
 CREATE TABLE IF NOT EXISTS fin_data(id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS fin_issued(year TEXT NOT NULL, number TEXT NOT NULL, doc TEXT NOT NULL UNIQUE, body TEXT NOT NULL, PRIMARY KEY(year,number));
 CREATE TABLE IF NOT EXISTS fin_blobs(id TEXT PRIMARY KEY,content BLOB NOT NULL);
 CREATE TABLE IF NOT EXISTS fin_log(seq INTEGER PRIMARY KEY, stamp TEXT, owner TEXT, actor TEXT, name TEXT, action TEXT, target TEXT, number TEXT, digest TEXT, prev TEXT, checksum TEXT);
 CREATE TRIGGER IF NOT EXISTS locked_issued BEFORE UPDATE ON fin_issued BEGIN SELECT RAISE(ABORT,'Zaštićen izvornik'); END;
 CREATE TRIGGER IF NOT EXISTS kept_issued BEFORE DELETE ON fin_issued BEGIN SELECT RAISE(ABORT,'Zaštićen izvornik'); END;
 CREATE TRIGGER IF NOT EXISTS locked_log BEFORE UPDATE ON fin_log BEGIN SELECT RAISE(ABORT,'Zaštićen dnevnik'); END;
 CREATE TRIGGER IF NOT EXISTS kept_log BEFORE DELETE ON fin_log BEGIN SELECT RAISE(ABORT,'Zaštićen dnevnik'); END;
 CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY, body TEXT NOT NULL);
 CREATE TABLE IF NOT EXISTS accounts (uid TEXT PRIMARY KEY, salt TEXT, hash BLOB, temporary INTEGER);
 CREATE TABLE IF NOT EXISTS nicknames (uid TEXT PRIMARY KEY, label TEXT NOT NULL, folded TEXT NOT NULL UNIQUE);
 CREATE TABLE IF NOT EXISTS sessions (key TEXT PRIMARY KEY, uid TEXT, until INTEGER, acting TEXT);
 CREATE TABLE IF NOT EXISTS subscriptions (endpoint TEXT PRIMARY KEY, uid TEXT, data TEXT, session TEXT);
 CREATE TABLE IF NOT EXISTS uploads (id TEXT PRIMARY KEY, content BLOB);
 CREATE TABLE IF NOT EXISTS vapid (id INTEGER PRIMARY KEY, publicKey TEXT, privateKey TEXT);
`)
}
export const postgres = !!pool
const context = new AsyncLocalStorage()
// Jedna SQLite veza ne smije drugom zahtjevu otkriti nepotvrđene zapise.
let queue = Promise.resolve()
function queued(fn) {
  const result = queue.then(fn)
  queue = result.catch(() => {})
  return result
}
export function sql(query) {
  let index = 0
  const statement = postgres
    ? query.replace(/\?/g, () => '$' + ++index)
    : query.replaceAll('spl_projects.', '')
  const execute =
    (method) =>
    async (...args) => {
      const active = context.getStore()
      if (postgres) {
        const result = await (active?.client || pool).query(statement, args)
        if (method === 'get') return result.rows[0]
        if (method === 'all') return result.rows
        return { changes: result.rowCount }
      }
      const run = () => store.prepare(statement)[method](...args)
      return active ? run() : queued(run)
    }
  return { get: execute('get'), all: execute('all'), run: execute('run') }
}
export async function transaction(fn, write = true) {
  const active = context.getStore()
  if (active) {
    if (write && !active.write) throw new Error('Očekivana je transakcija za pisanje.')
    return fn(active.client)
  }
  const run = (client) => context.run({ client, write }, () => fn(client))
  if (postgres) return pgTransaction(pool, run, write)
  return queued(async () => {
    store.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
    try {
      const result = await run(store)
      store.exec('COMMIT')
      return result
    } catch (e) {
      store.exec('ROLLBACK')
      throw e
    }
  })
}
