import test from 'node:test'
import assert from 'node:assert/strict'
import { sample } from './sample.js'
import { change, view } from './model.js'
import { add, monday, duration } from './public/calendar.js'
import { total, hours } from './public/ui.js'

const now = '2026-12-12'
const create = () => sample(now)
const save = (db, who, action, data = {}) => change(db, who, { revision: db.revision, action, ...data }, now)
const deny = (fn, status = 403) => assert.throws(fn, (err) => err.status === status)

test('Radnik vidi isključivo svoje smjene i poslovne kontakte', () => {
  const db = create()
  db.people[3].private = 'ne izvoziti'
  const out = view(db, 'p0')
  assert.ok(out.shifts.length)
  assert.ok(out.shifts.every((s) => s.person === 'p0'))
  assert.deepEqual(Object.keys(out.people[3]).sort(), ['email', 'id', 'job', 'name', 'phone'])
  for (const field of ['vehicles', 'faults', 'notes', 'managed', 'schedulable'])
    assert.equal(out[field].length, 0)
})
test('Radnik ne može mijenjati dozvole, sate, vozila i gradilišta', () => {
  const db = create()
  for (const a of ['site', 'shift', 'removeShift', 'vehicle', 'note', 'report', 'status', 'person'])
    deny(() => save(db, 'p0', a, { vehicle: 'v0', site: 's0', id: 'p0', role: 'director' }))
  assert.equal(db.revision, 0)
})
test('Voditelji upravljaju samo svojim gradilištima i prijavljuju kvar na svom vozilu', () => {
  const db = create()
  save(db, 'p1', 'note', { site: 's0', text: 'Zapis s terena' })
  assert.equal(view(db, 'p1').notes.length, 1)
  assert.equal(view(db, 'p4').notes.length, 0)
  assert.deepEqual(
    view(db, 'p1').vehicles.map((v) => v.id),
    ['v0'],
  )
  deny(() => save(db, 'p1', 'note', { site: 's2', text: 'Krivo' }))
  deny(() => save(db, 'p1', 'report', { vehicle: 'v1', description: 'Krivo' }))
  save(db, 'p1', 'vehicle', { ...db.vehicles[0], km: 54321 })
  assert.equal(db.vehicles[0].km, 54321)
  deny(() => save(db, 'p1', 'vehicle', db.vehicles[1]))
  deny(() => save(db, 'p1', 'vehicle', { ...db.vehicles[0], driver: 'p4' }))
  deny(() => save(db, 'p1', 'person', db.people[1]))
  deny(() => save(db, 'p1', 'report', { vehicle: 'v0', description: '  ' }), 400)
})
test('Prijavu vidi direktor, status vidi voditelj koji je prijavio kvar', () => {
  const db = create()
  save(db, 'p1', 'report', { vehicle: 'v0', description: 'Ne radi klima.' })
  const [f] = view(db, 'p2').faults
  assert.equal(f.author, 'p1')
  for (const who of ['p0', 'p4']) assert.equal(view(db, who).faults.length, 0)
  deny(() => save(db, 'p4', 'status', { id: f.id, status: 'Riješeno' }))
  save(db, 'p1', 'status', { id: f.id, status: 'Riješeno' })
  assert.equal(db.faults[0].status, 'Riješeno')
  for (const status of ['Na servisu', 'Riješeno']) {
    save(db, 'p2', 'status', { id: f.id, status })
    assert.equal(view(db, 'p1').faults[0].status, status)
  }
})
test('Voditelj evidentira sate radnicima na svom gradilištu, bez promjene tuđih zapisa', () => {
  const db = create()
  save(db, 'p1', 'workday', { site: 's0', day: now, start: '06:00', end: '14:30' })
  const shift = { day: now, site: 's0', person: 'p0', worked: 495 }
  save(db, 'p1', 'shift', shift)
  const list = view(db, 'p0').shifts.filter((s) => s.day === now)
  assert.equal(list.length, 1)
  assert.equal(hours(total(list)), '8 h 15 min')
  assert.equal(duration(list[0]), 510)
  deny(() => save(db, 'p4', 'shift', { ...shift, site: 's2' }))
  deny(() => save(db, 'p1', 'shift', { ...shift, site: 's2' }))
  save(db, 'p1', 'shift', { ...shift, person: 'p2' })
  assert.equal(db.shifts.find((s) => s.person === 'p2' && s.day === now).worked, 495)
  deny(() => save(db, 'p4', 'removeShift', shift))
  save(db, 'p2', 'removeShift', shift)
  assert.equal(view(db, 'p0').shifts.filter((s) => s.day === now).length, 0)
})
test('Bez negativnih sati, lažnih datuma i dvostrukih smjena, budući sati su plan', () => {
  const db = create()
  save(db, 'p1', 'workday', { site: 's0', day: now, start: '06:00', end: '14:30' })
  const shift = { day: now, site: 's0', person: 'p0', worked: 495 }
  for (const part of [
    { day: '2026-02-31' },
    { worked: -10 },
    { end: '05:15' },
    { worked: 1441 },
    { start: '33:00' },
  ])
    deny(() => save(db, 'p2', 'shift', { ...shift, ...part }), 400)
  const next = { ...shift, day: add(now, 1), worked: '' }
  save(db, 'p2', 'shift', { ...next, worked: 425 })
  const plan = view(db, 'p0', now).shifts.find((r) => r.day === next.day)
  assert.equal(plan.planned, 425)
  assert.equal(plan.worked, null)
  assert.equal(view(db, 'p0', next.day).shifts.find((r) => r.day === next.day).worked, 425)
  save(db, 'p2', 'shift', next)
  assert.equal(view(db, 'p0').shifts.filter((s) => s.day === next.day).length, 1)
})
test('Direktor vidi i uređuje sva gradilišta, vozila, zaposlenike i uloge', () => {
  const db = create()
  assert.equal(view(db, 'p2').managed.length, db.sites.length)
  assert.equal(view(db, 'p2').vehicles.length, db.vehicles.length)
  save(db, 'p2', 'person', { ...db.people[3], role: 'lead' })
  save(db, 'p2', 'site', { ...db.sites[2], lead: 'p3' })
  save(db, 'p2', 'vehicle', { ...db.vehicles[1], driver: 'p3', service: '2027-01-02' })
  const out = view(db, 'p3')
  assert.deepEqual(out.managed, ['s2'])
  assert.equal(out.vehicles[0].service, '2027-01-02')
  deny(() => save(db, 'p2', 'person', { ...db.people[2], role: 'worker' }), 400)
  deny(() => save(db, 'p2', 'person', { ...db.people[3], role: 'worker' }), 400)
})
test('Zastarjeli obrazac ne prepisuje novije podatke', () => {
  const db = create()
  save(db, 'p2', 'site', { ...db.sites[1], phase: 'Primopredaja' })
  deny(() => save(db, 'p2', 'site', { ...db.sites[1], phase: 'Radovi', revision: 0 }), 409)
  assert.equal(db.sites[1].phase, 'Primopredaja')
})
test('Tjedan počinje u ponedjeljak i preko nove godine i promjene sata', () => {
  assert.equal(monday('2027-01-03'), '2026-12-28')
  assert.equal(add('2026-03-29', 1), '2026-03-30')
  assert.equal(add('2026-10-25', 1), '2026-10-26')
})

