import { demo, postgres, sql, transaction, localSource } from './database.js'
import { provision, SetupError, setupMessage } from './postgres.js'
export { sql, transaction }
import { randomBytes, createHash, scryptSync, timingSafeEqual } from 'node:crypto'
import webpush from 'web-push'
import { Issue, emptyState } from './model.js'
import { sample } from './sample.js'
import { today } from './public/calendar.js'
export const loadState = async () =>
  JSON.parse((await sql('SELECT body FROM spl_projects.state WHERE id=1').get()).body)
export const persist = (db) =>
  sql('INSERT INTO spl_projects.state VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body').run(
    JSON.stringify(db),
  )
export const putFile = (id, blob) => sql('INSERT INTO spl_projects.uploads VALUES(?,?)').run(id, blob)
export const getFile = async (id) =>
  (await sql('SELECT content FROM spl_projects.uploads WHERE id=?').get(id))?.content
export const removeFile = (id) => sql('DELETE FROM spl_projects.uploads WHERE id=?').run(id)
export const accountList = async () =>
  (await sql('SELECT uid FROM spl_projects.accounts').all()).map((row) => row.uid)
const digest = (token) => createHash('sha256').update(token).digest('hex')
const random = () => randomBytes(32).toString('hex')
const ttl = 7 * 86400
export async function revoke(uid) {
  await sql('DELETE FROM spl_projects.subscriptions WHERE uid=?').run(uid)
  await sql('DELETE FROM spl_projects.sessions WHERE uid=? OR acting=?').run(uid, uid)
}
export async function disable(uid) {
  await revoke(uid)
  await sql('DELETE FROM spl_projects.accounts WHERE uid=?').run(uid)
}
export async function password(uid, pass, temporary = false, bootstrap = false) {
  if (typeof pass !== 'string' || (!bootstrap && pass.trim().length < 10) || pass.length > 128)
    throw new Issue('Lozinka mora imati od 10 do 128 znakova.')
  if (!temporary) {
    const old = await sql('SELECT salt,hash FROM spl_projects.accounts WHERE uid=?').get(uid)
    if (old && timingSafeEqual(scryptSync(pass, old.salt, 64), old.hash))
      throw new Issue('Nova lozinka mora se razlikovati od prethodne.')
  }
  const salt = random()
  await sql(
    'INSERT INTO spl_projects.accounts VALUES(?,?,?,?) ON CONFLICT(uid) DO UPDATE SET salt=excluded.salt,hash=excluded.hash,temporary=excluded.temporary',
  ).run(uid, salt, scryptSync(pass, salt, 64), Number(temporary))
  await revoke(uid)
}
// Podaci za prijavu ne pripadaju imeniku ni zajedničkom JSON-u portala.
const fold = (value) =>
  String(value ?? '')
    .normalize('NFKC')
    .trim()
    .toLowerCase()
export const nickname = async (uid) =>
  uid === 'admin'
    ? 'admin'
    : (await sql('SELECT label FROM spl_projects.nicknames WHERE uid=?').get(uid))?.label || ''
export const nicknameList = async () =>
  Object.fromEntries(
    (await sql('SELECT uid,label FROM spl_projects.nicknames').all()).map((row) => [row.uid, row.label]),
  )
