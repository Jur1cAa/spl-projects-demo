import test from 'node:test'
import assert from 'node:assert/strict'
import { randomBytes, createECDH } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import webpush from 'web-push'

// Testovi i ogledni podaci nikad ne otvaraju produkcijsku bazu.
for (const key of ['DATABASE_URL', 'RENDER', 'RENDER_SERVICE_ID', 'SPL_PUSH_CONTACT', 'SPL_INITIAL_PASSWORD'])
  delete process.env[key]
process.env.NODE_ENV = 'test'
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
test('Privremena prijava, promjena lozinke i opoziv sesija', async () => {
  const db = await loadState()
  assert.equal(db.people.length, 0)
  const { req, res } = browser()
  await signIn(req, res, await authenticate(db, 'admin', 'admin'))
  assert.equal((await session(req)).temporary, 1)
  await assert.rejects(async () => await password('admin', 'admin'))
  await password('admin', 'Nova testna lozinka')
  assert.equal(await session(req), undefined)
  await assert.rejects(async () => await authenticate(db, 'admin', 'admin'))
  await signIn(req, res, await authenticate(db, 'admin', 'Nova testna lozinka'))
  assert.equal((await session(req)).temporary, 0)
  await assert.rejects(async () => await storage.previewAs(db, await session(req), 'admin'))
  await logout(req, res, await session(req))
  assert.equal(await session(req), null)
})
test('Datoteka i njezin zapis poništavaju se zajedno pri pogrešci', async () => {
  await assert.rejects(async () =>
    storage.transaction(async () => {
      const db = await loadState()
      db.files.push({ id: 'doc' })
      await storage.persist(db)
      await storage.putFile('doc', Buffer.from('abc'))
      throw new Error('test')
    }),
  )
  assert.equal((await loadState()).files.length, 0)
  assert.equal(await storage.getFile('doc'), undefined)
})
test('Web Push priprema šifriranu obavijest samo za primatelja i briše isteklu pretplatu', async (t) => {
  const { req, res } = browser()
  const s = await signIn(req, res, 'admin')
  const key = createECDH('prime256v1')
  const keys = {
    auth: randomBytes(16).toString('base64url'),
    p256dh: key.generateKeys().toString('base64url'),
  }
  await assert.rejects(async () => await subscribe(s, { endpoint: 'https://example.org/', keys }))
  const target = { endpoint: 'https://fcm.googleapis.com/fcm/send/test', keys }
  await subscribe(s, target)
  assert.equal(await subscribed(s), true)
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
  assert.equal(await subscribed(s), false)
  await subscribe(s, target)
  await logout(req, res, s)
  assert.equal(await subscribed(s), false)
})

test('Promjena lozinke s pogrešnom trenutnom lozinkom ne prekida sesiju', async () => {
  const uid = 'admin'
  const { req, res } = browser()
  await password(uid, 'Privremena-1448', true)
  await signIn(req, res, uid)
  await password(uid, 'Privremena-1448')
  assert.equal(await session(req), undefined)
  await password(uid, 'Osam1234')
  await password(uid, 'Osam1234')
  assert.equal(await authenticate(await loadState(), uid, 'Osam1234'), uid)
  await assert.rejects(() => password(uid, 'Kratka1'))
  await password(uid, 'Sljedeća-lozinka-1')
  await signIn(req, res, uid)
  await assert.rejects(
    async () => await authenticate(await loadState(), uid, 'kriva-trenutna', true),
    (e) => e.status === 400,
  )
  assert.equal((await session(req)).uid, uid)
  assert.equal((await session(req)).temporary, 0)
  await logout(req, res, await session(req))
})