test('Administrator nije zaposlenik, ima potpuni pristup i nema osobne sate', () => {
  const db = create()
  const out = view(db, 'admin')
  assert.equal(out.me.role, 'admin')
  assert.ok(out.director)
  assert.ok(!out.people.some((p) => p.id === 'admin'))
  assert.ok(!out.schedulable.includes('admin'))
  save(db, 'admin', 'vehicle', { ...db.vehicles[0], driver: 'p4' })
  assert.equal(view(db, 'p4').vehicles.length, 2)
  deny(() => save(db, 'admin', 'request', { kind: 'Alat', description: 'Metar' }))
})
test('Voditelj unosi vlastite sate i mijenja radnika i za ranije mjesece', () => {
  const db = create()
  const shift = { site: 's0', day: now, person: 'p1', worked: 540 }
  save(db, 'p1', 'shift', shift)
  assert.equal(view(db, 'p1').shifts.find((s) => s.person === 'p1' && s.day === now).worked, 540)
  save(db, 'p1', 'shift', { ...shift, person: 'p5', original: 'p0' })
  assert.ok(!view(db, 'p0').shifts.some((s) => s.day === now))
  assert.equal(view(db, 'p5').shifts.find((s) => s.day === now).worked, 540)
  const replace = { ...shift, person: 'p3', original: 'p5', worked: 420 }
  deny(() => save(db, 'p1', 'shift', replace), 400)
  save(db, 'p1', 'shift', { ...replace, swap: true })
  assert.equal(view(db, 'p3').shifts.find((s) => s.day === now).worked, 420)
  assert.equal(view(db, 'p5').shifts.find((s) => s.day === now).worked, null)
  deny(() => save(db, 'p1', 'shift', { ...shift, person: 'p7', day: add(now, 1) }))
  save(db, 'p1', 'shift', { ...shift, day: '2026-11-12' })
  save(db, 'p1', 'shift', { ...shift, day: '2026-11-11' })
  assert.equal(db.shifts.find((x) => x.person === 'p1' && x.day === '2026-11-11').worked, 540)
  save(db, 'p2', 'shift', { ...shift, day: '2026-11-11' })
})
test('Završetak uklanja gradilište i pristup voditelju, čuva zbroj za direktora', () => {
  const db = create()
  save(db, 'p1', 'note', { site: 's0', text: 'Dovršeno' })
  save(db, 'p2', 'contact', { site: 's0', company: 'Investitor', name: 'Ana', phone: '+385 00 000 00' })
  const sum = total(view(db, 'p2').shifts.filter((x) => x.site === 's0'))
  deny(() => save(db, 'p1', 'complete', { id: 's0' }))
  save(db, 'p2', 'complete', { id: 's0' })
  const lead = view(db, 'p1')
  assert.ok(!lead.managed.includes('s0'))
  assert.equal(lead.notes.length, 0)
  assert.equal(lead.contacts.length, 0)
  deny(() => save(db, 'p1', 'note', { site: 's0', text: 'Promjena' }))
  const director = view(db, 'p2')
  assert.equal(director.sites[0].closed, now)
  assert.equal(director.notes.length, 1)
  assert.equal(total(director.shifts.filter((x) => x.site === 's0')), sum)
  assert.ok(!director.shifts.some((s) => s.site === 's0' && s.day > now))
})
test('Uprava i dodijeljeni voditelji mogu dodati dokumente, fotografije i bilješke', () => {
  const db = create()
  save(db, 'admin', 'site', { ...db.sites[0], others: ['p4'] })
  const upload = (uid, kind) => change(db, uid, { action: 'upload', site: 's0' }, now, { id: kind, kind })
  upload('p1', 'document')
  assert.equal(view(db, 'p1').files[0].author, 'p1')
  save(db, 'p1', 'removeFile', { id: 'document' })
  deny(() => change(db, 'p4', { action: 'upload', site: 's1' }, now, { id: 'doc', kind: 'document' }))
  deny(() => upload('p0', 'photo'))
  upload('p2', 'document')
  upload('p1', 'photo')
  save(db, 'p4', 'note', { text: 'Primljeno', site: 's0' })
  assert.equal(view(db, 'p4').files.length, 2)
  assert.equal(view(db, 'p0').files.length, 0)
  assert.ok(view(db, 'p1').alerts.some((a) => a.tab === 'notes'))
  deny(() => save(db, 'p1', 'removeFile', { id: 'document' }))
})
test('Narudžba s više jedinica ide samo upravi i podnositelju', () => {
  const db = create()
  save(db, 'admin', 'site', { ...db.sites[0], others: ['p4'] })
  const rows = [
    { name: 'Kabel', amount: '2,5', unit: 'm' },
    { name: 'Prekidač', amount: 3, unit: 'kom' },
  ]
  deny(() => save(db, 'p1', 'order', { site: 's0', rows: [{ ...rows[0], amount: -1 }] }), 400)
  deny(() => save(db, 'p0', 'order', { site: 's0', rows }))
  save(db, 'p1', 'order', { site: 's0', rows })
  const [r] = view(db, 'p2').requests
  assert.equal(r.rows[0].amount, 2.5)
  assert.equal(r.rows[1].amount, 3)
  assert.equal(view(db, 'p4').requests.length, 0)
  assert.ok(!view(db, 'p4').alerts.some((a) => a.group === 'material'))
  assert.ok(view(db, 'p2').alerts.some((a) => a.group === 'material'))
  deny(() => save(db, 'p1', 'decision', { id: r.id, status: 'Odobreno' }))
  save(db, 'p2', 'decision', { id: r.id, status: 'Odobreno' })
  assert.equal(view(db, 'p1').requests[0].status, 'Odobreno')
  assert.ok(view(db, 'p1').alerts.some((a) => a.tab === 'materials'))
})
test('Bolovanje je odmah u evidenciji, ne zbraja se kao rad i vidljivo je samo ovlaštenima', () => {
  const db = create()
  const from = add(now, -1)
  const row = (uid) => view(db, uid).shifts.find((s) => s.person === 'p0' && s.day === from)
  save(db, 'p0', 'request', { kind: 'Bolovanje', from, to: now })
  assert.equal(row('p0').absence, 'Bolovanje')
  assert.equal(row('p1').absence, 'Odsutan')
  assert.equal(row('p2').worked, null)
  assert.equal(view(db, 'p1').requests.length, 0)
  deny(() => save(db, 'p0', 'request', { kind: 'Godišnji odmor', from, to: now }), 400)
  save(db, 'p2', 'decision', { id: db.requests[0].id, status: 'Poništeno' })
  assert.equal(row('p0').worked, 480)
})
test('Slobodan dan i godišnji zahtijevaju odobrenje, korisnik dobiva odluku', () => {
  for (const kind of ['Slobodan dan', 'Godišnji odmor']) {
    const db = create()
    save(db, 'p0', 'request', { kind, from: now, to: now })
    const id = db.requests[0].id
    assert.equal(view(db, 'p0').shifts.find((s) => s.day === now).absence, undefined)
    deny(() => save(db, 'p0', 'decision', { id, status: 'Odobreno' }))
    save(db, 'p2', 'decision', { id, status: 'Odobreno' })
    assert.equal(view(db, 'p0').shifts.find((s) => s.day === now).absence, kind)
    assert.ok(view(db, 'p0').alerts.some((n) => !n.read))
    save(db, 'p0', 'read')
    assert.ok(view(db, 'p0').alerts.every((n) => n.read))
  }
})
test('Oprema se prikazuje samo vlasniku i upravi', () => {
  const db = create()
  for (const kind of ['Odjeća', 'Obuća', 'Alat']) save(db, 'p0', 'request', { kind, description: 'Primjer' })
  for (const uid of ['p0', 'p2', 'admin']) assert.equal(view(db, uid).requests.length, 3)
  assert.equal(view(db, 'p1').requests.length, 0)
})
test('Voditelj dobiva promjenu dostupnosti samo za svoju smjenu bez zdravstvenih detalja', () => {
  const db = create()
  save(db, 'p0', 'request', { kind: 'Bolovanje', from: now, to: now })
  const out = view(db, 'p1')
  assert.ok(out.alerts.some((a) => a.site === 's0' && a.tab === 'agenda'))
  assert.ok(!JSON.stringify(out).includes('Bolovanje'))
  assert.equal(view(db, 'p4').alerts.length, 0)
})

