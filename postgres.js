import pg from 'pg'
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'

// All connections, including pooled Neon connections, use fully qualified names.
// A transaction-scoped lock protects the read/modify/write of the shared state and finance ledger.
const lockSQL = 'SELECT pg_advisory_xact_lock(1936747569, 1)'
export function pgPool(raw) {
  let url
  try {
    url = new URL(raw)
  } catch {
    throw new Error('Neispravan DATABASE_URL.')
  }
  if (
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    !url.hostname ||
    !url.username ||
    !url.password ||
    url.pathname.length < 2
  )
    throw new Error('DATABASE_URL mora sadržavati PostgreSQL poslužitelj, bazu i prijavu.')
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
  const mode = url.searchParams.get('sslmode')
  if (!local && ['disable', 'no-verify', 'allow', 'prefer'].includes(mode))
    throw new Error('Za udaljenu PostgreSQL bazu obvezan je TLS.')
  // Never pass arbitrary SSL or file parameters from a DSN to pg.
  const pool = new pg.Pool({
    host: url.hostname.replace(/^\[|\]$/g, ''),
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    ssl: local && (!mode || mode === 'disable') ? false : { rejectUnauthorized: true },
    enableChannelBinding: true,
    application_name: 'spl-projects',
    max: 6,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 20000,
    keepAlive: true,
    allowExitOnIdle: true,
  })
  pool.on('error', () => console.error('Veza s PostgreSQL bazom je prekinuta.'))
  return pool
}
const columns = {
  state: ['id', 'body'],
  accounts: ['uid', 'salt', 'hash', 'temporary'],
  nicknames: ['uid', 'label', 'folded'],
  sessions: ['key', 'uid', 'until', 'acting'],
  subscriptions: ['endpoint', 'uid', 'data', 'session'],
  uploads: ['id', 'content'],
  vapid: ['id', 'publicKey', 'privateKey'],
  fin_data: ['id', 'body'],
  fin_issued: ['year', 'number', 'doc', 'body'],
  fin_blobs: ['id', 'content'],
  fin_log: [
    'seq',
    'stamp',
    'owner',
    'actor',
    'name',
    'action',
    'target',
    'number',
    'digest',
    'prev',
    'checksum',
  ],
}
const ddl = `
 CREATE SCHEMA spl_projects;
 CREATE TABLE spl_projects.meta(id integer PRIMARY KEY CHECK(id=1), version integer NOT NULL, origin text NOT NULL, installed_at timestamptz NOT NULL DEFAULT now());
 CREATE TABLE spl_projects.state(id integer PRIMARY KEY CHECK(id=1),body text NOT NULL);
 CREATE TABLE spl_projects.accounts(uid text PRIMARY KEY,salt text NOT NULL,hash bytea NOT NULL,temporary integer NOT NULL);
 CREATE TABLE spl_projects.nicknames(uid text PRIMARY KEY,label text NOT NULL,folded text NOT NULL UNIQUE);
 CREATE TABLE spl_projects.sessions(key text PRIMARY KEY,uid text NOT NULL,until bigint NOT NULL,acting text);
 CREATE TABLE spl_projects.subscriptions(endpoint text PRIMARY KEY,uid text NOT NULL,data text NOT NULL,session text NOT NULL);
 CREATE TABLE spl_projects.uploads(id text PRIMARY KEY,content bytea NOT NULL);
 CREATE TABLE spl_projects.vapid(id integer PRIMARY KEY CHECK(id=1),"publicKey" text NOT NULL,"privateKey" text NOT NULL);
 CREATE TABLE spl_projects.fin_data(id integer PRIMARY KEY CHECK(id=1),body text NOT NULL);
 CREATE TABLE spl_projects.fin_issued(year text NOT NULL,number text NOT NULL,doc text NOT NULL UNIQUE,body text NOT NULL,PRIMARY KEY(year,number));
 CREATE TABLE spl_projects.fin_blobs(id text PRIMARY KEY,content bytea NOT NULL);
 CREATE TABLE spl_projects.fin_log(seq serial PRIMARY KEY,stamp text,owner text,actor text,name text,action text,target text,number text,digest text,prev text,checksum text);
 CREATE FUNCTION spl_projects.immutable() RETURNS trigger LANGUAGE plpgsql AS $$
 BEGIN RAISE EXCEPTION 'Zaštićeni izvorni zapisi SPL Projects'; END; $$;
 CREATE TRIGGER protect_log BEFORE UPDATE OR DELETE OR TRUNCATE ON spl_projects.fin_log FOR EACH STATEMENT EXECUTE FUNCTION spl_projects.immutable();
 CREATE TRIGGER protect_issued BEFORE UPDATE OR DELETE OR TRUNCATE ON spl_projects.fin_issued FOR EACH STATEMENT EXECUTE FUNCTION spl_projects.immutable();
`
export class SetupError extends Error {}
function verify(ok, message) {
  if (!ok) throw new SetupError(message)
}
export function setupMessage(err) {
  if (err instanceof SetupError) return err.message
  const code = String(err?.code || '')
  return (
    'Spajanje ili priprema PostgreSQL baze nije uspjela. Provjeri DATABASE_URL, mrežu, TLS, ovlasti i izvor prijenosa. Lokalna zamjenska baza nije pokrenuta.' +
    (/^[A-Z0-9_]{2,36}$/.test(code) ? ' (' + code + ')' : '')
  )
}
function fingerprint(row, keys) {
  const hash = createHash('sha256')
  for (const k of keys) {
    const x = row[k]
    if (x instanceof Uint8Array) hash.update('binary:' + x.byteLength + ':').update(x)
    else hash.update(JSON.stringify(x == null ? null : String(x)) + '\n')
  }
  return hash.digest('hex')
}
async function copySQLite(client, source) {
  verify(existsSync(source), 'Nije pronađena izvorna SQLite datoteka. Uvoz je zaustavljen.')
  const reader = new DatabaseSync(source, { readOnly: true })
  try {
    reader.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; BEGIN')
    verify(
      reader.prepare('PRAGMA integrity_check').get().integrity_check === 'ok',
      'SQLite nije prošao provjeru integriteta.',
    )
    const tables = new Set(
      reader
        .prepare("SELECT name FROM sqlite_master WHERE type='table'")
        .all()
        .map((r) => r.name),
    )
    for (const name of ['state', 'accounts', 'vapid'])
      verify(tables.has(name), 'Nedostaje obvezna SQLite tablica ' + name + '.')
    const db = JSON.parse(reader.prepare('SELECT body FROM state WHERE id=1').get()?.body || 'null')
    verify(
      db && Array.isArray(db.people) && Array.isArray(db.sites) && Array.isArray(db.shifts) && !db.sample,
      'Uvoz traži ispravnu poslovnu bazu. Ogledni podaci su odbijeni.',
    )
    verify(
      reader.prepare("SELECT uid FROM accounts WHERE uid='admin'").get() &&
        reader.prepare('SELECT id FROM vapid WHERE id=1').get(),
      'Nedostaje administrator ili ključ za obavijesti.',
    )
    const finance = tables.has('fin_data')
      ? JSON.parse(reader.prepare('SELECT body FROM fin_data WHERE id=1').get()?.body || 'null')
      : null
    for (const [table, refs] of [
      ['uploads', db.files || []],
      ['fin_blobs', finance?.attachments || []],
    ]) {
      if (!refs.length) continue
      verify(tables.has(table), 'Nedostaje tablica privitaka ' + table + '.')
      const file = reader.prepare('SELECT length(content) AS size FROM ' + table + ' WHERE id=?')
      for (const r of refs) {
        const size = file.get(r.id)?.size
        verify(
          size > 0 && (r.size == null || Number(r.size) === size),
          'Nedostaje privitak ili je oštećen u ' + table + '. Provjeri izvornu kopiju.',
        )
      }
    }
    const totals = {}
    for (const [name, keys] of Object.entries(columns)) {
      if (!tables.has(name)) continue
      const fields = keys.map((k) => '"' + k + '"').join(',')
      const marks = keys.map((_, i) => '$' + (i + 1)).join(',')
      const insert =
        'INSERT INTO spl_projects.' + name + ' (' + fields + ') VALUES (' + marks + ') RETURNING ' + fields
      let n = 0
      for (const row of reader.prepare('SELECT ' + fields + ' FROM ' + name + ' ORDER BY 1').iterate()) {
        const result = await client.query(
          insert,
          keys.map((k) => (row[k] instanceof Uint8Array ? Buffer.from(row[k]) : row[k])),
        )
        verify(
          result.rowCount === 1 && fingerprint(row, keys) === fingerprint(result.rows[0], keys),
          'Provjera sadržaja nije prošla za ' + name + '.',
        )
        n++
      }
      const count = await client.query('SELECT count(*)::int AS n FROM spl_projects.' + name)
      verify(count.rows[0].n === n, 'Razlika u broju zapisa za ' + name + '.')
      totals[name] = n
    }
    await client.query(
      "SELECT setval('spl_projects.fin_log_seq_seq',coalesce(max(seq),1),count(*)>0) FROM spl_projects.fin_log",
    )
    reader.exec('COMMIT')
    return totals
  } finally {
    reader.close()
  }
}

