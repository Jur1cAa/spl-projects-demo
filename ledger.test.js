import { schedule, hourPage } from './public/schedule.js'
import { officeLeaveTypes } from './public/calendar.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { sample } from './sample.js'
import { view, change } from './model.js'
import { initial, transact, financeView } from './finance.js'
import { monthStats, register, entries } from './public/register.js'
import { periodBounds, staffSummary, staffHours } from './public/staff-hours.js'
import { paper } from './public/paper.js'

const now = '2026-03-19'
const record = {
  direction: 'out',
  name: 'Test Čakovec',
  amount: '1290,05',
  date: '2026-02-28',
  due: '2026-03-12',
}
function context() {
  const db = sample(now),
    f = initial()
  const act = (action, data, user = 'p2') =>
    transact(f, db, user, { version: f.revision, ...data, action }, now)
  const add = (data = {}) => {
    const { id } = act('record', { ...record, ...data })
    return f.entries.find((r) => r.id === id)
  }
  const get = () => financeView(f, db, 'p2', now)
  return { db, f, act, add, get }
}
test('Prvi zapis na ranijoj bazi čuva ukupni iznos, bez novog računa, gradilišta i PDV-a', () => {
  const { f, add, get } = context()
  delete f.entries
  const row = add({ site: 's1', vat: 9999 })
  assert.equal(row.gross, 129005)
  assert.equal(row.site, undefined)
  assert.equal(row.vat, undefined)
  assert.equal(f.docs.length, 0)
  assert.equal(f.costs.length, 0)
  assert.equal(register(get())[0].state, 'Kasni')
  assert.equal(monthStats(get(), '2026-02').issued, 129005)
})
test('Datumi računa i novčani tok pripadaju svojim mjesecima, uz djelomičnu i punu naplatu', () => {
  const { add, get, act } = context()
  const { id } = add()
  const incoming = add({ name: '  tEsT    ČAKOVEC ', direction: 'in', amount: '212.22', paidOn: now })
  assert.equal(get().partners.length, 1)
  assert.equal(register(get()).find((r) => r.d.id === incoming.id).paidOn, now)
  act('pay', { target: id, date: '2026-02-28', amount: '90,01' })
  assert.equal(register(get()).find((r) => r.d.id === id).left, 120004)
  act('pay', { target: id, date: '2026-03-18', amount: '1200,04' })
  assert.equal(register(get()).find((r) => r.d.id === id).paidOn, '2026-03-18')
  assert.deepEqual(monthStats(get(), '2026-02'), {
    issued: 129005,
    received: 21222,
    paidIn: 9001,
    paidOut: 0,
    balance: 9001,
  })
  assert.deepEqual(monthStats(get(), '2026-03'), {
    issued: 0,
    received: 0,
    paidIn: 120004,
    paidOut: 21222,
    balance: 98782,
  })
  assert.throws(() => act('pay', { target: id, date: now, amount: '0,01' }))
})
test('Zaštita dvostrukog unosa i zastarjelog obrasca i izričita potvrda drugog računa', () => {
  const { add, act, f } = context()
  const row = add()
  assert.throws(() => add({ name: ' Test   Čakovec ' }), /već postoje/)
  assert.throws(() => add({ confirmDuplicate: 'true' }))
  assert.throws(() => act('record', { ...record, confirmDuplicate: true, version: 0 }), /Osvježi/)
  const other = add({ confirmDuplicate: true })
  assert.notEqual(other.id, row.id)
  assert.equal(other.partnerId, row.partnerId)
  assert.equal(entries(f).length, 2)
})
test('Nevaljan iznos, rok, naziv, smjer ili datum plaćanja odbija se prije unosa', () => {
  const { add, f } = context()
  for (const data of [
    { amount: '0' },
    { amount: '-1' },
    { amount: '1,001' },
    { date: '2026-02-29' },
    { date: '2027-01-01', due: '2027-01-02' },
    { due: '2026-02-01' },
    { paidOn: '2026-02-27' },
    { paidOn: '2026-03-20' },
    { direction: 'debit' },
    { name: '  ' },
    { partnerId: 'other' },
  ])
    assert.throws(() => add(data))
  assert.deepEqual([f.partners, f.entries, f.payments], [[], [], []])
})
test('Ispravak uplate i uklanjanje zapisa ostavljaju trag i ne povećavaju novčani tok', () => {
  const { add, act, f, get } = context()
  const { id } = add({ paidOn: now })
  const payment = f.payments[0]
  assert.throws(() => act('removeRecord', { id }))
  assert.throws(() => add({ id, amount: '100' }))
  assert.throws(() => add({ id, direction: 'in' }))
  act('cancelPayment', { id: payment.id })
  assert.equal(f.cancelledPayments[0].by, 'p2')
  assert.equal(monthStats(get(), '2026-03').paidIn, 0)
  add({ id, amount: '100' })
  assert.equal(register(get())[0].left, 10000)
  act('removeRecord', { id })
  assert.equal(register(get()).length, 0)
  assert.equal(f.entries[0].removed, now)
  assert.throws(() => act('pay', { target: id, date: now, amount: '1' }))
})
test('Nakon preimenovanja klijenta sačuvan je izvorni naziv računa i mogućnost izmjene roka', () => {
  const { act, add } = context()
  const { id, partnerId } = add()
  act('partner', { id: partnerId, name: 'Novi naziv', role: 'Klijent' })
  const revised = add({ id, partnerId, due: now })
  assert.equal(revised.name, record.name)
  assert.equal(revised.partnerId, partnerId)
})
test('Neovlašteni pristup, čitanje i brisanje uz dodijeljeno pravo pisanja', () => {
  const { db, f, act } = context()
  for (const u of ['admin', 'p0', 'p1']) {
    assert.throws(() => financeView(f, db, u, now))
    assert.throws(() => act('record', record, u))
  }
  act('grant', { id: 'p1', access: 'read' })
  assert.throws(() => act('record', record, 'p1'))
  act('grant', { id: 'p1', access: 'write' })
  const r = act('record', record, 'p1')
  assert.throws(() => act('removeRecord', { id: r.id }, 'p0'))
  const p = act('pay', { target: r.id, date: now, amount: '15' }, 'p1')
  act('cancelPayment', { id: p.id }, 'p1')
  act('removeRecord', { id: r.id }, 'p1')
  assert.equal(f.payments.length, 0)
  assert.equal(register(financeView(f, db, 'p1', now)).length, 0)
})
test('Ponuda ima zasebnu valjanost i uvjete plaćanja te ostaje izvan prometa', () => {
  const { act, get } = context()
  const partner = act('partner', { name: 'Primjer', role: 'Klijent' })
  const { id } = act('draft', {
    kind: 'offer',
    partnerId: partner.id,
    conditions: '30 % sada <ostatak>',
    date: now,
    due: '2026-04-04',
    time: '10:00',
    delivery: now,
    method: 'Transakcijski račun',
    operator: 'Direktor',
    rows: [{ name: 'Ispitivanje', unit: 'h', qty: '3', price: '12,50', discount: '10', tax: '25' }],
  })
  act('issue', { id })
  const html = paper(get().docs[0])
  for (const pattern of [/Ponuda P-1/, /Vrijedi do/, /Uvjeti plaćanja/, /30 % sada &lt;ostatak&gt;/, /42,19/])
    assert.match(html, pattern)
  assert.equal(register(get()).length, 0)
  assert.equal(monthStats(get(), '2026-03').issued, 0)
  assert.throws(() => act('pay', { target: id, date: now, amount: '1' }))
})
test('Izvještaj obuhvaća sve zaposlenike, završena gradilišta, minute i stvarno odrađene sate', () => {
  const db = sample(now)
  db.sites[0].closed = true
  const shift = { person: 'p0', site: 's0', day: '2026-03-01', start: '07:00', end: '15:00', worked: 445 }
  db.shifts = [
    shift,
    { ...shift, day: '2026-03-02', site: 's1', worked: 0 },
    { ...shift, day: '2026-03-03', worked: null },
    { ...shift, day: '2026-03-04', worked: 480 },
    { ...shift, day: '2026-02-28', worked: 500 },
    { ...shift, person: 'p1', worked: 400 },
  ]
  db.requests.push({
    group: 'leave',
    kind: 'Bolovanje',
    status: 'Evidentirano',
    author: 'p0',
    from: '2026-03-04',
    to: '2026-03-04',
  })
  const director = { ...view(db, 'p2'), today: now }
  const report = staffSummary(director, {})
  assert.equal(report.list.length, db.people.length)
  const worker = report.list.find((r) => r.p.id === 'p0')
  assert.equal(worker.rows.length, 4)
  assert.equal(worker.total, 445)
  assert.equal(worker.missing, 1)
  assert.equal(worker.days, 1)
  assert.equal(worker.rows[0].siteName, db.sites[0].name)
  assert.equal(report.total, 845)
  const html = staffHours(director, {})
  for (const pattern of [/07:00 – 15:00/, /7 h 25 min/, /14 h 5 min/, /Bolovanje/, /Nije upisano/])
    assert.match(html, pattern)
  assert.equal(
    staffSummary(director, { reportFrom: '2026-02-28', reportTo: '2026-03-01', reportPerson: 'p0' }).total,
    945,
  )
  for (const user of ['p0', 'p1']) assert.throws(() => staffSummary(view(db, user), {}))
})
test('Cijeli mjesec obuhvaća prijestupni dan i ispravno prelazi godinu', () => {
  assert.equal(periodBounds('2024-02').to, '2024-02-29')
  assert.equal(periodBounds('2026-12').to, '2026-12-31')
})