const daily = { site: 's0', day: now }
const gathering = { ...daily, at: '06:35', place: 'Ulaz B' }
const helper = { ...daily, person: 'p4' }
const assignedToday = (db, person) => db.shifts.find((x) => x.day === now && x.person === person)

test('Radno vrijeme je zajedničko za jedan dan, stvarni sati ostaju pojedinačni', () => {
  const db = create()
  delete db.plans
  delete db.invites
  assert.deepEqual(view(db, 'p1').plans, [])
  const plan = { ...daily, start: '06:15', end: '14:30' }
  const otherSitesAndDays = () => db.shifts.filter((x) => x.day !== now || x.site !== 's0')
  const before = structuredClone(otherSitesAndDays())
  deny(() => save(db, 'p0', 'workday', plan))
  deny(() => save(db, 'p4', 'workday', plan))
  deny(() => save(db, 'p1', 'workday', { ...plan, end: '06:15' }), 400)
  save(db, 'p1', 'shift', { ...daily, person: 'p0', worked: 415 })
  save(db, 'p1', 'workday', plan)
  save(db, 'p1', 'shift', { ...daily, person: 'p5', worked: 380 })
  for (const id of ['p0', 'p1', 'p3', 'p5']) {
    const row = assignedToday(db, id)
    assert.equal(row.start, plan.start)
    assert.equal(row.end, plan.end)
  }
  assert.deepEqual(otherSitesAndDays(), before)
  assert.equal(assignedToday(db, 'p0').worked, 415)
  assert.equal(assignedToday(db, 'p5').worked, 380)
  deny(() => save(db, 'p2', 'shift', { ...plan, person: 'p0', start: '06:20', worked: 300 }), 409)
  assert.equal(assignedToday(db, 'p0').worked, 415)
})

