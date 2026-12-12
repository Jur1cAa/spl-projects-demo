import { DatabaseSync } from 'node:sqlite'
import { randomBytes, createHash, scryptSync, timingSafeEqual } from 'node:crypto'
import { mkdirSync } from 'node:fs'
import webpush from 'web-push'
import { Issue, emptyState } from './model.js'
import { sample } from './sample.js'
import { today } from './public/calendar.js'
const demo = process.argv.includes('--sample')
const dir = process.env.SPL_DATA || (demo ? 'preview-data' : 'portal-data')
mkdirSync(dir, { recursive: true, mode: 0o700 })
const store = new DatabaseSync(dir + '/portal.sqlite')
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
export const sql = (query) => store.prepare(query)
export function transaction(fn) {
  store.exec('BEGIN IMMEDIATE')
  try {
    const result = fn()
    store.exec('COMMIT')
    return result
  } catch (e) {
    store.exec('ROLLBACK')
    throw e
  }
}
export const loadState = () => JSON.parse(sql('SELECT body FROM state WHERE id=1').get().body)
export const persist = (db) => sql('INSERT OR REPLACE INTO state VALUES(1,?)').run(JSON.stringify(db))
export const putFile = (id, blob) => sql('INSERT INTO uploads VALUES(?,?)').run(id, blob)
export const getFile = (id) => sql('SELECT content FROM uploads WHERE id=?').get(id)?.content
export const removeFile = (id) => sql('DELETE FROM uploads WHERE id=?').run(id)
export const accountList = () =>
  sql('SELECT uid FROM accounts')
    .all()
    .map((row) => row.uid)
