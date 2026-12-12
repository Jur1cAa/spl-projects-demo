import test from 'node:test'
import assert from 'node:assert/strict'
import { sample } from './sample.js'
import { change, view } from './model.js'
import { vtrMinutes } from './public/vtr.js'

const now = '2026-12-12',
  next = '2026-12-13'
const save = (db, who, action, data = {}) => change(db, who, { revision: db.revision, action, ...data }, now)
const deny = (fn, status = 403) => assert.throws(fn, (err) => err.status === status)
const at = (site, day = now, person = 'p0') => ({ site, day, person })
const setup = (worked = null) => {
  const db = sample(now)
  db.shifts = [now, next].map((day) => ({
    ...at('s0', day),
    start: '07:00',
    end: '15:00',
    worked: day === now ? worked : null,
  }))
  return db
}
const request = {
  site: 's0',
  title: 'Dodatna rasvjeta',
  description: 'Dovod i montaža',
  requested: now,
  requestedBy: 'Investitor',
  state: 'requested',
  rows: [],
}
const done = {
  ...request,
  state: 'done',
  completed: now,
  worked: vtrMinutes('3,5'),
  rows: [{ name: 'Kabel', amount: '7,125', unit: 'm' }],
}

test('Prijenos za sutra ostavlja prvom voditelju upis sati za danas i obavještava obje ekipe', () => {
  const db = setup()
  const second = view(db, 'p4')
  assert.ok(second.schedulable.includes('p0'))
  assert.deepEqual(
    second.reserved.find((r) => r.day === next),
    { person: 'p0', day: next },
  )
  const recipients = save(db, 'p4', 'assignDay', at('s2', next)).map((x) => x.to)
  for (const id of ['p1', 'p2', 'p0']) assert.ok(recipients.includes(id))
  assert.equal(db.shifts.length, 2)
  assert.equal(db.shifts[1].site, 's2')
  save(db, 'p1', 'assignedHours', { ...at('s0'), worked: 450 })
  assert.equal(db.shifts[0].worked, 450)
  deny(() => save(db, 'p1', 'assignedHours', { ...at('s2', next), worked: 300 }))
  deny(() => save(db, 'p0', 'assignDay', at('s0', next)))
  deny(() => save(db, 'p1', 'assignDay', { ...at('s0', next), revision: 0 }), 409)
})
test('Po povratku na prvo gradilište isti se sati ne broje dvaput, zbroj je najviše 24 sata', () => {
  const db = setup(180)
  save(db, 'p4', 'assignDay', { ...at('s2'), worked: 240 })
  assert.equal(db.pastWork[0].worked, 180)
  assert.equal(view(db, 'p4').pastWork.length, 0)
  assert.equal(view(db, 'p0').pastWork.length, 1)
  deny(() => save(db, 'p4', 'assignedHours', { ...at('s2'), worked: 1261 }), 400)
  deny(() => save(db, 'p1', 'priorHours', { ...at('s0'), worked: 1201 }), 400)
  save(db, 'p1', 'priorHours', { ...at('s0'), worked: 200 })
  save(db, 'p1', 'assignDay', at('s0'))
  assert.equal(db.pastWork.length, 1)
  assert.equal(db.pastWork[0].worked, 240)
  assert.equal(db.shifts[0].worked, 200)
  assert.equal(db.shifts[0].site, 's0')
  assert.equal(db.shifts.length, 2)
})
test('Premještaj čuva i izričitu nulu te radi sa starom strukturom baze', () => {
  const db = setup(0)
  delete db.pastWork
  delete db.vtrs
  save(db, 'p4', 'assignDay', at('s2'))
  assert.equal(db.pastWork[0].worked, 0)
  assert.equal(db.shifts[0].worked, null)
  save(db, 'p1', 'vtr', request)
  assert.equal(view(db, 'p2').vtrs.length, 1)
})
test('Direktor mijenja stalnu ekipu bez prepisivanja postojećeg dnevnog rasporeda', () => {
  const db = setup()
  save(db, 'p2', 'site', { ...db.sites[2], team: ['p0', 'p6', 'p7'] })
  assert.deepEqual(
    db.sites.filter((s) => s.team.includes('p0')).map((s) => s.id),
    ['s2'],
  )
  assert.equal(view(db, 'p1').shifts[0].hoursOnly, true)
  save(db, 'p1', 'assignedHours', { ...at('s0'), worked: 435 })
  assert.equal(db.shifts[0].worked, 435)
})
test('Ispomoć drugog voditelja odmah vrijedi za jedan dan, uz zaštitu ranije odrađenih sati', () => {
  const db = setup()
  db.shifts.forEach((r) => (r.person = 'p1'))
  db.shifts[0].worked = 90
  save(db, 'p4', 'guest', at('s2', now, 'p1'))
  assert.equal(db.shifts[0].guest, true)
  assert.equal(db.shifts[1].site, 's0')
  assert.equal(db.pastWork[0].worked, 90)
  assert.equal(db.invites.length, 0)
  assert.equal(db.sites[2].lead, 'p4')
  assert.ok(!view(db, 'p1').managed.includes('s2'))
  save(db, 'p1', 'guestHours', { ...at('s2', now, 'p1'), worked: 120 })
  assert.equal(db.shifts[0].worked, 120)
})
test('VTR može dovršiti uprava ili voditelj svog gradilišta, bez dodatnih sati u šihtarici', () => {
  const db = setup(410)
  const shifts = structuredClone(db.shifts)
  save(db, 'p1', 'vtr', request)
  const id = db.vtrs[0].id
  assert.equal(db.vtrs[0].minutes, 0)
  for (const uid of ['p0', 'p4']) {
    assert.equal(view(db, uid).vtrs.length, 0)
    deny(() => save(db, uid, 'vtr', { ...done, id }))
  }
  deny(() => save(db, 'p4', 'vtr', { ...done, site: 's2', id }))
  save(db, 'p2', 'vtr', { ...done, id })
  assert.equal(db.vtrs.length, 1)
  const r = view(db, 'p1').vtrs[0]
  assert.equal(r.author, 'p1')
  assert.equal(r.updatedBy, 'p2')
  assert.equal(r.minutes, 210)
  assert.equal(r.rows[0].amount, 7.125)
  assert.deepEqual(db.shifts, shifts)
  save(db, 'p2', 'complete', { id: 's0' })
  assert.equal(view(db, 'p1').vtrs.length, 0)
  assert.equal(view(db, 'p2').vtrs.length, 1)
  deny(() => save(db, 'p2', 'vtr', { ...done, id }), 400)
})
test('VTR provjerava datum, opis, utrošak i stvarne sate prije spremanja', () => {
  const db = setup()
  for (const fields of [
    { worked: 0 },
    { worked: 0.5 },
    { completed: next },
    { requested: next },
    { description: ' ' },
    { state: 'x' },
    { rows: [{ name: 'Kabel', amount: '-2', unit: 'm' }] },
    { rows: [{ name: 'Kabel', amount: '2', unit: 'x' }] },
  ])
    deny(() => save(db, 'p2', 'vtr', { ...done, ...fields }), 400)
  assert.equal(db.vtrs.length, 0)
  assert.throws(() => vtrMinutes('0'))
  assert.throws(() => vtrMinutes('-1,5'))
  assert.equal(vtrMinutes('2.25'), 135)
})