test('Okupljanje je neobavezno, vidljivo članovima svoje ekipe i vrijedi samo za odabrani dan', () => {
  const db = create()
  assert.deepEqual(view(db, 'p0').meetings, [])
  deny(() => save(db, 'p4', 'meeting', gathering))
  deny(() => save(db, 'p0', 'meeting', gathering))
  deny(() => save(db, 'p1', 'meeting', { ...gathering, at: '24:20' }), 400)
  deny(() => save(db, 'p1', 'meeting', { ...gathering, place: '   ' }), 400)
  save(db, 'p2', 'meeting', gathering)
  const alert = view(db, 'p1').alerts[0]
  assert.equal(alert.tab, 'agenda')
  assert.equal(alert.day, now)
  assert.equal(alert.site, 's0')
  for (const id of ['p0', 'p3', 'p5']) {
    const person = view(db, id)
    assert.equal(person.meetings.length, 1)
    assert.equal(person.meetings[0].place, gathering.place)
    assert.equal(person.meetings[0].day, now)
    assert.equal(person.alerts[0].page, 'schedule')
    assert.deepEqual(person.plans, [])
  }
  assert.deepEqual(view(db, 'p6').meetings, [])
  assert.deepEqual(view(db, 'p6').alerts, [])
  save(db, 'p1', 'meeting', { ...gathering, site: 's1', place: 'Drugo gradilište' })
  assert.equal(view(db, 'p0').meetings.length, 1)
  save(db, 'p1', 'meeting', { ...gathering, at: '06:40' })
  save(db, 'p1', 'workday', { ...daily, start: '07:10', end: '15:10' })
  assert.equal(view(db, 'p0').meetings[0].at, '06:40')
  save(db, 'p1', 'removeMeeting', daily)
  assert.deepEqual(view(db, 'p0').meetings, [])
  assert.match(view(db, 'p0').alerts[0].text, /otkazano/)
  assert.equal(assignedToday(db, 'p0').start, '07:10')
})

