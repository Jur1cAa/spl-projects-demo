import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, createECDH } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import webpush from 'web-push'

process.env.SPL_DATA = mkdtempSync(join(tmpdir(), 'spl-tests-'))
process.env.SPL_INITIAL_PASSWORD = 'admin'
const storage = await import('./storage.js')
const { authenticate, loadState, password, session, signIn, subscribe, subscribed, publish, logout } = storage
function browser() {
  const req = { headers: {}, socket: {} }
  const res = {
    setHeader(name, value) {
      if (name === 'Set-Cookie') req.headers.cookie = value.split(';')[0]
    },
  }
  return { req, res }
}
test('Privremena prijava, promjena lozinke i opoziv sesija', () => {
  const db = loadState()
  assert.equal(db.people.length, 0)
  const { req, res } = browser()
  signIn(req, res, authenticate(db, 'admin', 'admin'))
  assert.equal(session(req).temporary, 1)
  assert.throws(() => password('admin', 'admin'))
  password('admin', 'Nova testna lozinka')
  assert.equal(session(req), undefined)
  assert.throws(() => authenticate(db, 'admin', 'admin'))
  signIn(req, res, authenticate(db, 'admin', 'Nova testna lozinka'))
  assert.equal(session(req).temporary, 0)
  assert.throws(() => storage.previewAs(db, session(req), 'admin'))
  logout(req, res, session(req))
  assert.equal(session(req), null)
})
test('Datoteka i njezin zapis poništavaju se zajedno pri pogrešci', () => {
  assert.throws(() =>
    storage.transaction(() => {
      const db = loadState()
      db.files.push({ id: 'doc' })
      storage.persist(db)
      storage.putFile('doc', Buffer.from('abc'))
      throw new Error('test')
    }),
  )
  assert.equal(loadState().files.length, 0)
  assert.equal(storage.getFile('doc'), undefined)
})
test('Web Push priprema šifriranu obavijest samo za primatelja i briše isteklu pretplatu', async (t) => {
  const { req, res } = browser()
  const s = signIn(req, res, 'admin')
  const key = createECDH('prime256v1')
  const keys = {
    auth: randomBytes(16).toString('base64url'),
    p256dh: key.generateKeys().toString('base64url'),
  }
  assert.throws(() => subscribe(s, { endpoint: 'https://example.org/', keys }))
  const target = { endpoint: 'https://fcm.googleapis.com/fcm/send/test', keys }
  subscribe(s, target)
  assert.equal(subscribed(s), true)
  // Provjera do granice transporta. Test ne kontaktira vanjske push poslužitelje.
  const send = t.mock.method(webpush, 'sendNotification', async (sub, text, config) => {
    const message = webpush.generateRequestDetails(sub, text, config)
    assert.equal(message.endpoint, target.endpoint)
    assert.match(message.headers.Authorization, /^vapid /)
    assert.equal(message.headers['Content-Encoding'], 'aes128gcm')
    assert.ok(message.body.length > text.length)
    return { statusCode: 201 }
  })
  assert.equal(await publish('p0'), false)
  assert.equal(send.mock.callCount(), 0)
  assert.equal(await publish('admin', 'neka-druga-sesija'), false)
  assert.equal(send.mock.callCount(), 0)
  assert.equal(await publish('admin', s.key), true)
  assert.equal(send.mock.callCount(), 1)
  send.mock.mockImplementation(async () => {
    throw Object.assign(new Error('Isteklo'), { statusCode: 410 })
  })
  assert.equal(await publish('admin'), false)
  assert.equal(subscribed(s), false)
  subscribe(s, target)
  logout(req, res, s)
  assert.equal(subscribed(s), false)
})

test('Promjena lozinke s pogrešnom trenutnom lozinkom ne prekida sesiju', () => {
  const uid = 'admin'
  const { req, res } = browser()
  password(uid, 'Privremena-1448', true)
  signIn(req, res, uid)
  assert.throws(() => password(uid, 'Privremena-1448'), /razlikovati/)
  password(uid, 'Sljedeća-lozinka-1')
  signIn(req, res, uid)
  assert.throws(
    () => authenticate(loadState(), uid, 'kriva-trenutna', true),
    (e) => e.status === 400,
  )
  assert.equal(session(req).uid, uid)
  assert.equal(session(req).temporary, 0)
  logout(req, res, session(req))
})
