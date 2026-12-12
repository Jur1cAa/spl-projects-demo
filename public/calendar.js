// Poslovni datumi označavaju kalendarski dan u Zagrebu, bez vremena.
export const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Zagreb' }).format(new Date())
export const date = (day) => new Date(day + 'T12:00:00Z')
export const add = (day, offset) => new Date(+date(day) + offset * 86400000).toISOString().slice(0, 10)
export const monday = (day) => add(day, -((date(day).getUTCDay() + 6) % 7))
export const minutes = (t) => +t.slice(0, 2) * 60 + +t.slice(3)
export const duration = (s) => minutes(s.end) - minutes(s.start)
export const days = (first, count) => Array.from({ length: count }, (_, i) => add(first, i))
export const cutoff = (today) => {
  const d = date(today)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() - 1)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  return add(d.toISOString().slice(0, 10), Math.min(last, day) - 1)
}
export const leaveTypes = ['Slobodan dan', 'Godišnji odmor', 'Bolovanje']
export const officeLeaveTypes = [...leaveTypes, 'Liječnički pregled']
export const equipmentTypes = ['Odjeća', 'Obuća', 'Alat']
export const units = ['kom', 'm', 'm²', 'm³', 'kg', 't', 'l', 'pak', 'set', 'rola', 'kutija', 'par']
export const activeLeave = (r) => r.group === 'leave' && ['Odobreno', 'Evidentirano'].includes(r.status)

// Jedno planirano radno vrijeme za cijelu ekipu. Stariji zapisi imaju vrijeme samo uz zaposlenika.
export function workday(db, site, day) {
  const row =
    db.plans?.find((x) => x.site === site && x.day === day) ??
    db.shifts.find((x) => x.site === site && x.day === day)
  return { site, day, start: row?.start ?? '07:00', end: row?.end ?? '15:00', meeting: row?.meeting }
}