test('Slobodnog voditelja moguće je dodati na samo jedan dan bez promjene voditelja, ekipe i ovlasti', () => {
  const db = create()
  delete db.invites
  const future = { ...helper, day: add(now, 1) }
  const sites = structuredClone(db.sites)
  deny(() => save(db, 'p0', 'guest', future))
  deny(() => save(db, 'p1', 'guest', { ...future, site: 's2' }))
  deny(() => save(db, 'p1', 'guest', { ...future, person: 'p3' }), 400)
  deny(() => save(db, 'p1', 'guest', { ...future, person: 'p1' }), 400)
  save(db, 'p1', 'workday', { ...future, start: '08:10', end: '15:45' })
  save(db, 'p1', 'meeting', { ...gathering, day: future.day })
  save(db, 'p1', 'guest', future)
  const guest = view(db, 'p4')
  assert.deepEqual(guest.managed, ['s2'])
  assert.deepEqual(db.sites, sites)
  assert.equal(guest.meetings[0].day, future.day)
  assert.equal(guest.shifts.filter((x) => x.guest).length, 1)
  assert.equal(guest.shifts.find((x) => x.guest).start, '08:10')
  assert.equal(assignedToday(db, 'p4').site, 's2')
  deny(() => save(db, 'p4', 'note', { site: 's0', text: 'Poruka' }))
  deny(() => save(db, 'p4', 'meeting', { ...gathering, day: future.day }))
  deny(() => save(db, 'p1', 'guest', future), 400)
  save(db, 'p1', 'guestHours', { ...future, worked: 360 })
  assert.equal(view(db, 'p4', now).shifts.find((x) => x.day === future.day).planned, 360)
  save(db, 'p1', 'removeShift', future)
  assert.deepEqual(view(db, 'p4').meetings, [])
  assert.deepEqual(db.sites, sites)
})

