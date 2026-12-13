import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { strFromU8, unzipSync } from 'fflate'
import { sample } from './sample.js'
import { initial, access, transact, financeView, sources, hash, supply } from './finance.js'
import { asMoney, totals, ledger, nextDate, terms, projectStats, status, signed } from './public/money.js'
import { kpdFor } from './public/kpd.js'
import { exportFile } from './fin-export.js'
import { prepare } from './fin-integration.js'
import { change, view } from './model.js'
import { add, today } from './public/calendar.js'
const day = '2026-12-12',
  method = terms[0]
const item = (price = '100', tax = '25') => ({
  name: 'Čišćenje i ispitivanje',
  qty: '1',
  unit: 'h',
  tax,
  price,
  kpd: '43.21.00',
})
function setup() {
  const db = sample(day),
    f = initial()
  const act = (action, data = {}, actor = 'p2', now = day) =>
    transact(f, db, actor, { version: f.revision, ...data, action }, now).id
  const partnerId = act('partner', {
    name: 'Tvrtka za probu',
    email: 'kontakt@primjer.example',
    role: 'Oboje',
  })
  const draft = (kind = 'invoice', more = {}) => {
    const id = act('draft', {
      kind,
      site: 's0',
      partnerId,
      date: day,
      time: '09:01',
      delivery: day,
      due: day,
      method,
      operator: 'Petra',
      rows: [item()],
      ...more,
    })
    return f.docs.find((d) => d.id === id)
  }
  const issue = (d) => {
    act('issue', { id: d.id })
    return d
  }
  const pay = (d, amount) => act('pay', { target: d.id, date: day, method, amount })
  const cost = {
    name: 'Materijal',
    kind: 'in',
    supplier: partnerId,
    no: '1',
    category: 'Materijal',
    net: '100',
    vat: '25',
    site: 's0',
    date: day,
    due: day,
  }
  return { db, f, act, draft, issue, pay, partnerId, cost }
}
test('Decimalne količine, jedinična cijena, postotak i fiksni popust po stavci', () => {
  const t = totals([
    { ...item('12,50'), qty: '10', discount: '10' },
    { ...item('25.1234', '13'), qty: '1,500', discount: '2,68', mode: 'eur' },
    item('25', 'AE'),
  ])
  assert.deepEqual(t, {
    before: 18769,
    cut: 1518,
    net: 17251,
    bands: [
      { tax: '25', net: 11250, vat: 2813 },
      { tax: '13', net: 3501, vat: 455 },
      { tax: 'AE', net: 2500, vat: 0 },
    ],
    vat: 3268,
    gross: 20519,
  })
})
test('PDV se zaokružuje po skupini, uključujući osnovicu od nekoliko centi', () => {
  assert.equal(totals([item('0,02'), item('0,02')]).vat, 1)
  assert.equal(totals(['0', 'AE', 'E', 'O'].map((x) => item(100, x))).bands.length, 4)
  assert.equal(totals([item('0,10', '5')]).vat, 1)
})
test('Nevaljani i preveliki iznosi ne prolaze', () => {
  for (const a of ['20,001', '2.1e2', '-1', '1,2.2', '', 'NaN', '999999999999'])
    assert.throws(() => asMoney(a))
  for (const x of [
    { tax: '88' },
    { qty: 0 },
    { qty: '1.0001' },
    { discount: '101' },
    { discount: '101', mode: 'eur' },
  ])
    assert.throws(() => totals([{ ...item(), ...x }]))
})
test('Jedinstvena godišnja numeracija, zajednički slijed ispravaka i odvojene ponude', () => {
  const { f, act, draft, issue } = setup()
  act('settings', { ...f.settings, first: '80', device: '2', office: 'Zg' })
  const x = draft(),
    y = draft('proforma'),
    z = draft('offer')
  assert.equal(x.number, undefined)
  assert.equal(issue(z).number, 'P-1/ZG/2')
  assert.equal(issue(y).number, 'PR-1/ZG/2')
  assert.equal(issue(x).number, '80/ZG/2')
  assert.equal(issue(draft('debit', { ref: x.id })).number, '81/ZG/2')
  const old = issue(draft('invoice', { date: '2025-01-01' }))
  assert.equal(old.number, '80/ZG/2')
  assert.notEqual(old.year, x.year)
  act('settings', { ...f.settings, first: 1 })
  assert.equal(issue(draft()).number, '82/ZG/2')
})
test('Pretvaranje čuva izvornik i sprečava dva računa za isti predračun ili ponudu', () => {
  for (const k of ['offer', 'proforma']) {
    const { f, act, draft, issue } = setup()
    const base = issue(draft(k)),
      copy = JSON.stringify(base.rows)
    const bill = draft('invoice', { ref: base.id })
    assert.throws(() => draft('invoice', { ref: base.id }))
    issue(bill)
    assert.equal(base.state, 'converted')
    assert.equal(JSON.stringify(base.rows), copy)
    assert.throws(() => act('decision', { id: base.id, state: 'declined' }))
    assert.equal(f.docs.length, 2)
  }
})
test('Arhiva i promjena klijenta ne utječu na zaključen račun', () => {
  const { f, act, draft, issue, partnerId } = setup()
  const d = issue(draft())
  act('partner', { id: partnerId, name: 'Novi naziv', role: 'Oboje' })
  assert.equal(d.partner.name, 'Tvrtka za probu')
  for (const action of ['discard', 'issue', 'draft', 'delete']) assert.throws(() => act(action, { id: d.id }))
  act('archive', { ids: [d.id], archived: true })
  assert.equal(signed(d), 12500)
  assert.equal(f.docs[0].archived, true)
})
test('Ispravci čuvaju saldo, ne dopuštaju pogrešan PDV i preveliko odobrenje', () => {
  const { f, draft, issue, pay } = setup()
  const d = issue(draft())
  pay(d, '75')
  const a = issue(draft('credit', { ref: d.id, rows: [item(40)] }))
  assert.equal(signed(a), -5000)
  assert.equal(ledger(f, d).left, 0)
  assert.throws(() => issue(draft('credit', { ref: d.id, rows: [item(61)] })))
  assert.throws(() => issue(draft('credit', { ref: d.id, rows: [item(1, '13')] })))
  assert.throws(() => issue(draft('void', { ref: d.id })))
})
test('Potpuna i djelomična naplata, prekoračenje, storno i povrat', () => {
  const { f, draft, issue, pay } = setup(),
    d = issue(draft())
  pay(d, '25,01')
  assert.equal(status(f, d, day), 'Djelomično')
  assert.equal(status(f, d, add(day, 1)), 'Kasni')
  assert.throws(() => pay(d, '100'))
  pay(d, '99,99')
  assert.equal(status(f, d, day), 'Plaćeno')
  const reversal = issue(draft('void', { ref: d.id, rows: [item(1)] }))
  assert.equal(reversal.totals.gross, 12500)
  assert.equal(status(f, d, day), 'Za povrat')
  pay(d, '125')
  assert.equal(status(f, d, day), 'Stornirano')
  assert.equal(f.payments[0].amount, -12500)
  assert.throws(() => pay(d, 1))
  assert.throws(() => draft('void', { ref: d.id }))
})
test('Porezni režim traži pravnu osnovu, bez promjene zaključene snimke', () => {
  const { f, act, draft, issue } = setup()
  const x = draft('invoice', { rows: [item(40, 'AE')] })
  assert.throws(() => issue(x), /pravnu osnovu/)
  issue(draft('invoice', { rows: [item(40, 'AE')], basis: 'Ogledna osnova' }))
  const y = draft()
  act('settings', { ...f.settings, regime: 'O' })
  assert.throws(() => issue(y), /postavke/)
  assert.throws(() => issue(draft()), /režim/)
})
test('ISO datumi, OIB, IBAN i KPD s budućim izmjenama', () => {
  const { act, f, draft } = setup()
  assert.throws(() => act('partner', { name: 'X', oib: '12345678901', role: 'Oboje' }))
  assert.throws(() => act('settings', { ...f.settings, iban: 'HR12345' }))
  assert.throws(() => draft('invoice', { date: '2026-02-29' }))
  assert.throws(() => draft('invoice', { time: '24:01' }))
  assert.throws(() => draft('invoice', { rows: [{ ...item(), kpd: '123456' }] }))
  const before = kpdFor('2026-12-31'),
    after = kpdFor('2027-01-01')
  assert.equal(Object.keys(before).length, 3359)
  assert.match(before['43.21.00'], /Elektroinstalacijski/)
  assert.ok(before['01.27.09'] && !after['01.27.09'] && !before['16.11.30'] && after['16.11.30'])
})
test('Radnik, voditelj i administrator bez dodjele nemaju pristup financijama', () => {
  const { db, f, act } = setup()
  for (const uid of ['p0', 'p1', 'admin', 'nema']) {
    assert.throws(() => financeView(f, db, uid, day), { status: 403 })
    assert.throws(() => act('partner', {}, uid), { status: 403 })
    assert.ok(!JSON.stringify(view(db, uid === 'nema' ? 'p0' : uid)).includes('Tvrtka za probu'))
  }
  assert.throws(() => act('grant', { id: 'p0', access: 'write' }))
  f.grants.push({ id: 'p0', access: 'write' })
  assert.equal(access(db, f, 'p0'), '')
})
test('Pravo pregleda, unos bez odobravanja i opoziv prava', () => {
  const { db, f, act, draft } = setup(),
    d = draft()
  for (const uid of ['p1', 'admin']) {
    act('grant', { id: uid, access: 'read' })
    assert.equal(financeView(f, db, uid, day).rights, 'read')
    assert.throws(() => act('partner', {}, uid), { status: 403 })
    act('grant', { id: uid, access: 'write' })
    act('partner', { role: 'Oboje', name: 'Pokus' }, uid)
    for (const a of ['issue', 'grant', 'settings', 'workState', 'decision', 'approveMail', 'inspect'])
      assert.throws(() => act(a, { id: d.id }, uid), { status: 403 })
    act('grant', { id: uid, access: '' })
    assert.equal(access(db, f, uid), '')
  }
})
test('Jedan rad u jednom nacrtu, oslobađanje nakon odustajanja i storna', () => {
  const { db, f, act, draft, issue } = setup()
  const id = act('work', { site: 's0', name: 'VTR', amount: 50, vtr: true, completed: true })
  assert.ok(!sources(f, db, 's0').some((r) => r.source.startsWith('work:')))
  act('workState', { id, state: 'approved' })
  const r = sources(f, db, 's0')[0]
  assert.throws(() => draft('invoice', { rows: [r, r] }))
  const x = draft('invoice', { rows: [r] })
  assert.throws(() => draft('invoice', { rows: [r] }))
  act('discard', { id: x.id })
  const d = issue(draft('invoice', { rows: [r] }))
  assert.throws(() => draft('invoice', { rows: [r] }))
  issue(draft('void', { ref: d.id }))
  assert.ok(draft('invoice', { rows: [r] }))
})
test('Promjena sati između nacrta i izdavanja zaustavlja obračun', () => {
  const { db, f, draft, issue } = setup()
  const src = sources(f, db, 's0')[0]
  const d = draft('invoice', { rows: [{ ...src, price: 20 }] })
  const [, id, date] = src.source.split(':')
  db.shifts.find((s) => s.person === id && s.day === date).worked = 300
  assert.throws(() => issue(d), /izmijenjena/)
  assert.throws(() => draft('invoice', { id: d.id, rows: [{ ...src, price: 20 }] }), /Količina/)
})
test('Odobreno bolovanje ne ulazi u fakturiranje', () => {
  const { db, f } = setup()
  const r = sources(f, db, 's0')[0]
  const [, author, from] = r.source.split(':')
  db.requests.push({ group: 'leave', kind: 'Bolovanje', status: 'Evidentirano', author, from, to: from })
  assert.ok(!sources(f, db, 's0').some((x) => x.source === r.source))
})
test('Narudžba voditelja ostaje jedan zapis uz povezan cjenik i jedan ulazni račun', () => {
  const { act, db, f, partnerId, cost, pay } = setup()
  change(db, 'p1', { action: 'order', site: 's0', rows: [{ name: 'Kabel', amount: 10, unit: 'm' }] }, day)
  const id = db.requests[0].id
  const article = act('item', {
    code: 'M',
    type: 'Materijal',
    name: 'Kabel',
    unit: 'm',
    price: '12,49',
    tax: '25',
  })
  act('order', { id, due: day, supplier: partnerId, items: [{ article }] })
  assert.equal(db.requests.length, 1)
  assert.throws(() => act('cost', { ...cost, order: id }))
  act('orderState', { id, status: 'Odobreno' })
  assert.equal(sources(f, db, 's0').find((r) => r.source.startsWith('material:')).price, '12,49')
  const cid = act('cost', { ...cost, order: id })
  assert.equal(supply(f, db)[0].cost, cid)
  assert.throws(() => act('cost', { ...cost, order: id, no: '2' }))
  assert.throws(() => act('cost', cost))
  pay({ id: cid }, '20')
  assert.equal(ledger(f, f.costs[0]).left, 10500)
})
test('Projekt razdvaja ugovor, VTR, rad, nabavu, izvedeno, naplaćeno i neto maržu', () => {
  const { act, db, f, partnerId, cost, pay, draft, issue } = setup()
  act('project', { site: 's0', partner: partnerId, contract: 50000, cost: 10, rate: 20 })
  const id = act('work', { site: 's0', name: 'Rad', amount: 22000, completed: true, vtr: true })
  act('workState', { id, state: 'approved' })
  act('cost', cost)
  act('cost', { ...cost, no: '2', category: 'Prijevoz', net: 10 })
  pay(issue(draft()), 50)
  const site = financeView(f, db, 'p2', day).sites.find((x) => x.id === 's0')
  const labor = (site.minutes * 1000) / 60
  assert.deepEqual(projectStats(f, site), {
    contract: 5000000,
    extra: 2200000,
    done: 2200000,
    material: 10000,
    other: 1000,
    labor,
    income: 10000,
    collected: 5000,
    margin: 2200000 - labor - 11000,
  })
})
test('Mjesečni raspored čuva kraj mjeseca, pauzu, granice i priprema samo nacrt', () => {
  const { f, act, draft, issue } = setup()
  const base = issue(draft()),
    rule = { id: base.id, start: day, end: day, freq: 'month' }
  assert.equal(nextDate({ ...rule, start: '2028-01-31' }, 1), '2028-02-29')
  assert.equal(nextDate({ ...rule, start: '2028-01-31' }, 2), '2028-03-31')
  const id = act('rule', rule)
  assert.throws(() => act('rule', rule))
  act('pause', { id })
  assert.throws(() => act('generate', { id }))
  act('pause', { id })
  act('generate', { id })
  assert.equal(f.docs[0].number, undefined)
  assert.throws(() => act('generate', { id }))
  assert.equal(f.messages.length, 0)
})
test('E-pošta se izvozi tek nakon odobrenja, isključivo kao nacrt', async () => {
  const { f, db, act, draft, issue } = setup()
  const id = act('email', {
    id: issue(draft()).id,
    email: 'a@test.example',
    subject: 'Uplata',
    body: 'Provjera',
  })
  const message = () => exportFile(f, db, { format: 'eml', ids: [id] })
  await assert.rejects(message())
  act('approveMail', { id })
  assert.match((await message()).content.toString(), /^X-Unsent: 1/)
})
test('INV24 pregled ne kreira račune i prepoznaje poznat sadržaj', () => {
  const { f, act } = setup()
  const meta = { name: 'test.zip', sha: '1'.repeat(64), type: 'ZIP', size: 100 }
  act('inspect', meta)
  assert.throws(() => act('inspect', meta))
  assert.equal(f.docs.length, 0)
})
test('Lokalna priprema eRačuna označava nedostatke, storno i ne dopušta prijenos', () => {
  const { draft, issue, f } = setup()
  const d = draft()
  assert.throws(() => prepare(d, f))
  issue(d)
  const zip = unzipSync(prepare(d, f)),
    check = JSON.parse(strFromU8(zip['provjera.json']))
  assert.equal(check.canTransmit, false)
  assert.ok(check.checks.some((x) => x.includes('OIB')))
  const st = issue(draft('void', { ref: d.id }))
  assert.match(strFromU8(unzipSync(prepare(st, f))['radni-ubl.xml']), /<CreditNote /)
})
test('HTML kodira uneseni tekst, skupni izvoz proizvodi stvarni ZIP', async () => {
  const { draft, f, db, issue } = setup()
  const d = issue(draft('invoice', { note: '<b>Tekst</b>' })),
    x = draft('proforma')
  const html = await exportFile(f, db, { ids: [d.id], format: 'html' })
  assert.match(html.content.toString(), /&lt;b&gt;Tekst/)
  const batch = await exportFile(f, db, { ids: [d.id, x.id], format: 'html' })
  assert.equal(Object.keys(unzipSync(batch.content)).length, 2)
})
test('SQLite transakcije, zastarjeli zahtjevi, zaštita izvornika i lanac dnevnika', async () => {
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
  process.env.SPL_DATA = mkdtempSync(join(tmpdir(), 'spl-sql-'))
  const { DatabaseSync } = await import('node:sqlite')
  const legacy = new DatabaseSync(join(process.env.SPL_DATA, 'portal.sqlite'))
  const original = sample(today())
  original.sample = false
  legacy.exec(
    'CREATE TABLE state (id INTEGER PRIMARY KEY,body TEXT NOT NULL); CREATE TABLE uploads (id TEXT PRIMARY KEY,content BLOB NOT NULL)',
  )
  legacy.prepare('INSERT INTO state VALUES(1,?)').run(JSON.stringify(original))
  legacy.prepare('INSERT INTO uploads VALUES(?,?)').run('prior', Buffer.from('test'))
  legacy.close()
  const { sql, loadState, getFile } = await import('./storage.js')
  assert.deepEqual(await loadState(), original)
  assert.equal(Buffer.from(await getFile('prior')).toString(), 'test')
  const { loadFinance, saveFinance, openFinance } = await import('./fin-store.js')

  const actor = 'p2',
    s = { owner: actor, uid: actor },
    save = async (action, data) =>
      saveFinance(s, { actor, version: (await loadFinance()).revision, action, ...data })
  await assert.rejects(() => openFinance({ ...s, owner: 'admin' }))
  await assert.rejects(() => openFinance({ ...s, temporary: true }))
  await assert.rejects(() => save('partner', { actor: 'p1' }))
  const id = (await save('partner', { role: 'Oboje', name: 'Klijent' })).result.id
  const draft = (
    await save('draft', {
      kind: 'invoice',
      partnerId: id,
      method,
      date: today(),
      due: today(),
      delivery: today(),
      time: '16:00',
      operator: 'Direktor',
      rows: [item()],
    })
  ).result.id
  const stale = (await loadFinance()).revision
  const d = await save('issue', { id: draft })
  await assert.rejects(() => save('issue', { id: draft, version: stale }), { status: 409 })
  await assert.rejects(() => save('issue', { id: draft }))
  await assert.rejects(() => save('archive', { ids: [draft, 'x'], archived: true }))
  assert.equal((await loadFinance()).docs[0].archived, false)
  assert.equal((await sql('SELECT count(*) n FROM fin_issued').get()).n, 1)
  await assert.rejects(() => sql('DELETE FROM fin_issued').run())
  await assert.rejects(() => sql("UPDATE fin_issued SET number='X'").run())
  await assert.rejects(() => sql('DELETE FROM fin_log').run())
  let prev = ''
  for (const row of d.events.reverse()) {
    assert.equal(row.prev, prev)
    const { stamp, owner, actor, name, action, target, number, digest } = row
    assert.equal(row.checksum, hash([stamp, owner, actor, name, action, target, number, digest, prev]))
    prev = row.checksum
  }
  assert.deepEqual(await loadState(), original)
  assert.equal((await sql('PRAGMA integrity_check').get()).integrity_check, 'ok')
})
