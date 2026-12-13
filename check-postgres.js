// Isključivo na odvojenom lokalnom testnom poslužitelju. Nikad ne koristi DATABASE_URL roditelja.
import { strict as assert } from 'node:assert'
import { spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { randomBytes, createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync, backup } from 'node:sqlite'
import { pgPool, pgTransaction } from './postgres.js'
import { terms } from './public/money.js'
import { today } from './public/calendar.js'
const test = process.env.SPL_TEST_DATABASE_URL
if (!test || !['localhost', '127.0.0.1', '[::1]'].includes(new URL(test).hostname))
  throw Error(
    'SPL_TEST_DATABASE_URL mora biti veza s lokalnim testnim PostgreSQL poslužiteljem koji dopušta CREATE DATABASE.',
  )
const owner = pgPool(test)
const secret = () => randomBytes(20).toString('hex')
const hash = (b) => createHash('sha256').update(b).digest('hex')
const folder = () => mkdtempSync(join(tmpdir(), 'spl-pg-'))
const legacy = folder()
const source = join(legacy, 'portal.sqlite')
const adminPass = secret(),
  directorPass = secret(),
  temporary = secret()
const base = {
  PATH: process.env.PATH,
  HOME: process.env.HOME,
  HOST: '127.0.0.1',
  PORT: '0',
  NODE_ENV: 'production',
  RENDER: 'true',
}
const children = new Set()
async function fresh() {
  const name = 'spl_qa_' + randomBytes(5).toString('hex')
  await owner.query('CREATE DATABASE ' + name)
  const url = new URL(test)
  url.pathname = '/' + name
  console.log('Izolirana testna baza', name)
  return url.href
}
const invoke = (args, env, ok = true) => {
  const result = spawnSync(process.execPath, args, {
    env: { ...base, ...env },
    encoding: 'utf8',
    timeout: 30000,
  })
  assert.equal(result.error, undefined)
  assert.equal(result.status === 0, ok, result.stderr)
  assert(!result.stderr.includes(new URL(test).password))
  return result.stderr + result.stdout
}
async function start(opts) {
  const dir = opts.SPL_DATA || folder()
  const child = spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `
 import {once} from 'node:events'
 const {server}=await import('./server.js')
 if(!server.listening)await once(server,'listening')
 console.log('PORT='+server.address().port)
 `,
    ],
    { env: { ...base, SPL_DATA: dir, ...opts } },
  )
  children.add(child)
  let output = ''
  child.stderr.on('data', (x) => (output += x))
  const match = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('Isteklo pokretanje.')), 30000)
    child.once('exit', () => {
      clearTimeout(timer)
      reject(Error(output))
    })
    child.stdout.on('data', (b) => {
      output += b
      const m = output.match(/PORT=(\d+)/)
      if (m) {
        clearTimeout(timer)
        resolve(m)
      }
    })
  })
  const url = 'http://127.0.0.1:' + match[1]
  assert((await fetch(url + '/livez')).ok)
  assert((await fetch(url + '/healthz')).ok)
  if (opts.DATABASE_URL && !opts.SPL_DATA) assert(!existsSync(join(dir, 'portal.sqlite')))
  return {
    url,
    stop: async () => {
      const p = once(child, 'exit')
      child.kill()
      await p
      children.delete(child)
    },
  }
}
let portal
function browser() {
  let cookie = ''
  const request = async (
    path = '/api',
    data = null,
    headers = {},
    status = 200,
    binary = false,
    host = portal.url,
  ) => {
    const r = await fetch(host + path, {
      method: data ? 'POST' : 'GET',
      headers: { cookie, 'content-type': 'application/json', ...headers },
      body: data ? (Buffer.isBuffer(data) ? data : JSON.stringify(data)) : undefined,
    })
    if (r.headers.has('set-cookie')) cookie = r.headers.get('set-cookie').split(';')[0]
    if (status !== r.status) throw Error(path + ' ' + r.status + ' ' + (await r.json()).error)
    return binary ? Buffer.from(await r.arrayBuffer()) : r.json()
  }
  const post = async (action, values = {}) => {
    const state = await request()
    return request('/api', { action, actor: state.me?.id, revision: state.revision, ...values })
  }
  const fin = async (action, values = {}) => {
    const { revision } = await request('/fin')
    return request('/fin', { actor: (await request()).me.id, action, version: revision, ...values })
  }
  const login = (username, password) => request('/api', { action: 'login', username, password })
  const activate = async (username, pass) => {
    const { temporaryId } = await login(username, temporary)
    assert(temporaryId)
    return post('password', { actor: temporaryId, password: pass })
  }
  return { request, post, fin, activate, login }
}
const admin = browser(),
  director = browser(),
  person = (role, nickname) => ({
    name: 'Test ' + nickname,
    role,
    nickname,
    job: 'Provjera',
    phone: '+385 00 000000',
  })