test('Premještaj voditelja vrijedi odmah i samo za odabrani dan', () => {
  const db = create()
  const prior = db.shifts
    .filter((s) => s.person === 'p4' && s.day !== now)
    .map((s) => [s.site, s.day, s.worked])
  save(db, 'p1', 'guest', helper)
  assert.equal(view(db, 'p4').invites.length, 0)
  assert.equal(view(db, 'p4').alerts[0].day, now)
  assert.equal(db.sites[0].lead, 'p1')
  assert.equal(db.sites[2].lead, 'p4')
  assert.deepEqual(view(db, 'p4').managed, ['s2'])
  assert.deepEqual(
    db.shifts.filter((s) => s.person === 'p4' && s.day !== now).map((s) => [s.site, s.day, s.worked]),
    prior,
  )
  deny(() => save(db, 'p1', 'guest', helper), 400)
  assert.equal(assignedToday(db, 'p4').site, 's0')
  assert.equal(db.shifts.filter((x) => x.person === 'p4' && x.day === now).length, 1)
  deny(() => save(db, 'p0', 'guestHours', { ...helper, worked: 240 }))
  deny(() => save(db, 'p4', 'guestHours', { ...daily, person: 'p0', worked: 240 }))
  save(db, 'p4', 'guestHours', { ...helper, worked: 345 })
  assert.equal(assignedToday(view(db, 'p1'), 'p4').worked, 345)
  save(db, 'p1', 'guestHours', { ...helper, worked: 375 })
  assert.equal(total(view(db, 'p2').shifts.filter((x) => x.site === 's0' && x.day === now)), 375)
})