// Called inside the same locked transaction as the first insert. Never reseed a partial DB.
export async function provision(
  client,
  { source, findSource, explicit = false, allowEmpty = false, initialize },
) {
  const defined = (await client.query("SELECT to_regnamespace('spl_projects') IS NOT NULL AS ok")).rows[0].ok
  if (defined) {
    const meta = await client.query('SELECT version FROM spl_projects.meta WHERE id=1')
    verify(meta.rows[0]?.version === 1, 'Nepoznata verzija sheme SPL. Inicijalizacija je zaustavljena.')
    const tables = await client.query(
      "SELECT relname FROM pg_catalog.pg_class WHERE relnamespace='spl_projects'::regnamespace AND relkind='r'",
    )
    const names = new Set(tables.rows.map((x) => x.relname))
    verify(
      Object.keys(columns).every((n) => names.has(n)),
      'Nedostaju tablice. Provjeri PostgreSQL sigurnosnu kopiju.',
    )
    const check = await client.query(
      "SELECT 1 FROM spl_projects.state s,spl_projects.vapid v,spl_projects.accounts a WHERE s.id=1 AND v.id=1 AND a.uid='admin'",
    )
    verify(check.rowCount === 1, 'Nepotpuna PostgreSQL baza. Obnovi je iz sigurnosne kopije.')
    verify(!explicit, 'Odredište već ima SPL podatke. Uvoz nije izvršen i ništa nije prepisano.')
    return { origin: 'existing' }
  }
  source ??= findSource?.()
  verify(
    source || allowEmpty,
    'Baza nema SPL podatke. Uvezi SQLite ili samo za prvu praznu instalaciju postavi SPL_INIT_EMPTY=1.',
  )
  await client.query(ddl)
  const totals = source ? await copySQLite(client, source) : null
  if (!source) await initialize()
  const origin = source ? 'sqlite' : 'empty'
  await client.query('INSERT INTO spl_projects.meta(id,version,origin) VALUES(1,1,$1)', [origin])
  return { origin, totals }
}
export async function pgTransaction(pool, fn, write = true) {
  const client = await pool.connect()
  let broken = false
  try {
    await client.query(write ? 'BEGIN' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY')
    if (write) await client.query(lockSQL)
    const result = await fn(client)
    await client.query('COMMIT')
    return result
  } catch (e) {
    try {
      await client.query('ROLLBACK')
    } catch {
      broken = true
    }
    throw e
  } finally {
    client.release(broken)
  }
}