const photo = readFileSync('public/icons/icon-192.png')
const logo = readFileSync('public/spl.png')
const file = Buffer.concat([Buffer.from('%PDF-1.7\n'), randomBytes(8192), Buffer.from('\n%%EOF\n')])
try {
  const dsn = await fresh(),
    env = { DATABASE_URL: dsn }
  const missing = folder()
  for (const overrides of [{ SPL_STORAGE: 'sqlite' }, { DATABASE_URL: 'nije-url' }, env]) {
    invoke(
      ['--input-type=module', '-e', 'await import("./storage.js")'],
      { ...overrides, SPL_DATA: missing },
      false,
    )
    assert(!existsSync(join(missing, 'portal.sqlite')))
  }
  console.log('Odbijena prazna i pogrešna konfiguracija bez pisanja lokalne baze.')
  portal = await start({
    SPL_DATA: legacy,
    RENDER: '',
    SPL_STORAGE: 'sqlite',
    SPL_INITIAL_PASSWORD: temporary,
  })
  const key = (await admin.activate('admin', adminPass)).publicKey
  const dir = (await admin.post('person', person('director', 'testdirektor'))).people[0].id
  await admin.post('access', { id: dir, password: temporary })
  await director.activate('testdirektor', directorPass)
  const worker = (await director.post('person', person('worker', 'radnik1'))).people.find(
    (p) => p.role === 'worker',
  ).id
  const site = (
    await director.post('site', {
      lead: dir,
      team: [worker],
      name: 'Test Zagreb',
      address: 'Ulica provjere 1',
      phase: 'Radovi',
    })
  ).sites[0].id
  const upload = async (kind, name, data) =>
    (
      await director.request('/upload', data, {
        'x-kind': kind,
        'x-site': site,
        'x-filename': name,
        'x-actor': dir,
      })
    ).files.find((f) => f.name === name).id
  const pdf = await upload('document', 'test.pdf', file)
  const image = await upload('photo', 'test.png', photo)
  const uploadLogo = async () =>
    (
      await director.request('/fin/upload', logo, {
        'x-actor': dir,
        'x-key': 'logo',
        'x-filename': 'logo.png',
        'x-version': String((await director.request('/fin')).revision),
      })
    ).settings.logo
  const logoId = await uploadLogo()
  const partnerId = (await director.fin('partner', { name: 'Test kupac', role: 'Klijent' })).result.id
  const date = today()
  const offer = () =>
    director.fin('offer', {
      kind: 'offer',
      date,
      due: date,
      delivery: date,
      partnerId,
      time: '13:10',
      method: terms[0],
      operator: 'Test',
      rows: [{ name: 'Ispitivanje', qty: '1', unit: 'h', tax: '25', price: '35', kpd: '43.21.00' }],
    })
  const issued = (await offer()).result.id
  const revision = (await director.request()).revision
  await portal.stop()
  const checksum = hash(readFileSync(source))
  const bad = join(folder(), 'bad.sqlite')
  const sqlite = new DatabaseSync(source, { readOnly: true })
  await backup(sqlite, bad)
  sqlite.close()
  const broken = new DatabaseSync(bad)
  broken.prepare('DELETE FROM uploads WHERE id=?').run(pdf)
  broken.close()
  assert.match(invoke(['migrate.js', bad], env, false), /Nedostaje privitak/)
  invoke(['migrate.js', source], env)
  assert.match(invoke(['migrate.js', source], env, false), /ništa nije prepisano/)
  assert.equal(checksum, hash(readFileSync(source)))
  console.log('Provjeren prijenos, prekid nepotpunog uvoza, zaštita od ponavljanja i SHA-256 izvora.')
  const check = async (path, data) => {
    const saved = await director.request(path, null, {}, 200, true)
    assert.equal(hash(saved), hash(data))
  }
  const verify = async () => {
    const state = await director.request()
    assert.equal(state.publicKey, key)
    assert(state.people.some((p) => p.id === worker))
    assert.equal(state.sites[0].id, site)
    assert.equal(state.loginNames[worker], 'radnik1')
    await check('/file/' + pdf, file)
    await check('/file/' + image, photo)
    await check('/fin/file/' + logoId, logo)
    assert((await director.request('/fin')).docs.some((d) => d.id === issued))
    await browser().request('/file/' + pdf, null, {}, 401)
    await browser().request('/fin/file/' + logoId, null, {}, 401)
    assert.equal((await browser().login('testdirektor', directorPass)).me.id, dir)
  }
  portal = await start(env)
  await verify()
  assert.equal((await director.request()).revision, revision)
  await director.post('access', { id: worker, password: temporary })
  const employee = browser()
  await employee.activate('radnik1', temporary)
  const diaryEntry = (
    await director.post('diary', {
      site,
      day: date,
      description: 'Novi unos',
      rows: [{ name: 'Kabel', unit: 'm', amount: '100', type: 'material' }],
    })
  ).diary[0]
  assert.deepEqual((await employee.request()).diary, [])
  await assert.rejects(
    employee.post('diary', { day: date, site, description: 'Nedopušteni unos', rows: [] }),
    /403/,
  )
  const newer = await upload('document', 'novi.pdf', file)
  const newLogo = await uploadLogo()
  const offer2 = (await offer()).result.id
  const extra = (await offer()).result.id
  const uploaded = await director.request('/fin/upload', file, {
    'x-actor': dir,
    'x-key': 'doc',
    'x-target': extra,
    'x-filename': 'prilog.pdf',
    'x-version': String((await director.request('/fin')).revision),
  })
  const att = uploaded.attachments.find((x) => x.target === extra).id
  await check('/fin/file/' + att, file)
  await director.fin('removeOffers', { ids: [extra] })
  await director.request('/fin/file/' + att, null, {}, 404)
  const output = await director.request(
    '/fin/export',
    { action: 'export', actor: dir, format: 'html', ids: [offer2] },
    {},
    200,
    true,
  )
  assert(output.toString().includes(logo.toString('base64')))
  const record = await director.fin('record', {
    name: 'Test račun',
    direction: 'out',
    amount: '129,90',
    date,
    due: date,
  })
  const other = await start(env)
  const ver = (await director.request()).revision
  const race = (host, n) =>
    director.request(
      '/api',
      { ...person('worker', 'istodobno' + n), actor: dir, revision: ver, action: 'person' },
      {},
      200,
      false,
      host,
    )
  const results = await Promise.allSettled([race(portal.url, 1), race(other.url, 2)])
  assert.equal(results.filter((x) => x.status === 'fulfilled').length, 1)
  assert.match(results.find((x) => x.status === 'rejected').reason.message, /409/)
  await other.stop()
  await portal.stop()
  const store = pgPool(dsn)
  try {
    assert.equal(
      (await store.query('SELECT 1 FROM spl_projects.fin_issued WHERE doc=$1', [extra])).rowCount,
      1,
    )
    assert.equal((await store.query('SELECT 1 FROM spl_projects.fin_blobs WHERE id=$1', [att])).rowCount, 0)
    for (const table of ['fin_issued', 'fin_log']) {
      await assert.rejects(store.query('DELETE FROM spl_projects.' + table + ' WHERE false'), /Zaštićeni/)
    }
    await assert.rejects(
      pgTransaction(store, async (c) => {
        await c.query('INSERT INTO spl_projects.uploads(id,content) VALUES($1,$2)', ['rollback', file])
        throw Error('provjera rollback')
      }),
      /provjera rollback/,
    )
    assert.equal((await store.query("SELECT 1 FROM spl_projects.uploads WHERE id='rollback'")).rowCount, 0)
  } finally {
    await store.end()
  }
  console.log('Provjerena konkurencija dviju instanci i zapis novih dokumenata u PostgreSQL.')
  portal = await start({ ...env, SPL_INITIAL_PASSWORD: secret(), SPL_INIT_EMPTY: '1' })
  await verify()
  await check('/file/' + newer, file)
  await check('/fin/file/' + newLogo, logo)
  const f = await director.request('/fin')
  assert(!f.docs.some((d) => d.id === extra))
  assert.match((await offer()).result.number, /^P-4\//)
  assert.deepEqual((await director.request()).diary[0], diaryEntry)
  assert.deepEqual((await admin.request()).diary[0], diaryEntry)
  assert.deepEqual((await employee.request()).diary, [])
  await assert.rejects(employee.post('removeDiary', { id: diaryEntry.id }), /403/)
  await admin.post('removeDiary', { id: diaryEntry.id })
  assert(f.docs.some((d) => d.id === offer2))
  assert(f.entries.some((r) => r.id === record.result.id))
  assert.equal((await director.request()).people.length, 3)
  assert.equal((await browser().login('admin', adminPass)).me.id, 'admin')
  await portal.stop()
  console.log(
    'Nakon restarta očuvani zaposlenici, prijave, gradilište, ponude, račun, ključevi i identičan sadržaj svih privitaka.',
  )
  portal = await start(env)
  assert.equal((await director.request()).diary.length, 0)
  await portal.stop()
  console.log(
    'Provjeren dnevnik nakon restarta, brisanje zapisa i privitka te očuvanje izvornika i numeracije ponuda.',
  )
  const clean = { DATABASE_URL: await fresh() }
  portal = await start({ ...clean, SPL_INIT_EMPTY: '1', SPL_INITIAL_PASSWORD: temporary })
  const freshAdmin = browser()
  await freshAdmin.activate('admin', adminPass)
  await freshAdmin.post('person', person('worker', 'testnovi'))
  await portal.stop()
  portal = await start(clean)
  assert.equal((await freshAdmin.request()).people.length, 1)
  await portal.stop()
  const automatic = { DATABASE_URL: await fresh(), SPL_DATA: legacy }
  portal = await start(automatic)
  await verify()
  await portal.stop()
  assert.equal(checksum, hash(readFileSync(source)))
  console.log('Provjereni i prva instalacija i automatski prijenos s trajnog diska.')
} finally {
  for (const p of children) p.kill()
  await owner.end()
}