test('Ranije spremljen odbijen ili povučen poziv čuva prvotni raspored i ne može se ponovno prihvatiti', () => {
  const db = create()
  const original = structuredClone(db.shifts)
  db.invites.push({ ...helper, id: 'raniji', from: 's2', author: 'p1' })
  save(db, 'p4', 'guestReply', { id: db.invites[0].id, reply: 'decline' })
  assert.equal(db.invites.length, 0)
  db.invites.push({ ...helper, id: 'raniji', from: 's2', author: 'p1' })
  const { id } = db.invites[0]
  save(db, 'p1', 'cancelInvite', { id })
  deny(() => save(db, 'p4', 'guestReply', { id, reply: 'accept' }), 404)
  assert.deepEqual(db.shifts, original)
  db.invites.push({ ...helper, id: 'raniji', from: 's2', author: 'p1' })
  save(db, 'p2', 'complete', { id: 's0' })
  assert.deepEqual(view(db, 'p4').invites, [])
})
test('Ispomoć ne prepisuje ranije evidentirane sate ni odsutnost', () => {
  const db = create()
  save(db, 'p4', 'shift', { ...helper, site: 's2', worked: 450 })
  save(db, 'p1', 'guest', helper)
  assert.equal(assignedToday(db, 'p4').worked, null)
  assert.equal(view(db, 'p4').pastWork[0].worked, 450)
  assert.equal(view(db, 'p4').pastWork[0].site, 's2')
  assert.equal(view(db, 'p1').pastWork.length, 0)
  deny(() => save(db, 'p4', 'guestHours', { ...helper, worked: 1000 }), 400)
  const tomorrow = add(now, 1)
  save(db, 'p4', 'request', { kind: 'Bolovanje', from: tomorrow, to: tomorrow })
  deny(() => save(db, 'p1', 'guest', { ...helper, day: tomorrow }), 400)
})

test('Rokove i napomene uređuju uprava i samo zaduženi voditelj', () => {
  const db = create()
  const item = {
    vehicle: 'v0',
    name: 'Zamjena guma',
    due: add(now, 7),
    at: '09:45',
    note: 'Ključeve ostaviti u servisu.',
  }
  deny(() => save(db, 'p4', 'vehicleInfo', item))
  for (const invalid of [
    { name: '' },
    { due: '' },
    { at: '26:00' },
    { due: '2026-02-31' },
    { note: 123 },
    { due: '', at: '', note: '' },
  ]) {
    deny(() => save(db, 'p2', 'vehicleInfo', { ...item, ...invalid }), 400)
  }
  save(db, 'p2', 'vehicleInfo', item)
  const { id } = db.vehicles[0].info[0]
  assert.equal(view(db, 'p1').vehicles[0].info[0].note, item.note)
  assert.equal(view(db, 'p1').alerts[0].vehicle, 'v0')
  assert.ok(!JSON.stringify(view(db, 'p4')).includes(item.note))
  save(db, 'p1', 'vehicleInfo', { ...item, id, note: 'Novi termin' })
  assert.equal(db.vehicles[0].info[0].note, 'Novi termin')
  deny(() => save(db, 'p4', 'removeVehicleInfo', { ...item, id }))
  deny(() => save(db, 'p4', 'toggleVehicleInfo', { ...item, id }))
  deny(() => save(db, 'p2', 'vehicleInfo', { ...item, id, vehicle: 'v1' }), 404)
  save(db, 'p2', 'toggleVehicleInfo', { ...item, id })
  assert.ok(db.vehicles[0].info[0].done)
  save(db, 'admin', 'vehicleInfo', { ...item, id, due: add(now, 8) })
  assert.equal(db.vehicles[0].info[0].done, false)
  save(db, 'p2', 'vehicleInfo', { vehicle: 'v0', name: 'Predaja vozila', note: 'Na parkiralištu.' })
  save(db, 'p2', 'vehicle', { ...db.vehicles[0], driver: 'p4' })
  assert.equal(view(db, 'p1').vehicles.length, 0)
  assert.equal(view(db, 'p1').alerts.length, 0)
  assert.equal(view(db, 'p4').vehicles[0].info.length, 2)
  save(db, 'p2', 'removeVehicleInfo', { ...item, id })
  assert.equal(db.vehicles[0].info[0].name, 'Predaja vozila')
})
