import test from 'node:test'
import assert from 'node:assert/strict'
import { change, view } from './model.js'
import { sample } from './sample.js'
import { add } from './public/calendar.js'
import { workedMinutes, canRetry } from './public/edits.js'
import { dayAgenda, dayEditor } from './public/day.js'
import { materialRow } from './public/requests.js'
import { analytics } from './public/sites.js'

const today = '2026-12-12'
const create = () => sample(today)
const snapshot = (db, uid = 'p1') => structuredClone({ ...view(db, uid), today })
const save = (db, who, action, data = {}) =>
  change(db, who, { revision: db.revision, action, ...data }, today)
const current = { site: 's0', day: today, person: 'p0', original: 'p0' }
const denied = (fn, status = 403) => assert.throws(fn, (e) => e.status === status)
const workerRow = (db) => db.shifts.find((r) => r.person === 'p0' && r.day === today)

test('Unos sati prihvaća decimalni zarez i točku te razlikuje nulu i prazan zapis', () => {
  for (const [text, mins] of [
    [' 7,5 ', 450],
    ['7.50', 450],
    ['0,25', 15],
    ['24', 1440],
    ['0', 0],
    ['', ''],
  ])
    assert.equal(workedMinutes(text), mins)
  for (const text of ['7,2.5', '2e1', '24,01', '-1', '1,234', '7:50', '75', 'NaN'])
    assert.throws(() => workedMinutes(text))
  for (let minutes = 0; minutes <= 1440; minutes++)
    assert.equal(workedMinutes((minutes / 60).toFixed(2)), minutes)
})
test('Obrasci zadržavaju zarez, a izračun narudžbe čuva do tri decimale', () => {
  const db = create()
  const state = snapshot(db)
  const form = dayEditor(state, { day: today }, state.sites[0], 'shift', 'p0')[1]
  for (const html of [materialRow(), form]) {
    assert.match(html, /inputmode="decimal"/)
    assert.doesNotMatch(html, /type="number"/)
  }
  const request = (amount) =>
    save(db, 'p1', 'order', { site: 's0', rows: [{ name: 'Kabel', unit: 'm', amount }] })
  request(' 12,5 ')
  assert.equal(db.requests[0].rows[0].amount, 12.5)
  request('0.035')
  assert.equal(db.requests[0].rows[0].amount, 0.035)
  for (const amount of ['0', '-1', '1,2.3', '1,2345']) denied(() => request(amount), 400)
})

test('Upis sati može se ponoviti nakon neovisne promjene, ali nikad nakon promjene istih sati, korisnika ili radnog vremena', () => {
  const db = create()
  const data = { ...current, action: 'shift', worked: 420 }
  const before = snapshot(db)
  save(db, 'p0', 'request', { kind: 'Alat', description: 'Metar' })
  const after = snapshot(db)
  assert.ok(canRetry(before, after, data))
  assert.ok(!canRetry(before, snapshot(db, 'p2'), data))
  assert.ok(!canRetry(before, { ...after, today: add(today, 1) }, data))
  assert.ok(!canRetry(before, after, { action: 'complete', id: 's0' }))
  save(db, 'p1', 'shift', { ...current, person: 'p3', original: 'p3', worked: 400 })
  assert.ok(canRetry(before, snapshot(db), data))
  save(db, 'p2', 'shift', { ...current, worked: 390 })
  assert.ok(!canRetry(before, snapshot(db), data))
  const previous = snapshot(db)
  save(db, 'p1', 'workday', { ...current, start: '08:00', end: '16:00' })
  assert.ok(!canRetry(previous, snapshot(db), data))
})
test('Zastarjela zamjena radnika ili druga odluka o istom zahtjevu ne prepisuju noviju odluku', () => {
  const db = create()
  save(db, 'p0', 'request', { kind: 'Obuća', description: 'Broj 44' })
  const id = db.requests[0].id
  const previous = snapshot(db, 'p2')
  const lead = snapshot(db)
  save(db, 'p2', 'decision', { id, status: 'Odobreno' })
  assert.equal(canRetry(previous, snapshot(db, 'p2'), { id, action: 'decision' }), false)
  save(db, 'p2', 'shift', { ...current, person: 'p3', original: 'p3', worked: 410 })
  assert.equal(canRetry(lead, snapshot(db), { ...current, action: 'shift', person: 'p3', swap: true }), false)
})