export const forgetNickname = (uid) => sql('DELETE FROM spl_projects.nicknames WHERE uid=?').run(uid)
export async function setNickname(uid, value) {
  const label = typeof value === 'string' ? value.normalize('NFKC').trim() : ''
  const folded = fold(label)
  if (uid === 'admin' || folded === 'admin' || !/^[\p{L}\p{Nd}][\p{L}\p{Nd}_.-]{2,31}$/u.test(label))
    throw new Issue(
      'Odaberi nadimak od 3 do 32 znaka. Započni slovom ili brojkom. Dopušteni su i točka, crtica i donja crta. Nadimak admin je rezerviran.',
    )
  if (await sql('SELECT uid FROM spl_projects.nicknames WHERE folded=? AND uid<>?').get(folded, uid))
    throw new Issue('Nadimak nije dostupan. Odaberi drugi.')
  await sql(
    'INSERT INTO spl_projects.nicknames VALUES(?,?,?) ON CONFLICT(uid) DO UPDATE SET label=excluded.label,folded=excluded.folded',
  ).run(uid, label, folded)
}
const failures = new Map()
async function verify(uid, pass, changingPassword = false) {
  const key = uid || 'unknown'
  const attempts = (failures.get(key) || []).filter((ts) => ts > Date.now() - 60000)
  if (attempts.length >= 8) throw new Issue('Previše pokušaja. Pokušaj za minutu.', 429)
  const acc = uid && (await sql('SELECT * FROM spl_projects.accounts WHERE uid=?').get(uid))
  const hash = scryptSync(typeof pass === 'string' ? pass.slice(0, 128) : '', acc?.salt || 'invalid', 64)
  if (!acc || typeof pass !== 'string' || pass.length > 128 || !timingSafeEqual(hash, acc.hash)) {
    failures.set(key, [...attempts, Date.now()])
    if (changingPassword) throw new Issue('Trenutna lozinka nije ispravna.')
    throw new Issue('Provjeri nadimak i lozinku.', 401)
  }
  failures.delete(key)
  return uid
}
export async function authenticate(db, username, pass, changingPassword = false) {
  const name = typeof username === 'string' ? fold(username) : ''
  const uid =
    name === 'admin'
      ? 'admin'
      : (await sql('SELECT uid FROM spl_projects.nicknames WHERE folded=?').get(name))?.uid
  return verify(uid === 'admin' || db.people.some((p) => p.id === uid) ? uid : null, pass, changingPassword)
}
export async function verifyCurrent(uid, pass) {
  return verify(uid, pass, true)
}
export async function session(req) {
  const token = req.headers.cookie?.match(/(?:^|; *)splSession=([a-f0-9]{64})(?:;|$)/)?.[1]
  if (!token) return null
  return sql(
    'SELECT key,sessions.uid AS owner,coalesce(acting,sessions.uid) AS uid,temporary FROM spl_projects.sessions JOIN spl_projects.accounts ON sessions.uid=accounts.uid WHERE key=? AND until>?',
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
export async function logout(req, res, s) {
  if (s) {
    await sql('DELETE FROM spl_projects.sessions WHERE key=?').run(s.key)
    await sql('DELETE FROM spl_projects.subscriptions WHERE session=?').run(s.key)
  }
  cookie(req, res, '', 0)
}
export async function signIn(req, res, uid) {
  const token = random()
  await sql('DELETE FROM spl_projects.sessions WHERE until<?').run(Date.now())
  await sql(
    'DELETE FROM spl_projects.subscriptions WHERE session NOT IN (SELECT key FROM spl_projects.sessions)',
  ).run()
  await sql('INSERT INTO spl_projects.sessions VALUES (?,?,?,NULL)').run(
    digest(token),
    uid,
    Date.now() + ttl * 1000,
  )
  cookie(req, res, token, ttl)
  return {
    uid,
    owner: uid,
    key: digest(token),
    temporary: (await sql('SELECT temporary FROM spl_projects.accounts WHERE uid=?').get(uid)).temporary,
  }
}
export async function previewAs(db, s, id) {
  if (s.owner !== 'admin' || !db.sample || !(id === 'admin' || db.people.some((p) => p.id === id)))
    throw new Issue('Nedostupna uloga.', 403)
  await sql('UPDATE spl_projects.sessions SET acting=? WHERE key=?').run(id === 'admin' ? null : id, s.key)
  s.uid = id
}

async function initialize() {
  if (!(await sql('SELECT id FROM spl_projects.state').get())) {
    if (
      (postgres || process.env.NODE_ENV === 'production') &&
      (demo ||
        (process.env.SPL_INITIAL_PASSWORD || '').trim().length < 16 ||
        process.env.SPL_INITIAL_PASSWORD.length > 128)
    )
      throw new SetupError('Početna SPL_INITIAL_PASSWORD mora imati između 16 i 128 znakova.')
    await persist(demo ? sample(today()) : emptyState())
    await password('admin', process.env.SPL_INITIAL_PASSWORD || 'admin', true, true)
  }
  if (!(await sql('SELECT id FROM spl_projects.vapid').get())) {
    const { publicKey, privateKey } = webpush.generateVAPIDKeys()
    await sql('INSERT INTO spl_projects.vapid VALUES(1,?,?)').run(publicKey, privateKey)
  }
}
try {
  await transaction(async (client) => {
    if (!postgres) return initialize()
    const { origin } = await provision(client, {
      findSource: localSource,
      allowEmpty: process.env.SPL_INIT_EMPTY === '1',
      initialize,
    })
    return origin
  }).then((origin) => {
    console.log(
      postgres
        ? 'Pohrana PostgreSQL · ' +
            { existing: 'postojeća baza', sqlite: 'prenesena SQLite baza', empty: 'prva instalacija' }[origin]
        : 'Pohrana SQLite',
    )
  })
} catch (e) {
  if (!postgres) throw e
  throw new Error(setupMessage(e))
}
export async function health() {
  return !!(await sql('SELECT id FROM spl_projects.state WHERE id=1').get())
}
const keys = await sql('SELECT * FROM spl_projects.vapid WHERE id=1')
  .get()
  .catch((e) => {
    throw new Error(postgres ? setupMessage(e) : 'Nedostupni ključevi za obavijesti.')
  })
export const publicKey = keys.publicKey
webpush.setVapidDetails(
  process.env.SPL_PUSH_CONTACT || 'https://splprojects.hr/',
  keys.publicKey,
  keys.privateKey,
)
export const subscribed = async (s) =>
  !!(await sql('SELECT endpoint FROM spl_projects.subscriptions WHERE uid=? AND session=?').get(s.uid, s.key))
export async function subscribe(s, sub) {
  if (s.uid !== s.owner) throw new Issue('Prijavi se vlastitim računom za push obavijesti.')
  await sql('DELETE FROM spl_projects.subscriptions WHERE session=?').run(s.key)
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
  await sql(
    'INSERT INTO spl_projects.subscriptions VALUES(?,?,?,?) ON CONFLICT(endpoint) DO UPDATE SET uid=excluded.uid,data=excluded.data,session=excluded.session',
  ).run(url.href, s.uid, JSON.stringify(row), s.key)
}
export async function publish(to, onlySession = null) {
  const targets = (
    await sql(
      'SELECT data,endpoint,session FROM spl_projects.subscriptions JOIN spl_projects.sessions ON session=key WHERE subscriptions.uid=? AND until>?',
    ).all(to, Date.now())
  ).filter((row) => !onlySession || row.session === onlySession)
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
          await sql('DELETE FROM spl_projects.subscriptions WHERE endpoint=? AND session=?').run(
            row.endpoint,
            row.session,
          )
        throw e
      }
    }),
  )
  return results.some((r) => r.status === 'fulfilled')
}
