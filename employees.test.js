import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sample } from './sample.js'
import { change, view } from './model.js'
import { staffSummary } from './public/staff-hours.js'
import { initial, sources } from './finance.js'
import { contact } from './public/ui.js'
import { today, add } from './public/calendar.js'

const now = today()
const save = (db, uid, action, data) => change(db, uid, { revision: db.revision, action, ...data }, now)
const retire = (db, id, by = 'p2', replacement = 'none') =>
  save(db, by, 'retire', { id, confirm: 'yes', replacement })
const denied = (fn) => assert.throws(fn, (e) => e.status === 403)
test('E-pošta je neobavezan kontakt, bez prazne poveznice ili uvjeta jedinstvenosti', () => {
  const db = sample(now)
  const p = { name: 'Novi djelatnik', job: 'Monter', phone: '+385 00 000 000', role: 'worker' }
  save(db, 'p2', 'person', p)
  save(db, 'p2', 'person', { ...p, email: '  ' })
  assert.equal(db.people.at(-1).email, '')
  assert.doesNotMatch(contact(db.people.at(-1), true), /mailto:/)
  save(db, 'admin', 'person', { ...p, email: db.people[0].email })
  assert.throws(() => save(db, 'p2', 'person', { ...p, email: 'pogrešno' }))
})

test('Uklanjanje traži potvrdu i ovlast, čuva administratorski i vlastiti račun', () => {
  const db = sample(now)
  for (const by of ['p0', 'p1']) denied(() => retire(db, 'p3', by))
  denied(() => retire(db, 'p2'))
  denied(() => retire(db, 'admin'))
  denied(() => retire(db, 'admin', 'admin'))
  assert.throws(() => save(db, 'p2', 'retire', { id: 'p0' }))
  assert.throws(() => retire(db, 'p1', 'p2', 'p3'))
  assert.equal(db.people.length, 8)
  assert.equal(db.revision, 0)
  retire(db, 'p2', 'admin')
  assert.equal(db.people.length, 7)
})
test('Odlazak miče radnika iz ekipa i budućih rasporeda, a zbroj odrađenih sati ostaje isti', () => {
  const db = sample(now)
  db.shifts.find((r) => r.person === 'p0' && r.day === now).worked = 215
  db.pastWork.push({
    person: 'p0',
    day: now,
    site: 's1',
    worked: 75,
    start: '07:00',
    end: '08:15',
    prior: true,
  })
  const report = () =>
    staffSummary(
      { ...view(db, 'p2'), today: now },
      { reportPerson: 'p0', reportFrom: add(now, -45), reportTo: now },
    )
  const expected = report().total
  retire(db, 'p0')
  assert.equal(report().total, expected)
  assert.ok(report().list[0].p.former)
  assert.ok(db.sites.every((s) => !s.team.includes('p0')))
  assert.ok(!db.shifts.some((s) => s.person === 'p0' && s.day > now))
  assert.ok(!view(db, 'p1').schedulable.includes('p0'))
  assert.equal(view(db, 'p1').former[0].email, undefined)
  assert.deepEqual(view(db, 'p3').former, [])
  assert.throws(() => save(db, 'p1', 'assignDay', { person: 'p0', site: 's0', day: add(now, 1) }))
  assert.throws(() => save(db, 'p2', 'assignLeave', { person: 'p0', kind: 'Bolovanje', from: now, to: now }))
  assert.doesNotThrow(() => sources(initial(), db, 's0'))
  assert.throws(() => view(db, 'p0'))
})
test('Aktivna zaduženja prelaze zamjeni, a povijesni zapisi završenog gradilišta ostaju', () => {
  const db = sample(now)
  db.sites[0].others = ['p4']
  db.sites[2].others = ['p1']
  db.sites[1].closed = now
  retire(db, 'p1', 'admin', 'p4')
  assert.equal(db.sites[0].lead, 'p4')
  assert.deepEqual(db.sites[0].others, [])
  assert.deepEqual(db.sites[2].others, [])
  assert.equal(db.sites[1].lead, 'p1')
  assert.equal(db.vehicles[0].driver, 'p4')
  assert.ok(!db.shifts.some((r) => r.person === 'p1' && r.day >= now))
  assert.ok(view(db, 'p4').managed.includes('s0'))
})