const digest = (token) => createHash('sha256').update(token).digest('hex')
const random = () => randomBytes(32).toString('hex')
const ttl = 7 * 86400
export function revoke(uid) {
  sql('DELETE FROM subscriptions WHERE uid=?').run(uid)
  sql('DELETE FROM sessions WHERE uid=? OR acting=?').run(uid, uid)
}
export function disable(uid) {
  revoke(uid)
  sql('DELETE FROM accounts WHERE uid=?').run(uid)
}
export function password(uid, pass, temporary = false, bootstrap = false) {
  if (typeof pass !== 'string' || (!bootstrap && pass.trim().length < 10) || pass.length > 128)
    throw new Issue('Lozinka mora imati od 10 do 128 znakova.')
  if (!temporary) {
    const old = sql('SELECT salt,hash FROM accounts WHERE uid=?').get(uid)
    if (old && timingSafeEqual(scryptSync(pass, old.salt, 64), old.hash))
      throw new Issue('Nova lozinka mora se razlikovati od prethodne.')
  }
  const salt = random()
  sql('INSERT OR REPLACE INTO accounts VALUES(?,?,?,?)').run(
    uid,
    salt,
    scryptSync(pass, salt, 64),
    Number(temporary),
  )
  revoke(uid)
}
// Podaci za prijavu ne pripadaju imeniku ni zajedničkom JSON-u portala.
const fold = (value) =>
  String(value ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
export const nickname = (uid) =>
  uid === 'admin' ? 'admin' : sql('SELECT label FROM nicknames WHERE uid=?').get(uid)?.label || ''
export const nicknameList = () =>
  Object.fromEntries(
    sql('SELECT uid,label FROM nicknames')
      .all()
      .map((row) => [row.uid, row.label]),
  )
export const forgetNickname = (uid) => sql('DELETE FROM nicknames WHERE uid=?').run(uid)
export function setNickname(uid, value) {
  const label = typeof value === 'string' ? value.normalize('NFKC').trim() : ''
  const folded = fold(label)
  if (uid === 'admin' || folded === 'admin' || !/^[\p{L}\p{Nd}][\p{L}\p{Nd}_.-]{2,31}$/u.test(label))
    throw new Issue(
      'Odaberi nadimak od 3 do 32 znaka. Započni slovom ili brojkom. Dopušteni su i točka, crtica i donja crta. Nadimak admin je rezerviran.',
    )
  if (sql('SELECT uid FROM nicknames WHERE folded=? AND uid<>?').get(folded, uid))
    throw new Issue('Nadimak nije dostupan. Odaberi drugi.')
  sql(
    'INSERT INTO nicknames VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET label=excluded.label,folded=excluded.folded',
  ).run(uid, label, folded)
}
const failures = new Map()
function verify(uid, pass, changingPassword = false) {
  const key = uid || 'unknown'
  const attempts = (failures.get(key) || []).filter((ts) => ts > Date.now() - 60000)
  if (attempts.length >= 8) throw new Issue('Previše pokušaja. Pokušaj za minutu.', 429)
  const acc = uid && sql('SELECT * FROM accounts WHERE uid=?').get(uid)
  const hash = scryptSync(typeof pass === 'string' ? pass.slice(0, 128) : '', acc?.salt || 'invalid', 64)
  if (!acc || typeof pass !== 'string' || pass.length > 128 || !timingSafeEqual(hash, acc.hash)) {
    failures.set(key, [...attempts, Date.now()])
    if (changingPassword) throw new Issue('Trenutna lozinka nije ispravna.')
    throw new Issue('Provjeri nadimak i lozinku.', 401)
  }
  failures.delete(key)
  return uid
}
export function authenticate(db, username, pass, changingPassword = false) {
  const name = typeof username === 'string' ? fold(username) : ''
  const uid = name === 'admin' ? 'admin' : sql('SELECT uid FROM nicknames WHERE folded=?').get(name)?.uid
  return verify(uid === 'admin' || db.people.some((p) => p.id === uid) ? uid : null, pass, changingPassword)
}
export function verifyCurrent(uid, pass) {
  return verify(uid, pass, true)
}
export function session(req) {
  const token = req.headers.cookie?.match(/(?:^|; *)splSession=([a-f0-9]{64})(?:;|$)/)?.[1]
  if (!token) return null
  return sql(
    'SELECT key,sessions.uid AS owner,coalesce(acting,sessions.uid) AS uid,temporary FROM sessions JOIN accounts ON sessions.uid=accounts.uid WHERE key=? AND until>?',
  ).get(digest(token), Date.now())
}
function cookie(req, res, value, seconds) {
  const secure =
    req.headers['x-forwarded-proto'] === 'https' ||
    req.socket.encrypted ||
    req.headers.host?.endsWith('.chatgpt.site')
  res.setHeader(
    'Set-Cookie',
    `splSession=${value}; Path=/; Max-Age=${seconds}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}`,
  )
}
export function logout(req, res, s) {
  if (s) {
    sql('DELETE FROM sessions WHERE key=?').run(s.key)
    sql('DELETE FROM subscriptions WHERE session=?').run(s.key)
  }
  cookie(req, res, '', 0)
}
export function signIn(req, res, uid) {
  const token = random()
  sql('DELETE FROM sessions WHERE until<?').run(Date.now())
  sql('DELETE FROM subscriptions WHERE session NOT IN (SELECT key FROM sessions)').run()
  sql('INSERT INTO sessions VALUES (?,?,?,NULL)').run(digest(token), uid, Date.now() + ttl * 1000)
  cookie(req, res, token, ttl)
  return {
    uid,
    owner: uid,
    key: digest(token),
    temporary: sql('SELECT temporary FROM accounts WHERE uid=?').get(uid).temporary,
  }
}
export function previewAs(db, s, id) {
  if (s.owner !== 'admin' || !db.sample || !(id === 'admin' || db.people.some((p) => p.id === id)))
    throw new Issue('Nedostupna uloga.', 403)
  sql('UPDATE sessions SET acting=? WHERE key=?').run(id === 'admin' ? null : id, s.key)
  s.uid = id
}

transaction(() => {
  if (!sql('SELECT id FROM state').get()) {
    if (
      process.env.NODE_ENV === 'production' &&
      (demo || (process.env.SPL_INITIAL_PASSWORD || '').trim().length < 16)
    )
      throw new Error(
        'Produkcija zahtijeva praznu početnu bazu i jedinstvenu početnu lozinku od najmanje 16 znakova.',
      )
    persist(demo ? sample(today()) : emptyState())
    password('admin', process.env.SPL_INITIAL_PASSWORD || 'admin', true, true)
  }
  if (!sql('SELECT id FROM vapid').get()) {
    const { publicKey, privateKey } = webpush.generateVAPIDKeys()
    sql('INSERT INTO vapid VALUES(1,?,?)').run(publicKey, privateKey)
  }
})
const keys = sql('SELECT * FROM vapid WHERE id=1').get()
export const publicKey = keys.publicKey
webpush.setVapidDetails(
  process.env.SPL_PUSH_CONTACT || 'https://splprojects.hr/',
  keys.publicKey,
  keys.privateKey,
)
export const subscribed = (s) =>
  !!sql('SELECT endpoint FROM subscriptions WHERE uid=? AND session=?').get(s.uid, s.key)
export function subscribe(s, sub) {
  if (s.uid !== s.owner) throw new Issue('Prijavi se vlastitim računom za push obavijesti.')
  sql('DELETE FROM subscriptions WHERE session=?').run(s.key)
  if (!sub) return
  let url
  try {
    url = new URL(sub.endpoint)
  } catch {
    throw new Issue('Nepoznata push usluga.')
  }
  const allowed = [
    'fcm.googleapis.com',
    'updates.push.services.mozilla.com',
    'push.services.mozilla.com',
    'web.push.apple.com',
    'wns.windows.com',
  ]
  const ok = allowed.some((host) => url.hostname === host || url.hostname.endsWith('.' + host))
  if (
    !ok ||
    url.protocol !== 'https:' ||
    url.port ||
    url.username ||
    url.password ||
    url.hash ||
    url.href.length > 3000
  )
    throw new Issue('Nepodržana push usluga.')
  const row = { endpoint: url.href, keys: { auth: sub.keys?.auth, p256dh: sub.keys?.p256dh } }
  try {
    webpush.generateRequestDetails(row, 'test')
  } catch {
    throw new Issue('Neispravna pretplata.')
  }
  sql('INSERT OR REPLACE INTO subscriptions VALUES(?,?,?,?)').run(url.href, s.uid, JSON.stringify(row), s.key)
}
export async function publish(to, onlySession = null) {
  const targets = sql(
    'SELECT data,endpoint,session FROM subscriptions JOIN sessions ON session=key WHERE subscriptions.uid=? AND until>?',
  )
    .all(to, Date.now())
    .filter((row) => !onlySession || row.session === onlySession)
  const results = await Promise.allSettled(
    targets.map(async (row) => {
      try {
        await webpush.sendNotification(
          JSON.parse(row.data),
          JSON.stringify({ title: 'SPL Projects', body: 'Imaš novu obavijest. Otvori portal za detalje.' }),
          { TTL: 3600, timeout: 10000 },
        )
      } catch (e) {
        if ([404, 410].includes(e.statusCode))
          sql('DELETE FROM subscriptions WHERE endpoint=? AND session=?').run(row.endpoint, row.session)
        throw e
      }
    }),
  )
  return results.some((r) => r.status === 'fulfilled')
}
