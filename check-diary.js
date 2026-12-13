// Izdvojena provjera sučelja bez pristupa korisničkoj bazi ili vanjskim uslugama.
import assert from 'node:assert/strict'
import { chromium } from 'playwright-core'
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { today, add } from './public/calendar.js'
import { terms } from './public/money.js'
for (const k of ['DATABASE_URL', 'RENDER', 'RENDER_SERVICE_ID', 'SPL_PUSH_CONTACT']) delete process.env[k]
const pass = randomBytes(4).toString('hex')
const dir = mkdtempSync(join(tmpdir(), 'spl-dnevnik-'))
Object.assign(process.env, {
  HOST: '127.0.0.1',
  NODE_ENV: 'test',
  PORT: '0',
  SPL_DATA: dir,
  SPL_INITIAL_PASSWORD: randomBytes(20).toString('hex'),
})
process.argv.push('--sample')
const { password, setNickname, loadState, persist } = await import('./storage.js')
await password('admin', pass)
const initial = await loadState()
initial.sites[1].others = ['p4']
initial.diary = [
  {
    id: 'old',
    site: 's0',
    day: today(),
    author: 'p0',
    stamp: new Date().toISOString(),
    description: 'Sačuvani unos radnika',
    rows: [],
  },
]
initial.alerts.push({
  id: 'stara',
  to: 'p1',
  text: 'Tuđi dnevnik',
  page: 'sites',
  site: 's0',
  tab: 'diary',
  entryId: 'old',
  stamp: new Date().toISOString(),
  read: false,
})
await persist(initial)
for (const id of ['p0', 'p1', 'p2', 'p4']) {
  await password(id, pass, id === 'p0')
  await setNickname(id, 'proba' + id)
}
const { server } = await import('./server.js')
if (!server.listening) await once(server, 'listening')
const host = 'http://127.0.0.1:' + server.address().port
const errors = []
const day = today()
const browser = await chromium.launch({ executablePath: process.env.SPL_CHROMIUM || '/usr/bin/chromium' })
console.log('Rezultati', dir)
let page
const $ = (s) => page.locator(s).first()
const act = (name, val) => $('[data-do="' + name + '"]' + (val ? '[data-val="' + val + '"]' : '')).click()
const nav = (key) => act('nav', key)
const tab = (key) => act('siteTab', key)
const field = (n) => $('dialog[open] [name="' + n + '"]')
const press = async () => {
  await $('dialog[open] form button[type=submit]').click()
  try {
    await page.waitForSelector('dialog[open]', { state: 'hidden', timeout: 3000 })
  } catch (e) {
    throw Error(await $('dialog[open]').innerText(), { cause: e })
  }
}
const shot = async (n) => {
  const widths = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth])
  assert(widths[0] <= widths[1], n + ' ' + widths)
  await page.screenshot({ path: join(dir, n + '.png'), fullPage: true })
}
const api = async (path = '/api') => (await page.request.get(host + path)).json()
async function login(id, width = 382) {
  page = await browser.newPage({ viewport: { width, height: 844 }, locale: 'hr-HR' })
  page.setDefaultTimeout(4000)
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(host)
  await $('[name=username]').fill(id === 'admin' ? 'admin' : 'proba' + id)
  await $('[name=password]').fill(pass)
  await $('form [type=submit]').click()
  if (id === 'p0') {
    await $('[name=repeat]').fill(pass)
    await $('[name=password]').fill(pass)
    await $('form [type=submit]').click()
  }
  await page.waitForSelector('nav')
  assert.equal((await api()).me.id, id)
}
const fin = async (action, values) => {
  const state = await api('/fin')
  const res = await page.request.post(host + '/fin', {
    data: { actor: 'p2', version: state.revision, action, ...values },
  })
  const data = await res.json()
  assert(res.ok(), data.error)
  return data.result.id
}
const fc = async (a, id) => {
  await $('button[data-f="' + a + '"]' + (id ? '[data-id="' + id + '"]' : '') + ':visible').click()
  await page.waitForSelector('#fin:not([aria-busy])')
}
async function denied(action, fields) {
  const state = await api()
  const res = await page.request.post(host + '/api', {
    data: { action, actor: state.me.id, revision: state.revision, ...fields },
  })
  assert.equal(res.status(), 403)
}
async function openDiaries() {
  await act('accounts')
  await nav('diary')
}
try {
  await login('p0')
  await shot('radnik')
  assert.equal(await page.locator('[data-val=diary]').count(), 0)
  await act('details', day)
  assert.equal(await page.locator('[data-do=openDiary]').count(), 0)
  await act('close')
  await act('accounts')
  assert.equal(await page.locator('[data-val=diary]').count(), 0)
  await act('close')
  assert.deepEqual((await api()).diary, [])
  assert.deepEqual((await api()).diarySites, [])
  const fields = { day, site: 's0', description: 'Pokušaj izmjene', rows: [] }
  await denied('diary', fields)
  await denied('diary', { ...fields, id: 'old' })
  await denied('removeDiary', { id: 'old' })
  await nav('requests')
  await act('request', 'leave')
  await press()
  await act('removeRequest')
  await press()
  assert.equal((await api()).requests.length, 0)
  console.log(
    'Radnik · nema pristupa dnevniku ni preko API-ja, prijava s osam znakova, ista lozinka i zahtjev',
  )
  await login('p1')
  assert(!(await api()).alerts.some((a) => a.id === 'stara'))
  await act('accounts')
  await nav('diary')
  await act('diary')
  await field('site').selectOption('s0')
  await field('description').fill('Razvedene su instalacije u prizemlju. U hodniku su postavljene kutije.')
  for (const [kind, name, q] of [
    ['work', 'Štemanje kutija', '20'],
    ['work', 'Gipsanje kutija', '20'],
    ['material', 'Kabel 3 × 2,5', '100'],
  ]) {
    await act('addDiaryRow', kind)
    await page.locator('#diaryRows [name=item]').last().fill(name)
    await page.locator('#diaryRows [name=amount]').last().fill(q)
  }
  await shot('obrazac')
  await press()
  assert.match(await $('.diary-card').innerText(), /100 m/)
  await page.waitForSelector('#toast:empty', { state: 'attached', timeout: 6000 })
  await shot('moj-dnevnik')
  const r = (await api()).diary[0]
  await act('diary', r.id)
  await field('description').fill('Izvedena instalacija u prizemlju.')
  await press()
  await act('day', '-1')
  await act('diary')
  await field('description').fill('Jučerašnji radovi')
  await press()
  await act('removeDiary')
  await press()
  await act('diaryDate', day)
  assert.equal((await api()).diary.length, 1)
  await nav('sites')
  await tab('diary')
  assert.match(await $('.diary-view').innerText(), /Štemanje kutija/)
  await shot('voditelj')
  await tab('docs')
  await act('upload', 'document')
  await field('files').setInputFiles({
    name: 'test.pdf',
    mimeType: 'application/pdf',
    buffer: Buffer.from('%PDF-1.6\n%%EOF'),
  })
  await press()
  assert.equal((await api()).files.length, 1)
  await tab('notes')
  await $('.compose textarea').fill('Bilješka za probu')
  await $('.compose [type=submit]').click()
  await act('removeNote')
  await press()
  assert.equal((await api()).notes.length, 0)
  await tab('vtr')
  await act('vtr')
  await field('title').fill('Dodatni kabel')
  await field('description').fill('U prizemlju')
  await press()
  await act('removeVtr')
  await press()
  assert.equal((await api()).vtrs.length, 0)
  await tab('materials')
  await act('order')
  await field('item').fill('Kabel')
  await field('amount').fill('10')
  await act('row')
  await page.locator('[name=item]').last().fill('Kutija')
  await page.locator('[name=amount]').last().fill('30')
  await press()
  await act('removeRequest')
  await field('rowIndex').selectOption('0')
  await press()
  assert.equal((await api()).requests[0].rows[0].name, 'Kutija')
  await act('removeRequest')
  await press()
  await tab('agenda')
  const chooseDate = async (day) => {
    await $('input[data-model=day]').fill(day)
    await $('input[data-model=day]').dispatchEvent('change')
  }
  await chooseDate(add(day, 48))
  await act('shift')
  await field('person').selectOption('p2')
  await field('actual').fill('7,5')
  await press()
  await act('guest')
  await field('person').selectOption('p4')
  await field('actual').fill('8')
  await press()
  await shot('plan')
  const state = await api()
  assert.equal(state.shifts.find((x) => x.day === add(day, 48) && x.person === 'p2').planned, 450)
  await chooseDate(add(day, -120))
  await act('shift')
  await field('person').selectOption('p7')
  await field('actual').fill('7')
  await press()
  assert.equal((await api()).shifts.find((x) => x.day === add(day, -120) && x.person === 'p7').worked, 420)
  await nav('vehicles')
  await act('vehicle', 'v0')
  await field('km').fill('87654')
  await press()
  await act('vehicleInfo')
  await field('name').fill('Zamjena guma')
  await field('due').fill(add(day, 25))
  await press()
  assert.equal((await api()).vehicles[0].km, 87654)
  await shot('vozilo')
  await act('removeVehicleInfo')
  await press()
  await act('report')
  await field('description').fill('Kvar za test')
  await press()
  const fault = (await api()).faults[0].id
  await act('removeFault', fault)
  await press()
  assert(!(await api()).faults.some((x) => x.id === fault))
  const firstLead = page
  await login('p4', 360)
  assert.equal((await api()).diary.length, 0)
  assert.equal((await api()).files.length, 0)
  await openDiaries()
  await act('diary')
  await field('site').selectOption('s1')
  await field('description').fill('Drugi voditelj na istom gradilištu')
  await press()
  const other = (await api()).diary[0]
  assert.equal(other.author, 'p4')
  page = firstLead
  const leadView = await api()
  assert.deepEqual(
    leadView.diary.map((d) => d.id),
    [r.id],
  )
  assert(!leadView.alerts.some((a) => a.tab === 'diary' || a.page === 'diary'))
  await denied('diary', { ...fields, site: 's1', id: other.id })
  await denied('removeDiary', { id: other.id })
  await page.reload()
  await nav('sites')
  await page.locator('[data-pick=siteId] select').selectOption('s1')
  await tab('diary')
  assert.equal(await page.locator('.diary-card').count(), 0)
  console.log(
    'Voditelji · privatnost i brisanje na zajedničkom gradilištu, dokumenti, narudžba, sati, ispomoć i vozilo',
  )
  await login('admin', 390)
  await openDiaries()
  assert.equal(await page.locator('.diary-card').count(), 3)
  assert.match(await $('.diary-view').innerText(), /Sačuvani unos radnika/)
  await shot('administrator')
  console.log('Administrator · svi dnevnici, uključujući postojeće zapise radnika')
  await login('p2', 1360)
  await openDiaries()
  assert.equal(await page.locator('.diary-card').count(), 3)
  await shot('direktor')
  await nav('sites')
  await tab('diary')
  assert.equal(await page.locator('.diary-card').count(), 2)
  await act('removeDiary', r.id)
  await press()
  const partnerId = await fin('partner', { name: 'Probna tvrtka', role: 'Klijent' })
  const offer = () =>
    fin('offer', {
      kind: 'offer',
      date: day,
      due: day,
      delivery: day,
      partnerId,
      time: '13:10',
      method: terms[0],
      operator: 'Test',
      rows: [{ name: 'Ispitivanje', qty: '1', unit: 'h', tax: '25', price: '35', kpd: '43.21.00' }],
    })
  const doc = await offer()
  await offer()
  const record = await fin('record', {
    name: 'Probna tvrtka',
    partnerId,
    direction: 'in',
    date: day,
    due: day,
    amount: '120',
    paidOn: day,
  })
  const item = await fin('item', {
    code: 'AB',
    name: 'Kabel',
    unit: 'm',
    price: '2,5',
    tax: '25',
    type: 'Materijal',
    kpd: '27.33.13',
  })
  await nav('finance')
  await fc('tab', 'docs')
  await fc('open', doc)
  await fc('removeOffers')
  await shot('brisanje')
  await press()
  assert.equal((await api('/fin')).docs.length, 1)
  await $('[data-all]').check()
  await $('[name=batch]').selectOption('Obriši ponude')
  await fc('batch')
  await press()
  assert.equal((await api('/fin')).docs.length, 0)
  await fc('tab', 'records')
  await fc('recordView', record)
  await fc('removeRecord')
  await field('withPayments').check()
  await press()
  assert.equal((await api('/fin')).payments.length, 0)
  await fc('tab', 'catalog')
  await fc('item', item)
  await fc('removeItem')
  await press()
  await fc('tab', 'partners')
  await fc('partyView', partnerId)
  await fc('removePartner')
  await press()
  assert.equal((await api('/fin')).partners.length, 0)
  assert.deepEqual(errors, [])
  console.log(
    'Direktor · brisanje dnevnika, pojedinačno i skupno brisanje ponuda, plaćenog računa, cjenika i partnera',
  )
} catch (e) {
  console.error('Pogreške stranice', errors)
  if (page) await page.screenshot({ path: join(dir, 'greska.png') })
  throw e
} finally {
  await browser.close()
  server.close()
}