const assign = (db, person, extra = {}, actor = 'p2') =>
  change(
    db,
    actor,
    {
      action: 'assignLeave',
      revision: db.revision,
      kind: 'Slobodan dan',
      from: now,
      to: now,
      person,
      ...extra,
    },
    now,
  )
test('Direktor unosi sve četiri vrste odsutnosti i štiti već upisane sate', () => {
  assert.deepEqual(
    new Set(officeLeaveTypes),
    new Set(['Slobodan dan', 'Godišnji odmor', 'Bolovanje', 'Liječnički pregled']),
  )
  for (const kind of officeLeaveTypes) {
    const db = sample(now)
    db.shifts = [{ person: 'p0', day: now, site: 's0', start: '07:00', end: '15:00', worked: 365 }]
    const notices = assign(db, 'p0', { kind, site: 's0' })
    const worker = { ...view(db, 'p0'), today: now }
    assert.equal(worker.shifts[0].worked, null)
    assert.equal(worker.shifts[0].absence, kind)
    assert.equal(worker.requests[0].status, kind === 'Bolovanje' ? 'Evidentirano' : 'Odobreno')
    assert.equal(worker.requests[0].assignedBy, 'p2')
    assert.ok(notices.some((a) => a.to === 'p0' && a.day === now && a.page === 'schedule'))
    assert.ok(notices.every((n) => !n.text.includes(kind)))
    const lead = view(db, 'p1')
    assert.equal(lead.shifts[0].absence, 'Odsutan')
    assert.equal(lead.requests.length, 0)
    assert.equal(db.shifts[0].worked, 365)
    const r = db.requests[0]
    change(db, 'p2', { action: 'decision', id: r.id, status: 'Poništeno', revision: db.revision }, now)
    assert.equal(view(db, 'p0').shifts[0].worked, 365)
  }
})
test('Dan bez smjene i budući godišnji pojavljuju se u rasporedu radnika, šihtarici i izvještaju', () => {
  const db = sample(now)
  db.shifts = []
  assign(db, 'p0', { from: '2026-03-30', to: '2026-04-04', kind: 'Godišnji odmor' })
  const worker = { ...view(db, 'p0'), today: now }
  const ui = { week: '2026-03-30', month: '2026-04-01' }
  assert.match(schedule(worker, ui), /Godišnji odmor/)
  assert.equal(hourPage(worker, ui).match(/Godišnji odmor/g).length, 4)
  const director = { ...view(db, 'p2'), today: now }
  const report = staffSummary(director, {
    reportPerson: 'p0',
    reportFrom: '2026-03-31',
    reportTo: '2026-04-03',
  })
  assert.equal(report.list[0].rows.length, 4)
  assert.equal(report.list[0].missing, 0)
  assert.equal(report.total, 0)
  assert.equal(db.shifts.length, 0)
  assert.throws(
    () =>
      change(
        db,
        'p2',
        { action: 'shift', person: 'p0', site: 's0', day: '2026-04-01', worked: '', revision: db.revision },
        now,
      ),
    /odsutan/,
  )
})
test('Za tuđu odsutnost trebaju upravljačke ovlasti, valjani zaposlenik i slobodni datumi', () => {
  const db = sample(now)
  for (const user of ['p0', 'p1']) assert.throws(() => assign(db, 'p0', {}, user), { status: 403 })
  assert.throws(() => assign(db, 'admin'))
  assert.throws(() => assign(db, 'p0', { kind: 'Nepoznato' }))
  assert.throws(() => assign(db, 'p0', { to: '2026-03-18' }))
  assert.throws(() => assign(db, 'p0', { to: '2026-02-31' }))
  change(db, 'p0', { action: 'request', kind: 'Godišnji odmor', from: now, to: now }, now)
  assert.throws(() => assign(db, 'p0'), /Već postoji/)
  assert.equal(db.requests.length, 1)
  assign(db, 'p1')
  assert.throws(() => assign(db, 'p1', { from: '2026-03-18', to: now }), /Već postoji/)
})
test('Spremanje ponude daje broj u jednom koraku, a pogreška ne ostavlja djelomičan zapis', () => {
  const { act, f } = context()
  const p = act('partner', { name: 'Test', role: 'Klijent' })
  const request = {
    kind: 'offer',
    partnerId: p.id,
    date: now,
    due: now,
    time: '12:00',
    delivery: now,
    method: 'Transakcijski račun',
    operator: 'Direktor',
    rows: [{ name: 'Ispitivanje', unit: 'h', qty: '2', price: '35', tax: '25' }],
  }
  assert.throws(() => act('offer', { ...request, kind: 'invoice' }))
  assert.throws(() => act('offer', { ...request, rows: [{ ...request.rows[0], price: '0' }] }))
  assert.equal(f.docs.length, 0)
  act('grant', { id: 'p1', access: 'write' })
  assert.throws(() => act('offer', request, 'p1'))
  const revision = f.revision
  const result = act('offer', request)
  assert.match(result.number, /^P-1\//)
  assert.equal(f.revision, revision + 1)
  assert.equal(f.docs.length, 1)
  assert.doesNotMatch(paper(f.docs[0]), /nacrt/i)
  assert.throws(() => act('offer', { ...request, id: result.id }))
  assert.throws(() => act('offer', { ...request, version: revision }))
  assert.equal(f.docs.length, 1)
})