test('Sati pod oznakom bolovanja ne mogu se obrisati ni prenijeti na drugog, a nakon poništenja ponovno su u zbroju', () => {
  const db = create()
  save(db, 'p1', 'shift', { ...current, worked: 435 })
  save(db, 'p0', 'request', { kind: 'Bolovanje', from: today, to: today })
  const lead = snapshot(db)
  const agenda = dayAgenda(lead, { day: today }, lead.sites[0])
  assert.match(agenda, /Ekipa · 2/)
  assert.match(agenda, /Odsutan/)
  assert.doesNotMatch(agenda, /Bolovanje/)
  const form = dayEditor(lead, { day: today }, lead.sites[0], 'shift', 'p0')[1]
  assert.doesNotMatch(form, /name="actual"|confirmRemove/)
  denied(() => save(db, 'p1', 'removeShift', current), 400)
  denied(() => save(db, 'p1', 'shift', { ...current, person: 'p5', worked: '' }), 400)
  assert.equal(workerRow(db).worked, 435)
  assert.equal(workerRow(view(db, 'p2')).worked, null)
  save(db, 'p2', 'decision', { id: db.requests[0].id, status: 'Poništeno' })
  assert.equal(workerRow(view(db, 'p0')).worked, 435)
})
test('Odsutnu osobu se ne može rasporediti, a zauzetog radnika se može premjestiti', () => {
  const db = create()
  const form = () => {
    const state = snapshot(db)
    return dayEditor(state, { day: today }, state.sites[0], 'shift', '')[1]
  }
  assert.match(form(), /Filip Babić/)
  save(db, 'p5', 'request', { kind: 'Bolovanje', from: today, to: today })
  assert.doesNotMatch(form(), /Filip Babić/)
  assert.equal(snapshot(db, 'p6').unavailable.length, 0)
  save(db, 'p2', 'decision', { id: db.requests[0].id, status: 'Poništeno' })
  save(db, 'p2', 'shift', { site: 's2', person: 'p5', day: today, worked: '' })
  assert.match(form(), /Filip Babić · premjesti/)
  const lead = snapshot(db)
  assert.ok(!lead.shifts.some((s) => s.site === 's2'))
  assert.ok(!lead.sites.some((s) => s.id === 's2'))
  assert.ok(!JSON.stringify(lead).includes('Bolovanje'))
})
test('Voditelj upisuje sate radniku kojeg je direktor dodao samo za taj dan bez izmjene njegove stalne ekipe', () => {
  const db = create()
  const extra = { site: 's2', person: 'p5', day: today }
  save(db, 'p2', 'shift', { ...extra, worked: '', original: '' })
  const lead = snapshot(db, 'p4')
  assert.match(dayAgenda(lead, { day: today }, lead.sites[0]), /assignedHours/)
  assert.ok(!lead.sites[0].allowed.includes('p5'))
  save(db, 'p4', 'assignedHours', { ...extra, worked: 420 })
  const assigned = view(db, 'p5').shifts.find((r) => r.day === today)
  assert.equal(assigned.worked, 420)
  assert.equal(assigned.site, 's2')
  denied(() => save(db, 'p1', 'removeShift', extra))
  denied(() => save(db, 'p1', 'assignedHours', { ...extra, worked: 120 }))
  denied(() => save(db, 'p5', 'assignedHours', { ...extra, worked: 120 }))
  denied(() => save(db, 'p4', 'assignedHours', { ...extra, person: 'p4', worked: 120 }))
  denied(() => save(db, 'p4', 'assignedHours', { ...extra, day: add(today, -1), worked: 120 }))
  assert.ok(!db.sites[2].team.includes('p5'))
  save(db, 'p4', 'removeShift', extra)
  assert.ok(!db.shifts.some((s) => s.person === 'p5' && s.day === today))
})
test('Dodavanje osobe u novi raspored ne uklanja već unesene sate na drugom gradilištu', () => {
  const db = create()
  save(db, 'p1', 'shift', { ...current, worked: 450 })
  denied(() => save(db, 'p2', 'shift', { ...current, site: 's1', original: '', worked: '' }), 409)
  assert.equal(workerRow(db).worked, 450)
  assert.equal(workerRow(db).site, 's0')
})

test('Imenovanje glavnog voditelja ukida buduću oznaku ispomoći i zastarjele pozive', () => {
  const db = create()
  const guest = { person: 'p4', site: 's0' }
  save(db, 'p1', 'guest', { ...guest, day: today })
  save(db, 'p1', 'guest', { ...guest, day: add(today, 1) })
  assert.equal(db.invites.length, 0)
  db.invites.push({ ...guest, id: 'stari', day: add(today, 2), author: 'p1' })
  save(db, 'p2', 'site', { ...db.sites[0], lead: 'p4' })
  assert.equal(snapshot(db, 'p4').invites.length, 0)
  assert.ok(!db.shifts.some((s) => s.site === 's0' && s.person === 'p4' && s.guest))
})
test('Analitika s filtriranjem po mjesecu ne gubi sate prilikom zatvaranja gradilišta', () => {
  const db = create()
  db.shifts = []
  save(db, 'p1', 'shift', { ...current, original: '', worked: 435 })
  const html = (statsMonth) => analytics(snapshot(db, 'p2'), { statsMonth })
  assert.match(html('2026-12'), /class="sum"><strong>7 h 15 min/)
  assert.match(html('2026-11'), /class="sum"><strong>0 h/)
  save(db, 'p2', 'complete', { id: 's0' })
  assert.match(html(''), /Završena gradilišta<\/span><strong>7 h 15 min/)
  assert.match(html('2026-12'), /class="sum"><strong>7 h 15 min/)
})