test('Prijelaz postojeće baze, privatni nadimci, prijava i opoziv pristupa preko HTTP-a', async (t) => {
  const secret = () => randomBytes(20).toString('hex')
  const pass = secret()
  // Testovi i ogledni podaci nikad ne otvaraju produkcijsku bazu.
  for (const key of [
    'DATABASE_URL',
    'RENDER',
    'RENDER_SERVICE_ID',
    'SPL_PUSH_CONTACT',
    'SPL_INITIAL_PASSWORD',
  ])
    delete process.env[key]
  process.env.NODE_ENV = 'test'
  Object.assign(process.env, {
    HOST: '127.0.0.1',
    PORT: '0',
    SPL_DATA: mkdtempSync(join(tmpdir(), 'spl-nick-')),
    SPL_INITIAL_PASSWORD: secret(),
  })
  const { sql, persist, password, loadState } = await import('./storage.js')
  const db = sample(now)
  delete db.former
  db.sample = false
  await persist(db)
  for (const id of ['admin', 'p2', 'p1', 'p0']) await password(id, pass)
  const { server } = await import('./server.js')
  t.after(() => server.close())
  if (!server.listening) await once(server, 'listening')
  const url = 'http://127.0.0.1:' + server.address().port
  function browser() {
    let cookie = ''
    return async (data, status = 200, path = '/api') => {
      const r = await fetch(url + path, {
        method: data ? 'POST' : 'GET',
        headers: { cookie, 'content-type': 'application/json' },
        body: data ? JSON.stringify(data) : undefined,
      })
      if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]
      const value = await r.json()
      assert.equal(r.status, status, value.error)
      return value
    }
  }
  const login = (username) => ({ action: 'login', username, password: pass })
  const admin = browser(),
    director = browser(),
    worker = browser(),
    lead = browser(),
    other = browser()
  const post = async (b, action, data, code = 200) => {
    const state = await b()
    return b({ actor: state.me?.id, revision: state.revision, action, ...data }, code)
  }
  const edit = (b, p, nickname, code = 200) => post(b, 'person', { ...p, nickname }, code)
  await admin(login('admin'))
  await worker(login(db.people[0].email), 401)
  await edit(admin, db.people[2], 'uprava92')
  await director(login('UPRAVA92'))
  const original = await loadState()
  for (const alias of ['AdMiN', 'a@b.hr', 'ab', '', 'a b']) await edit(director, db.people[0], alias, 400)
  assert.deepEqual(await loadState(), original)
  const updated = await edit(director, { ...db.people[0], email: '' }, 'Žica-83')
  assert.equal(updated.loginNames.p0, 'Žica-83')
  await edit(admin, db.people[1], 'žICA-83', 400)
  await edit(admin, db.people[1], 'Tim.38')
  const mine = await worker(login(' žiCa-83 '))
  assert.equal(mine.nickname, 'Žica-83')
  assert.ok(!mine.loginNames)
  const theirs = await lead(login('Tim.38'))
  assert.ok(!JSON.stringify(theirs).includes('Žica-83'))
  assert.ok(!JSON.stringify(mine).includes('Tim.38'))
  assert.ok(!JSON.stringify(await loadState()).includes('Žica-83'))
  await edit(worker, db.people[0], 'Promjena', 403)
  await post(lead, 'access', { id: 'p0', nickname: 'Promjena', password: secret() }, 403)
  await post(worker, 'retire', { id: 'p1', confirm: 'yes' }, 403)
  await edit(director, { ...db.people[0], email: '' }, 'Radnik.9')
  assert.deepEqual(await worker(), { login: true })
  await worker(login('Žica-83'), 401)
  await worker(login('radnik.9'))
  await other(login('radnik.9'))
  const { saveFinance, loadFinance } = await import('./fin-store.js')
  await saveFinance(
    { uid: 'p2', owner: 'p2' },
    { actor: 'p2', version: (await loadFinance()).revision, action: 'grant', id: 'p1', access: 'read' },
  )
  await lead(null, 200, '/fin')
  await post(director, 'retire', { id: 'p1', confirm: 'yes', replacement: 'p2' })
  await lead(null, 401, '/fin')
  assert.ok(!(await loadFinance()).grants.some((g) => g.id === 'p1'))
  await sql('INSERT INTO subscriptions VALUES(?,?,?,?)').run('local-test', 'p0', '{}', 'missing')
  const removed = await post(admin, 'retire', { id: 'p0', confirm: 'yes' })
  assert.ok(!removed.loginNames.p0)
  assert.ok(!removed.accounts.includes('p0'))
  assert.equal((await sql('SELECT count(*) n FROM subscriptions WHERE uid=?').get('p0')).n, 0)
  for (const b of [worker, other]) {
    assert.deepEqual(await b(), { login: true })
    await b(null, 401, '/sync')
  }
  await worker(login('radnik.9'), 401)
  await post(director, 'access', { id: 'p0', password: secret(), nickname: 'ponovno' }, 403)
})
