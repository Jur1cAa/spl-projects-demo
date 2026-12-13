import { workday } from './calendar.js'

// Preglednik u brojčanom polju može zanemariti zarez prije slanja obrasca.
export function workedMinutes(value = '') {
  const str = String(value).trim()
  if (str === '') return ''
  const n = Number(str.replace(',', '.'))
  if (!/^\d{1,2}([,.]\d{1,2})?$/.test(str) || n > 24)
    throw new Error('Upiši od 0 do 24 sata, primjerice 7,5.')
  return Math.round(n * 60)
}

// Ponoviti spremanje samo ako su podaci koje obrazac mijenja ostali isti.
// Poslužitelj i pri ponavljanju provjerava verziju, ovlasti i poslovna pravila.
function related(db, data) {
  const { action, id, site, person, original, day, vehicle } = data
  const row = (list, key = id) => list.find((x) => x.id === key)
  const daily = (list) => list.filter((r) => r.day === day && [person, original].includes(r.person))
  const project = row(db.sites, site)
  switch (action) {
    case 'diary':
      return [
        project,
        row(db.diary || []),
        db.diary?.filter((r) => r.day === day && r.site === site && r.author === db.me.id),
      ]
    case 'removeDiary':
      return [row(db.diary || [])]
    case 'removeRequest':
      return [row(db.requests)]
    case 'removeNote':
      return [row(db.notes)]
    case 'removeFault':
      return [row(db.faults)]
    case 'removeVtr':
    case 'vtr':
      return [project, row(db.vtrs || [])]
    case 'priorHours':
      return [project, daily(db.pastWork || [])]
    case 'shift':
    case 'assignedHours':
    case 'guestHours':
    case 'removeShift':
      return [
        project,
        workday(db, site, day),
        daily(db.shifts),
        daily(db.invites),
        row(db.people, person),
        row(db.people, original),
        daily(db.pastWork || []),
      ]
    case 'guestReply':
    case 'cancelInvite': {
      const inv = row(db.invites)
      return [inv, db.shifts.filter((r) => r.day === inv?.day && r.person === inv?.person)]
    }
    case 'workday':
    case 'meeting':
    case 'removeMeeting':
      return [
        project,
        workday(db, site, day),
        db.shifts.filter((r) => r.site === site && r.day === day).map((r) => r.person),
      ]
    case 'vehicleInfo':
    case 'removeVehicleInfo':
    case 'toggleVehicleInfo':
      return row(db.vehicles, vehicle)
    case 'vehicle':
      return [row(db.vehicles), row(db.people, data.driver)]
    case 'status':
      return [row(db.faults), row(db.vehicles, row(db.faults)?.vehicle)]
    case 'person':
      return [row(db.people), db.accounts.includes(id), db.loginNames?.[id]]
    case 'site':
      return [
        row(db.sites),
        db.sites
          .filter((s) => !s.closed && s.team.some((p) => data.team?.includes(p)))
          .map((s) => [s.id, s.team]),
        db.people.filter((p) => [data.lead, ...(data.team || []), ...(data.others || [])].includes(p.id)),
      ]
    case 'contact':
      return [project, row(db.contacts)]
    case 'removeContact':
      return [row(db.contacts)]
    case 'removeFile':
      return [row(db.files)]
    case 'assignLeave':
      return [
        project,
        row(db.people, person),
        db.requests.filter(
          (r) => r.author === person && r.group === 'leave' && r.from <= data.to && r.to >= data.from,
        ),
        db.shifts.filter((r) => r.person === person && r.day >= data.from && r.day <= data.to),
      ]
    case 'decision':
      return [row(db.requests)]
    default:
      return null
  }
}
export function canRetry(before, after, data) {
  if (
    !after.me ||
    before.me.id !== after.me.id ||
    before.me.role !== after.me.role ||
    before.today !== after.today ||
    before.revision === after.revision
  )
    return false
  const snapshot = related(before, data)
  return snapshot != null && JSON.stringify(snapshot) === JSON.stringify(related(after, data))
}
