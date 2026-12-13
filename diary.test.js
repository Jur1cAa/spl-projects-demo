import { test } from 'node:test'
import assert from 'node:assert/strict'
import { sample } from './sample.js'
import { view, change } from './model.js'
import { initial, transact, financeView, sources } from './finance.js'
import { monthStats, register } from './public/register.js'
import { diaryPage, diaryEditor } from './public/diary.js'
import { numbering } from './public/money.js'
import { staffSummary } from './public/staff-hours.js'
import { dayAgenda, dayEditor } from './public/day.js'
const day = '2026-12-13'
const work = (name, amount = '20') => ({ type: 'work', name, amount, unit: 'kom' })
const cable = { type: 'material', name: 'Kabel 3 × 2,5', unit: 'm', amount: '100' }
const job = {
  site: 's0',
  day,
  description: 'Rad u prizemlju.',
  rows: [work('Štemanje kutija'), work('Gipsanje kutija'), cable],
}
function setup() {
  const db = sample(day),
    f = initial()
  db.shifts = []
  const get = (uid = 'p0', date = day) => ({ ...view(db, uid, date), today: date })
  const save = (uid, action, data) => change(db, uid, { revision: db.revision, action, ...data }, day)
  const fin = (action, data, user = 'p2') =>
    transact(f, db, user, { action, version: f.revision, ...data }, day)
  const visible = () => financeView(f, db, 'p2', day)
  const addOffer = (partnerId) =>
    fin('offer', {
      kind: 'offer',
      date: day,
      due: day,
      delivery: day,
      partnerId,
      time: '13:10',
      method: 'Transakcijski račun',
      operator: 'Test',
      rows: [{ name: 'Ispitivanje', qty: '1', unit: 'h', tax: '25', price: '35', kpd: '43.21.00' }],
    })
  return { db, f, get, save, fin, visible, addOffer }
}
const deny = (fn) => assert.throws(fn, (e) => e.status === 403)
test('Dnevnik u starijoj bazi, stavke, ovlasti i obavijesti za vlastito gradilište', () => {
  const { db, get, save } = setup()
  delete db.diary
  const events = save('p1', 'diary', { ...job, author: 'p0' })
  assert(events.some((e) => e.to === 'p2' && e.tab === 'diary' && e.day === day))
  const r = get('p1').diary[0]
  assert.equal(r.author, 'p1')
  assert.equal(r.rows[2].amount, 100)
  for (const id of ['p1', 'p2', 'admin']) assert.equal(get(id).diary[0].id, r.id)
  for (const id of ['p3', 'p4']) {
    assert.equal(get(id).diary.length, 0)
    deny(() => save(id, 'removeDiary', { id: r.id }))
  }
  deny(() => save('p4', 'diary', { ...job, id: r.id }))
  deny(() => save('p1', 'diary', { ...job, site: 's2' }))
  assert.throws(() => save('p1', 'diary', job), /Već imaš/)
  save('p1', 'diary', {
    ...job,
    id: r.id,
    description: '<img onerror=alert()>',
    rows: [{ ...cable, amount: '12,345' }],
  })
  const html = diaryPage(get('p1'), { day })
  assert.match(html, /12,345 m/)
  assert.match(html, /&lt;img/)
  assert.doesNotMatch(html, /<img onerror/)
  assert.match(diaryEditor(get('p1'), { day }, r.id)[1], /12,345/)
  assert.equal(db.requests.length, 0)
  assert.equal(db.shifts.length, 0)
  save('p1', 'removeDiary', { id: r.id })
  assert.equal(get('p1').diary.length, 0)
  assert(!db.alerts.some((a) => a.entryId === r.id))
})
test('Datumi dnevnika, zapis bez gradilišta i dnevna ispomoć ne otvaraju tuđe zapise', () => {
  const { db, get, save } = setup()
  for (const rows of [
    null,
    [work('x', 0)],
    [{ ...cable, type: 'none' }],
    [{ ...cable, unit: '?' }],
    Array(51).fill(cable),
  ])
    assert.throws(() => save('p1', 'diary', { ...job, rows }))
  assert.throws(() => save('p1', 'diary', { ...job, description: '', rows: [] }))
  assert.throws(() => save('p1', 'diary', { ...job, day: '2026-02-29' }))
  save('p1', 'diary', { ...job, site: '', rows: [] })
  assert.equal(get('p4').diary.length, 0)
  assert.equal(get('p2').diary.length, 1)
  save('p4', 'assignDay', { day, site: 's2', person: 'p1' })
  save('p1', 'diary', { ...job, site: 's2' })
  deny(() => save('p1', 'diary', { ...job, site: 's2', day: '2026-12-12' }))
  assert.equal(get('p4').diary.length, 0)
  const id = get('p1').diary[0].id
  save('p1', 'removeDiary', { id })
  assert.equal(get('p4').diary.length, 0)
  assert.equal(db.diary.length, 1)
})
test('Radnik nema dnevnik ni kada je autor starog zapisa, a uprava zadržava pristup', () => {
  const { db, save, get } = setup()
  const old = { ...job, id: 'legacy', author: 'p0', stamp: new Date().toISOString() }
  db.diary = [old]
  for (const id of ['p0', 'p1']) {
    db.alerts.push({
      id: 'old-' + id,
      to: id,
      text: 'Stari dnevnik',
      page: 'sites',
      site: 's0',
      tab: 'diary',
      entryId: old.id,
    })
    db.alerts.push({ id: 'direct-' + id, to: id, text: 'Stari dnevnik', page: 'diary', entryId: old.id })
    const state = get(id)
    assert.deepEqual(state.diary, [])
    assert(!state.alerts.some((a) => a.entryId === old.id))
    deny(() => save(id, 'diary', { ...job, id: old.id }))
    deny(() => save(id, 'removeDiary', { id: old.id }))
  }
  assert.deepEqual(get().diarySites, [])
  assert.equal(diaryPage(get(), { day }), '')
  deny(() => save('p0', 'diary', job))
  deny(() => save('p0', 'diary', { ...job, site: '' }))
  assert.deepEqual(db.diary, [old])
  for (const id of ['p2', 'admin']) assert.equal(get(id).diary[0].id, old.id)
  save('admin', 'removeDiary', { id: old.id })
  assert.equal(db.diary.length, 0)
})
test('Voditelji na istom gradilištu vide, uređuju i brišu isključivo svoje zapise', () => {
  const { db, save, get } = setup()
  db.sites[0].others = ['p4']
  for (const uid of ['p1', 'p4']) {
    const events = save(uid, 'diary', { ...job, description: uid })
    assert.deepEqual(events.map((e) => e.to).sort(), ['admin', 'p2'])
  }
  const first = get('p1').diary[0],
    second = get('p4').diary[0]
  assert.notEqual(first.id, second.id)
  for (const [uid, other] of [
    ['p1', second.id],
    ['p4', first.id],
  ]) {
    assert.deepEqual(
      get(uid).diary.map((r) => r.author),
      [uid],
    )
    assert(!get(uid).alerts.some((a) => a.tab === 'diary' || a.page === 'diary'))
    deny(() => save(uid, 'diary', { ...job, id: other }))
    deny(() => save(uid, 'removeDiary', { id: other }))
  }
  save('admin', 'diary', { ...job, site: '' })
  save('p2', 'diary', { ...job, site: 's2' })
  for (const uid of ['p2', 'admin']) {
    const state = get(uid)
    assert.deepEqual(state.diary.map((d) => d.author).sort(), ['admin', 'p1', 'p2', 'p4'])
    assert(state.diary.some((r) => r.site === ''))
    assert.equal(state.alerts.filter((a) => a.tab === 'diary' && a.site === 's0').length, 2)
  }
  for (const uid of ['p1', 'p4']) assert.equal(get(uid).diary.length, 1)
  save('p2', 'removeDiary', { id: second.id })
  assert.equal(get('p4').diary.length, 0)
  assert.equal(get('p1').diary.length, 1)
  db.people.find((p) => p.id === 'p1').role = 'worker'
  assert.deepEqual(get('p1').diary, [])
  deny(() => save('p1', 'removeDiary', { id: first.id }))
  assert(get('admin').diary.some((d) => d.id === first.id))
})
test('Autor može ukloniti stavku iz narudžbe, a uprava cijelu narudžbu', () => {
  const { db, f, save, get } = setup()
  save('p1', 'order', { site: 's0', rows: [work('Kutija'), cable] })
  const id = db.requests[0].id
  deny(() => save('p4', 'removeRequest', { id }))
  assert.throws(() => save('p1', 'removeRequest', { id, rowIndex: '9' }))
  save('p1', 'removeRequest', { id, rowIndex: '0' })
  assert.equal(get('p2').requests[0].rows[0].name, cable.name)
  save('p2', 'decision', { id, status: 'Odobreno' })
  assert.equal(sources(f, db, 's0')[0].source, 'material:' + id + ':1')
  save('p2', 'removeRequest', { id })
  assert.equal(get('p1').requests.length, 0)
  assert.equal(sources(f, db, 's0').length, 0)
  save('p1', 'order', { site: 's0', rows: [cable] })
  save('p1', 'removeRequest', { id: db.requests[0].id })
  assert.equal(db.requests.length, 0)
})
test('Zahtjevi i odsutnosti, povrat sati i zaštita odluka uprave', () => {
  const { db, save, get } = setup()
  save('p1', 'assignDay', { day, site: 's0', person: 'p0', worked: 480 })
  save('p0', 'request', { kind: 'Bolovanje', from: day, to: day })
  assert.equal(get().shifts[0].worked, null)
  const id = db.requests[0].id
  deny(() => save('p3', 'removeRequest', { id }))
  save('p0', 'removeRequest', { id })
  assert.equal(get().shifts[0].worked, 480)
  save('admin', 'assignLeave', { person: 'p0', kind: 'Liječnički pregled', from: day, to: day })
  deny(() => save('p0', 'removeRequest', { id: db.requests[0].id }))
  save('p2', 'removeRequest', { id: db.requests[0].id })
  save('p0', 'request', { kind: 'Alat', description: 'Metar' })
  save('p2', 'decision', { id: db.requests[0].id, status: 'Isporučeno' })
  save('p0', 'removeRequest', { id: db.requests[0].id })
  assert.equal(db.requests.length, 0)
})
test('Glavni voditelj može rasporediti direktora, ispomoć i radnika prije i poslije današnjeg dana', () => {
  const { db, get, save, visible } = setup()
  const tomorrow = '2027-03-01'
  for (const date of ['2026-01-03', tomorrow]) {
    const lead = get('p1'),
      site = lead.sites[0]
    assert.match(dayEditor(lead, { day: date }, site, 'shift', '')[1], /Petra Marić/)
    for (const person of ['p2', 'p4', 'p7', 'p1'])
      save('p1', 'assignDay', { person, day: date, site: 's0', worked: 420 })
    assert.equal(get('p4').managed.includes('s0'), false)
    assert.equal(db.sites[0].lead, 'p1')
  }
  const h = get('p1').shifts.find((r) => r.person === 'p2' && r.day === tomorrow)
  assert.equal(h.planned, 420)
  assert.equal(h.worked, null)
  assert.equal(visible().sites[0].minutes, 4 * 420)
  const later = get('p1', tomorrow)
  assert.equal(later.shifts.find((s) => s.person === 'p2' && s.day === tomorrow).worked, 420)
  const ui = { reportPerson: 'p2', reportFrom: tomorrow, reportTo: tomorrow }
  assert.match(dayAgenda(get('p1'), { day: tomorrow }, get('p1').sites[0]), /Plan · 7 h/)
  assert(!JSON.stringify(staffSummary(get('admin'), ui)).includes('"worked":420'))
  save('p4', 'assignDay', { site: 's2', day: tomorrow, person: 'p7', worked: 1080 })
  assert.equal(get('p7').shifts.find((r) => r.day === tomorrow).planned, 1080)
  assert.equal(db.pastWork.length, 0)
  save('p2', 'complete', { id: 's0' })
  assert(!db.shifts.some((s) => s.site === 's0' && s.day > day))
})
test('Brisanje bilješki, VTR-a i prijave kvara provjerava odgovornost', () => {
  const { db, save } = setup()
  save('p1', 'note', { site: 's0', text: 'Napomena' })
  save('p1', 'vtr', {
    site: 's0',
    requested: day,
    title: 'Dodatni rad',
    state: 'requested',
    description: 'Rasvjeta',
    rows: [],
  })
  save('p1', 'report', { vehicle: 'v0', description: 'Kvar' })
  for (const [key, op] of [
    ['notes', 'removeNote'],
    ['vtrs', 'removeVtr'],
    ['faults', 'removeFault'],
  ]) {
    const id = db[key][0].id
    deny(() => save('p4', op, { id }))
    save('p1', op, { id })
    assert.equal(db[key].length, 0)
  }
})
test('Brisanje numeriranih i arhiviranih ponuda, privitaka i poruka bez ponovne dodjele broja', () => {
  const { db, f, fin, visible, addOffer } = setup()
  const client = fin('partner', { name: 'Tvrtka za probu', role: 'Klijent' })
  const a = addOffer(client.id),
    b = addOffer(client.id)
  fin('archive', { ids: [a.id], archived: true })
  fin('email', { id: b.id, email: 'a@test.example', body: 'test', subject: 'test' })
  f.attachments.push({ id: 'privitak', target: b.id, key: 'doc' })
  fin('grant', { id: 'p1', access: 'read' })
  for (const uid of ['p0', 'p1', 'admin']) deny(() => fin('removeOffers', { ids: [b.id] }, uid))
  assert.throws(() => fin('removeOffers', { ids: [a.id, 'xyz'] }))
  assert.equal(f.docs.length, 2)
  fin('removeOffers', { ids: [a.id, b.id] })
  assert.equal(visible().docs.length, 0)
  assert.equal(f.messages.length + f.attachments.length, 0)
  assert.equal(numbering(visible(), { kind: 'offer', date: day }).seq, 3)
  assert.match(addOffer(client.id).number, /^P-3\//)
  fin('removePartner', { id: client.id })
  assert(!f.partners.length)
  assert.equal(f.docs[0].partner.name, 'Tvrtka za probu')
  const item = fin('item', {
    code: 'AB',
    name: 'Kabel',
    unit: 'm',
    price: '2,5',
    tax: '25',
    type: 'Materijal',
    kpd: '27.33.13',
  })
  fin('removeItem', { id: item.id })
  assert.equal(f.catalog.length, 0)
})
test('Za brisanje plaćenog ulaza ili izlaza traži se potvrda i poništavaju samo povezane uplate', () => {
  const { f, fin, visible } = setup()
  const records = ['in', 'out'].map((direction) =>
    fin('record', { name: 'Probni klijent', direction, date: day, due: day, amount: '150', paidOn: day }),
  )
  assert.throws(() => fin('removeRecord', { id: records[0].id }))
  assert.equal(register(visible()).length, 2)
  for (const r of records) fin('removeRecord', { id: r.id, withPayments: 'yes' })
  assert.equal(register(visible()).length, 0)
  assert.equal(f.cancelledPayments.length, 2)
  assert.equal(monthStats(visible(), day.slice(0, 7)).issued, 0)
  assert.equal(monthStats(visible(), day.slice(0, 7)).received, 0)
  assert.equal(f.payments.length, 0)
})
