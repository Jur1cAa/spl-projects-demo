import { randomUUID } from 'node:crypto'
import {
  add,
  duration,
  workday,
  today,
  leaveTypes,
  officeLeaveTypes,
  equipmentTypes,
  units,
  activeLeave,
} from './public/calendar.js'

export class Issue extends Error {
  constructor(message, status = 400) {
    super(message)
    this.status = status
  }
}
function requireThat(ok, message, status) {
  if (!ok) throw new Issue(message, status)
}
function permit(ok) {
  requireThat(ok, 'Nemaš dozvolu za ovu radnju.', 403)
}
function required(rows, id) {
  const item = rows.find((row) => row.id === id)
  requireThat(item, 'Zapis nije pronađen.', 404)
  return item
}
function line(value, max = 100) {
  requireThat(
    typeof value === 'string' && value.trim() && value.trim().length <= max,
    'Provjeri obvezna polja i duljinu teksta.',
  )
  return value.trim()
}
function optionalText(value, max) {
  if (value == null || (typeof value === 'string' && !value.trim())) return ''
  return line(value, max)
}
function numeric(value, min, max) {
  requireThat(
    ['string', 'number'].includes(typeof value) &&
      /^\d+$/.test(String(value)) &&
      Number(value) >= min &&
      Number(value) <= max,
    'Broj je izvan dozvoljenog raspona.',
  )
  return Number(value)
}
function day(value) {
  requireThat(
    typeof value === 'string' &&
      /^(19|20)\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value) &&
      add(value, 0) === value,
    'Provjeri datum.',
  )
  return value
}

export function emptyState() {
  return {
    people: [],
    former: [],
    sites: [],
    vehicles: [],
    shifts: [],
    pastWork: [],
    vtrs: [],
    plans: [],
    invites: [],
    faults: [],
    diary: [],
    notes: [],
    contacts: [],
    files: [],
    requests: [],
    alerts: [],
    revision: 0,
  }
}
export const admin = { id: 'admin', name: 'Administrator', role: 'admin' }
const managers = (s) => [s.lead, ...(s.others || [])]
const staff = (s) => [...managers(s), ...(s.team || [])]
const leaveOn = (db, person, date) =>
  db.requests.find((r) => activeLeave(r) && r.author === person && r.from <= date && r.to >= date)
const dateLabel = (date) => date.split('-').reverse().join('.') + '.'
const validClock = (value) => typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value)
function checkTime(data) {
  requireThat(
    validClock(data.start) && validClock(data.end) && duration(data) > 0,
    'Kraj radnog vremena mora biti nakon početka.',
  )
}
function addGuest(db, s, person, date) {
  const { start, end } = workday(db, s.id, date)
  db.shifts.push({ person, site: s.id, day: date, start, end, worked: null, guest: true })
  db.invites = (db.invites || []).filter((x) => x.person !== person || x.day !== date)
}
// Dogovor vrijedi za raspoređene i članove ekipe koji još nemaju raspored drugdje.
function meetingAudience(db, s, date) {
  const assignments = db.shifts.filter((x) => x.day === date)
  const booked = new Set(assignments.map((x) => x.person))
  return [
    ...assignments.filter((x) => x.site === s.id).map((x) => x.person),
    ...s.team.filter((id) => !booked.has(id)),
  ]
}

function scope(db, uid) {
  const me = uid === admin.id ? admin : required(db.people, uid)
  const director = ['admin', 'director'].includes(me.role)
  const lead = me.role === 'lead'
  // Zajedničko gradilište ne daje pristup dnevniku drugog voditelja.
  const canReadDiary = (entry) => director || (lead && entry.author === uid)
  const manages = (id) =>
    director || (lead && db.sites.some((s) => s.id === id && !s.closed && managers(s).includes(uid)))
  const drives = (id) => director || (lead && db.vehicles.some((v) => v.id === id && v.driver === uid))
  const canSchedule = (s, p) =>
    director ||
    (manages(s.id) &&
      (p.id === uid ||
        managers(s).includes(p.id) ||
        (p.role === 'worker' && s.team.includes(p.id)) ||
        (s.lead === uid && p.role === 'director')))
  return { me, director, lead, manages, drives, canSchedule, canReadDiary }
}

export function view(db, uid, now = today()) {
  const { me, director, lead, manages, drives, canSchedule, canReadDiary } = scope(db, uid)
  const managed = db.sites.filter((s) => manages(s.id))
  // Pri odabiru ekipe ne otkrivaj podatke ni lokaciju drugih gradilišta.
  const candidates = new Set(
    db.people
      .filter(
        (p) => director || (managed.length && (p.role !== 'director' || managed.some((s) => s.lead === uid))),
      )
      .map((p) => p.id),
  )
  const unavailable = db.requests
    .filter((r) => activeLeave(r) && candidates.has(r.author))
    .map((r) => ({ person: r.author, from: r.from, to: r.to }))
  const reserved = db.shifts
    .filter((r) => candidates.has(r.person) && r.person !== uid && !manages(r.site))
    .map((r) => ({ person: r.person, day: r.day }))
  const workerIds = new Set(db.people.filter((p) => p.role === 'worker').map((p) => p.id))
  const ownCrews = new Map(managed.map((s) => [s.id, new Set(s.team)]))
  const retiredIds = new Set((db.former || []).map((p) => p.id))
  // Minute unesene za budući datum ne ulaze unaprijed u obračun rada.
  const displayTime = (r) => (r.day > now && r.worked != null ? { ...r, planned: r.worked, worked: null } : r)
  const shifts = db.shifts
    .filter((s) => s.person === uid || manages(s.site))
    .map((s) => {
      const absent = leaveOn(db, s.person, s.day)
      return absent
        ? {
            ...s,
            worked: null,
            protectedHours: s.worked !== null,
            absence: director || s.person === uid ? absent.kind : 'Odsutan',
          }
        : retiredIds.has(s.person) ||
            (lead && workerIds.has(s.person) && !ownCrews.get(s.site)?.has(s.person))
          ? { ...s, hoursOnly: true }
          : s
    })
    .map(displayTime)
  const pastWork = (db.pastWork || [])
    .filter((r) => r.person === uid || manages(r.site))
    .filter((r) => !leaveOn(db, r.person, r.day))
    .map(displayTime)
  const history = new Set([...shifts, ...pastWork].map((x) => x.site))
  const requests = db.requests.filter(
    (r) => director || (r.author === uid && (r.group !== 'material' || manages(r.site))),
  )
  const plans = []
  const meetings = []
  const sites = new Map(db.sites.map((s) => [s.id, s]))
  const diary = (db.diary || [])
    .filter(canReadDiary)
    .map((r) => ({
      ...r,
      siteName: sites.get(r.site)?.name || 'Bez gradilišta',
      closed: !!sites.get(r.site)?.closed,
    }))
  const diarySites = db.sites
    .filter((s) => !s.closed && (manages(s.id) || (lead && s.team.includes(uid))))
    .map(({ id, name }) => ({ id, name }))
  const ownDays = new Map(shifts.filter((x) => x.person === uid).map((x) => [x.day, x.site]))
  for (const plan of db.plans || []) {
    const s = sites.get(plan.site)
    if (!s) continue
    if (manages(s.id)) plans.push(plan)
    const visible = ownDays.has(plan.day) ? ownDays.get(plan.day) === s.id : s.team.includes(uid)
    if (plan.meeting && !s.closed && visible && !leaveOn(db, uid, plan.day))
      meetings.push({ site: s.id, name: s.name, day: plan.day, ...plan.meeting })
  }
  const invites = (db.invites || [])
    .filter((i) => i.person === uid || manages(i.site))
    .map(({ id, person, site, day, author }) => ({
      id,
      person,
      site,
      day,
      author,
      name: sites.get(site).name,
    }))
  // Kontakti i podaci o odlasku ne izlaze iz evidencije. Prikaži ime samo uz dostupnu povijest.
  const relevant = new Set([...shifts, ...pastWork].map((r) => r.person))
  for (const s of db.sites) if (history.has(s.id) || manages(s.id)) relevant.add(s.lead)
  for (const rows of [db.files, db.notes, db.contacts, db.vtrs || [], diary, requests]) {
    for (const r of rows)
      if (manages(r.site)) {
        relevant.add(r.author)
        relevant.add(r.updatedBy)
      }
  }
  for (const f of db.faults) if (drives(f.vehicle)) relevant.add(f.author)
  const former = (db.former || [])
    .filter((p) => director || relevant.has(p.id))
    .map(({ id, name, job }) => ({ id, name, job, former: true }))
  const allowedAlert = (a) =>
    a.to === uid &&
    // Starije inačice slale su obavijesti i voditeljima istog gradilišta.
    (director || (a.tab !== 'diary' && a.page !== 'diary')) &&
    (!a.invite || invites.some((i) => i.id === a.invite)) &&
    (!a.managerOnly || director) &&
    (!a.site || manages(a.site)) &&
    (!a.vehicle || drives(a.vehicle))
  return {
    revision: db.revision,
    former,
    me,
    director,
    lead,
    sample: !!db.sample,
    plans,
    meetings,
    invites,
    diary,
    diarySites,
    directors: director || lead ? db.people.filter((p) => p.role === 'director').map((p) => p.id) : [],
    leads: director || lead ? db.people.filter((p) => p.role === 'lead').map((p) => p.id) : [],
    schedulable: [...candidates],
    unavailable,
    reserved,
    pastWork,
    vtrs: (db.vtrs || []).filter((r) => manages(r.site)),
    people: db.people.map(({ id, name, job, phone, email, role }) => ({
      id,
      name,
      job,
      phone,
      email,
      ...(director ? { role } : {}),
    })),
    sites: db.sites
      .filter((s) => manages(s.id) || history.has(s.id))
      .map((s) =>
        manages(s.id)
          ? { ...s, allowed: db.people.filter((p) => canSchedule(s, p)).map((p) => p.id) }
          : { id: s.id, name: s.name, address: s.address, lead: s.lead, note: s.note, closed: s.closed },
      ),
    managed: managed.map((s) => s.id),
    shifts,
    requests,
    vehicles: db.vehicles.filter((v) => drives(v.id)),
    faults: db.faults.filter((f) => drives(f.vehicle)),
    notes: db.notes.filter((n) => manages(n.site)),
    files: db.files.filter((n) => manages(n.site)),
    contacts: db.contacts.filter((n) => manages(n.site)),
    alerts: db.alerts.filter(allowedAlert).slice(0, 100),
  }
}

function phone(value) {
  const s = line(value, 30)
  requireThat(/^[+\d][\d /()-]{5,}$/.test(s), 'Provjeri telefon.')
  return s
}

function materialRows(rows, allowedUnits = units) {
  requireThat(Array.isArray(rows) && rows.length > 0 && rows.length <= 50, 'Dodaj od 1 do 50 stavki.')
  return rows.map((item) => {
    const name = line(item?.name)
    const amount = String(item.amount).trim().replace(',', '.')
    requireThat(
      allowedUnits.includes(item.unit) && /^\d{1,8}(\.\d{1,3})?$/.test(amount) && Number(amount) > 0,
      'Provjeri mjernu jedinicu i količinu.',
    )
    return { name, unit: item.unit, amount: Number(amount) }
  })
}

// Datoteke se provjeravaju pri prijenosu, a u modelu se čuvaju samo metapodaci.
export function change(db, uid, data, now, upload = null) {
  const { me, director, lead, manages, drives, canSchedule, canReadDiary } = scope(db, uid)
  const { action, id } = data
  if (action === 'diary' || action === 'removeDiary') permit(director || lead)
  const office = ['admin', ...db.people.filter((p) => p.role === 'director').map((p) => p.id)]
  const events = []
  const notify = (targets, text, page, extra = {}) => {
    for (const to of new Set(targets))
      if (to && to !== uid && (to === 'admin' || db.people.some((p) => p.id === to)))
        events.push({
          id: randomUUID(),
          to,
          text,
          page,
          ...extra,
          stamp: new Date().toISOString(),
          read: false,
        })
  }
  const absenceNotice = (r) => {
    for (const s of db.sites) {
      if (s.closed) continue
      const booked = db.shifts.find(
        (x) => x.site === s.id && x.person === r.author && x.day >= r.from && x.day <= r.to,
      )
      if (!booked) continue
      const name = required([...db.people, ...(db.former || [])], r.author).name
      notify(managers(s), s.name + ' · Izmjena dostupnosti · ' + name, 'sites', {
        site: s.id,
        tab: 'agenda',
        day: booked.day,
      })
    }
  }
  const activeSite = (site) => {
    const s = required(db.sites, site)
    permit(manages(site))
    requireThat(!s.closed, 'Gradilište je završeno.')
    return s
  }
  const siteEvent = (s, text, tab, entryId) =>
    notify([...office, ...managers(s)], s.name + ' · ' + text, 'sites', { site: s.id, tab, entryId })
  const checkHours = (person, date, worked, exceptSite = '', countCurrent = false) => {
    const rows = [...(db.pastWork || []), ...(countCurrent ? db.shifts : [])]
    const other = rows
      .filter((r) => r.person === person && r.day === date && r.site !== exceptSite)
      .reduce((n, r) => n + (r.worked || 0), 0)
    requireThat(
      other + (worked || 0) <= 1440,
      'Ukupno vrijeme na svim gradilištima ne može prijeći 24 sata u danu.',
    )
  }
  if (action === 'read') {
    for (const a of db.alerts) if (a.to === uid && (!id || a.id === id)) a.read = true
    return events
  }
  if (!['note', 'request', 'order', 'upload', 'report'].includes(action))
    requireThat(
      data.revision === db.revision,
      'Podaci su promijenjeni. Osvježi prikaz pa pokušaj ponovno.',
      409,
    )
  switch (action) {
    case 'diary': {
      const current = id ? required(db.diary || [], id) : null
      const date = day(data.day)
      const location = data.site ? required(db.sites, data.site) : null
      if (current) {
        permit(current.author === uid && current.day === date && current.site === (location?.id || ''))
      }
      if (location) {
        requireThat(!location.closed, 'Gradilište je završeno.')
        permit(
          current ||
            manages(location.id) ||
            location.team.includes(uid) ||
            [...db.shifts, ...(db.pastWork || [])].some(
              (r) => r.person === uid && r.site === location.id && r.day === date,
            ),
        )
      }
      requireThat(Array.isArray(data.rows) && data.rows.length <= 50, 'Možeš dodati do 50 stavki.')
      const rows = data.rows.map((item) => {
        requireThat(['work', 'material'].includes(item?.type), 'Odaberi rad ili materijal.')
        return { ...materialRows([item], [...units, 'h'])[0], type: item.type }
      })
      const description = optionalText(data.description, 3000)
      requireThat(rows.length || description, 'Upiši opis dana ili dodaj barem jednu stavku.')
      const entry = {
        id: current?.id || randomUUID(),
        day: date,
        site: location?.id || '',
        author: uid,
        description,
        rows,
        stamp: new Date().toISOString(),
      }
      if (current) Object.assign(current, entry)
      else {
        requireThat(
          !(db.diary || []).some((r) => r.author === uid && r.day === date && r.site === entry.site),
          'Već imaš zapis za ovaj dan i gradilište. Otvori ga za uređivanje.',
        )
        ;(db.diary ??= []).unshift(entry)
      }
      notify(office, me.name + ' · Dnevnik · ' + dateLabel(date), location ? 'sites' : 'diary', {
        ...(location ? { site: location.id, tab: 'diary' } : {}),
        day: date,
        entryId: entry.id,
        managerOnly: true,
      })
      break
    }
    case 'removeDiary':
    case 'removeNote':
    case 'removeVtr':
    case 'removeFault':
    case 'removeRequest': {
      const key = {
        removeDiary: 'diary',
        removeNote: 'notes',
        removeVtr: 'vtrs',
        removeFault: 'faults',
        removeRequest: 'requests',
      }[action]
      const entry = required(db[key] || [], id)
      const own = entry.author === uid
      if (key === 'requests') {
        permit(director || (own && !entry.assignedBy && (entry.group !== 'material' || manages(entry.site))))
        if (activeLeave(entry)) absenceNotice(entry)
        const order = entry.group === 'material'
        if (order && data.rowIndex != null && data.rowIndex !== 'all') {
          requireThat(entry.rows.length > 1, 'Posljednju stavku ukloni brisanjem cijele narudžbe.')
          const index = numeric(data.rowIndex, 0, entry.rows.length - 1)
          entry.rows = entry.rows
            .map((x, i) => ({ ...x, sourcePosition: x.sourcePosition ?? i }))
            .filter((_, i) => i !== index)
          notify(office, 'Uklonjena stavka narudžbe', 'requests', {
            managerOnly: true,
            group: 'material',
            entryId: id,
          })
          notify([entry.author], 'Uklonjena stavka narudžbe', 'sites', {
            site: entry.site,
            tab: 'materials',
            entryId: id,
          })
          break
        }
        const text =
          (order ? 'Narudžba materijala' : entry.group === 'leave' ? 'Odsutnost' : 'Zahtjev za opremu') +
          ' · Obrisano'
        notify(office, text, 'requests', { managerOnly: true, group: entry.group })
        notify(
          [entry.author],
          text,
          order ? 'sites' : 'requests',
          order ? { site: entry.site, tab: 'materials' } : { group: entry.group },
        )
      } else if (key === 'faults') permit(drives(entry.vehicle))
      else if (key === 'diary') permit(canReadDiary(entry))
      else permit(manages(entry.site) && (director || own || key === 'vtrs'))
      db[key] = db[key].filter((x) => x !== entry)
      db.alerts = db.alerts.filter((x) => x.entryId !== id)
      break
    }
    case 'vtr': {
      const s = activeSite(data.site)
      const old = id ? required(db.vtrs || [], id) : null
      if (old) permit(old.site === s.id)
      const state = data.state
      requireThat(['requested', 'done'].includes(state), 'Odaberi status VTR-a.')
      const requested = day(data.requested)
      const completed = state === 'done' ? day(data.completed) : ''
      const minutes = state === 'done' ? numeric(data.worked, 1, 600000) : 0
      if (completed)
        requireThat(
          completed >= requested && completed <= now,
          'Datum izvedbe mora biti od zahtjeva do danas.',
        )
      requireThat(Array.isArray(data.rows), 'Provjeri utrošeni materijal.')
      const rows = data.rows.length ? materialRows(data.rows) : []
      const vtr = {
        id: old?.id || randomUUID(),
        site: s.id,
        author: old?.author || uid,
        updatedBy: uid,
        title: line(data.title, 120),
        description: line(data.description, 3000),
        requested,
        requestedBy: optionalText(data.requestedBy, 140),
        state,
        completed,
        minutes,
        rows,
        result: optionalText(data.result, 2000),
        stamp: new Date().toISOString(),
      }
      if (old) Object.assign(old, vtr)
      else (db.vtrs ??= []).unshift(vtr)
      siteEvent(
        s,
        'VTR · ' + (state === 'done' ? 'Odrađeno' : old ? 'Izmjena' : 'Zatraženo') + ' · ' + vtr.title,
        'vtr',
        vtr.id,
      )
      break
    }
    case 'contact': {
      const s = activeSite(data.site)
      const contact = {
        site: s.id,
        company: line(data.company),
        name: line(data.name),
        phone: phone(data.phone),
      }
      if (id) {
        const current = required(db.contacts, id)
        permit(current.site === s.id)
        Object.assign(current, contact)
      } else db.contacts.push({ id: randomUUID(), ...contact })
      siteEvent(s, 'Promjena kontakata', 'info')
      break
    }
    case 'upload': {
      const s = activeSite(data.site)
      permit(upload && ['photo', 'document'].includes(upload.kind))
      db.files.unshift({ ...upload, site: s.id, day: now, author: uid })
      siteEvent(
        s,
        upload.kind === 'photo' ? 'Nova fotografija' : 'Novi dokument',
        upload.kind === 'photo' ? 'gallery' : 'docs',
      )
      break
    }
    case 'removeFile':
    case 'removeContact': {
      const key = action === 'removeFile' ? 'files' : 'contacts'
      const row = required(db[key], id)
      const s = activeSite(row.site)
      permit(director || key === 'contacts' || row.author === uid)
      db[key] = db[key].filter((x) => x !== row)
      if (key === 'contacts') siteEvent(s, 'Promjena kontakata', 'info')
      break
    }
    case 'note': {
      const s = activeSite(data.site)
      db.notes.unshift({
        id: randomUUID(),
        site: s.id,
        author: uid,
        day: now,
        stamp: new Date().toISOString(),
        text: line(data.text, 1000),
      })
      siteEvent(s, 'Nova bilješka', 'notes', db.notes[0].id)
      break
    }
    case 'order': {
      const s = activeSite(data.site)
      db.requests.unshift({
        id: randomUUID(),
        group: 'material',
        site: s.id,
        kind: 'Materijal',
        author: uid,
        day: now,
        status: 'Na čekanju',
        rows: materialRows(data.rows),
      })
      notify(office, 'Nova narudžba · ' + s.name, 'requests', {
        managerOnly: true,
        group: 'material',
        entryId: db.requests[0].id,
      })
      break
    }
    case 'assignLeave':
    case 'request': {
      const assigned = action === 'assignLeave'
      permit(assigned ? director : me.role !== 'admin')
      const kind = data.kind
      const author = assigned ? required(db.people, data.person).id : uid
      if (assigned) requireThat(officeLeaveTypes.includes(kind), 'Odaberi razlog odsutnosti.')
      let r = { id: randomUUID(), author, kind, day: now, status: 'Na čekanju' }
      if (assigned || leaveTypes.includes(kind)) {
        const from = day(data.from),
          to = day(data.to)
        requireThat(from <= to && to <= add(from, 365), 'Provjeri razdoblje odsutnosti.')
        requireThat(
          !db.requests.some(
            (x) =>
              x.group === 'leave' &&
              x.author === author &&
              !['Odbijeno', 'Poništeno'].includes(x.status) &&
              x.from <= to &&
              x.to >= from,
          ),
          'Već postoji odsutnost ili zahtjev za odabrane dane. Provjeri Zahtjevi → Odsutnosti.',
        )
        r = { ...r, group: 'leave', from, to }
        if (kind === 'Bolovanje') r.status = 'Evidentirano'
        if (assigned) {
          if (data.site) r.originSite = activeSite(data.site).id
          r.assignedBy = uid
          if (kind !== 'Bolovanje') r.status = 'Odobreno'
        }
      } else {
        requireThat(equipmentTypes.includes(kind), 'Odaberi vrstu zahtjeva.')
        r = { ...r, group: 'gear', description: line(data.description, 500) }
      }
      db.requests.unshift(r)
      if (activeLeave(r)) absenceNotice(r)
      if (assigned) {
        notify([author], 'Odsutnost je upisana u raspored.', 'schedule', { day: r.from, entryId: r.id })
        notify(office, required(db.people, author).name + ' · Upisana odsutnost', 'requests', {
          managerOnly: true,
          entryId: r.id,
          group: 'leave',
        })
        break
      }
      notify(
        office,
        me.name + ' · ' + (r.group === 'leave' ? 'Odsutnost' : 'Zahtjev za opremu'),
        'requests',
        { managerOnly: true, group: r.group, entryId: r.id },
      )
      break
    }
    case 'decision': {
      permit(director)
      const r = required(db.requests, id)
      const options = r.group === 'leave' ? ['Odobreno', 'Odbijeno'] : ['Odobreno', 'Odbijeno', 'Isporučeno']
      requireThat(
        r.status === 'Na čekanju'
          ? options.includes(data.status)
          : (r.status === 'Odobreno' && r.group !== 'leave' && data.status === 'Isporučeno') ||
              (activeLeave(r) && data.status === 'Poništeno'),
        'Nevažeća odluka.',
      )
      const wasAbsent = activeLeave(r)
      r.status = data.status
      if (wasAbsent !== activeLeave(r)) absenceNotice(r)
      const order = r.group === 'material'
      notify(
        [r.author],
        (order ? 'Narudžba' : r.assignedBy ? 'Odsutnost' : 'Zahtjev') + ' · ' + r.status,
        order ? 'sites' : 'requests',
        order ? { site: r.site, tab: 'materials', entryId: r.id } : { group: r.group, entryId: r.id },
      )
      break
    }
    case 'complete': {
      permit(director)
      const s = activeSite(id)
      s.closed = now
      db.invites = (db.invites || []).filter((x) => x.site !== s.id)
      const cancelled = db.shifts.filter(
        (x) => x.site === id && (x.day > now || (x.day === now && x.worked === null)),
      )
      db.shifts = db.shifts.filter((x) => !cancelled.includes(x))
      notify([...staff(s), ...cancelled.map((x) => x.person)], 'Završeno gradilište · ' + s.name, 'schedule')
      break
    }
    case 'report': {
      permit(drives(data.vehicle))
      const v = required(db.vehicles, data.vehicle)
      db.faults.unshift({
        id: randomUUID(),
        vehicle: v.id,
        description: line(data.description, 1000),
        author: uid,
        day: now,
        status: 'Prijavljeno',
      })
      notify(office, 'Prijava kvara · ' + v.plate, 'vehicles', {
        vehicle: v.id,
        managerOnly: true,
        entryId: db.faults[0].id,
      })
      break
    }
    case 'status': {
      permit(director || lead)
      const fault = required(db.faults, id)
      permit(drives(fault.vehicle))
      requireThat(['Prijavljeno', 'Na servisu', 'Riješeno'].includes(data.status), 'Nepoznat status.')
      fault.status = data.status
      const v = required(db.vehicles, fault.vehicle)
      notify([v.driver, ...office], v.plate + ' · ' + data.status, 'vehicles', {
        vehicle: v.id,
        entryId: fault.id,
      })
      break
    }
    case 'workday':
    case 'meeting':
    case 'removeMeeting': {
      const s = activeSite(data.site)
      const date = day(data.day)
      const plan = workday(db, s.id, date)
      const crew = db.shifts.filter((x) => x.site === s.id && x.day === date)
      const timeChange = action === 'workday'
      if (timeChange) {
        checkTime(data)
        plan.start = data.start
        plan.end = data.end
        for (const row of crew) Object.assign(row, { start: data.start, end: data.end })
      } else if (action === 'meeting') {
        requireThat(validClock(data.at), 'Provjeri vrijeme okupljanja.')
        plan.meeting = { at: data.at, place: line(data.place, 180) }
      } else {
        requireThat(plan.meeting, 'Nema dogovorenog okupljanja.')
        delete plan.meeting
      }
      db.plans = [...(db.plans || []).filter((x) => x.site !== s.id || x.day !== date), plan]
      const text = timeChange
        ? 'Novo radno vrijeme'
        : plan.meeting
          ? 'Dogovor o okupljanju'
          : 'Okupljanje je otkazano'
      const audience = timeChange ? crew.map((x) => x.person) : meetingAudience(db, s, date)
      const message = s.name + ' · ' + text + ' · ' + dateLabel(date)
      const supervisors = managers(s)
      notify(supervisors, message, 'sites', { site: s.id, tab: 'agenda', day: date })
      notify(
        audience.filter((id) => !supervisors.includes(id) && !leaveOn(db, id, date)),
        message,
        'schedule',
        { day: date },
      )
      break
    }
    case 'assignDay':
    case 'guest': {
      const s = activeSite(data.site)
      const date = day(data.day)
      const p = required(db.people, data.person)
      const guest = action === 'guest' || (p.role === 'lead' && !managers(s).includes(p.id) && p.id !== uid)
      if (guest)
        requireThat(p.role === 'lead' && p.id !== s.lead && p.id !== uid, 'Odaberi drugog voditelja.')
      else
        permit(
          p.role === 'worker' ||
            p.id === uid ||
            ((director || s.lead === uid) && p.role === 'director') ||
            managers(s).includes(p.id),
        )
      requireThat(!leaveOn(db, p.id, date), 'Zaposlenik je odsutan tog dana.')
      const old = db.shifts.find((r) => r.day === date && r.person === p.id)
      requireThat(old?.site !== s.id, 'Osoba je već u rasporedu na ovom gradilištu.')
      const previous = old ? required(db.sites, old.site) : null
      requireThat(!previous?.closed, 'Ne možeš izmijeniti zapise završenog gradilišta.')
      const previousWork = (db.pastWork || []).find(
        (r) => r.person === p.id && r.day === date && r.site === s.id,
      )
      const minutes = data.worked === '' || data.worked == null ? null : numeric(data.worked, 0, 1440)
      requireThat(
        !previousWork || minutes === null,
        'Na ovom gradilištu već ima sati za taj dan. Ostavi sate prazne pa ih uredi nakon povratka.',
      )
      const worked = previousWork?.worked ?? minutes
      checkHours(p.id, date, worked, s.id, date <= now)
      const { start, end } = workday(db, s.id, date)
      const row = {
        person: p.id,
        day: date,
        site: s.id,
        start,
        end,
        worked,
        ...(guest ? { guest: true } : {}),
      }
      // Jedna aktivna lokacija po datumu. Rad koji je već evidentiran ostaje na izvornom gradilištu.
      if (previousWork) db.pastWork = db.pastWork.filter((r) => r !== previousWork)
      if (old) {
        if (date <= now && old.worked !== null) (db.pastWork ??= []).push({ ...old, prior: true })
        db.shifts[db.shifts.indexOf(old)] = row
        notify(
          managers(previous),
          p.name + ' · Premještaj s gradilišta ' + previous.name + ' · ' + dateLabel(date),
          'sites',
          { site: previous.id, tab: 'agenda', day: date },
        )
      } else db.shifts.push(row)
      db.invites = (db.invites || []).filter((r) => r.day !== date || r.person !== p.id)
      notify(
        [p.id],
        s.name + ' · ' + (old ? 'Premještaj' : 'Raspored') + ' · ' + dateLabel(date),
        'schedule',
        { day: date },
      )
      notify(
        [...managers(s), ...office].filter((id) => id !== p.id),
        s.name + ' · ' + p.name + ' · ' + dateLabel(date),
        'sites',
        { site: s.id, tab: 'agenda', day: date },
      )
      break
    }
    case 'priorHours': {
      const s = activeSite(data.site),
        date = day(data.day)
      const row = (db.pastWork || []).find(
        (r) => r.site === s.id && r.person === data.person && r.day === date,
      )
      permit(row)
      requireThat(!leaveOn(db, data.person, date), 'Provjeri datum i odsutnosti.')
      if (data.worked === '') {
        db.pastWork = db.pastWork.filter((x) => x !== row)
        notify([row.person], 'Uklonjeni sati prije premještaja · ' + dateLabel(date), 'schedule', {
          day: date,
        })
        break
      }
      const minutes = numeric(data.worked, 0, 1440)
      checkHours(row.person, date, minutes, s.id, true)
      row.worked = minutes
      notify([row.person], 'Ispravak sati · ' + dateLabel(date), 'schedule', { day: date })
      break
    }
    case 'guestReply':
    case 'cancelInvite': {
      const inv = required(db.invites || [], id)
      const s = required(db.sites, inv.site)
      if (action === 'cancelInvite') {
        activeSite(s.id)
        notify([inv.person], s.name + ' · Poziv je povučen za ' + dateLabel(inv.day), 'schedule', {
          day: inv.day,
        })
      } else {
        permit(lead && inv.person === uid)
        requireThat(['accept', 'decline'].includes(data.reply), 'Odaberi odgovor.')
        if (data.reply === 'accept') {
          requireThat(!s.closed && s.lead !== uid, 'Poziv više ne vrijedi.')
          requireThat(!leaveOn(db, uid, inv.day), 'Za taj dan evidentirana je odsutnost.')
          const old = db.shifts.find((x) => x.person === uid && x.day === inv.day)
          if (old) {
            const previous = required(db.sites, old.site)
            requireThat(
              old.site === inv.from && old.worked === null && !previous.closed,
              'Raspored se promijenio. Zatraži novi poziv.',
            )
            db.shifts = db.shifts.filter((x) => x !== old)
            notify(managers(previous), me.name + ' · Promjena gradilišta za ' + dateLabel(inv.day), 'sites', {
              site: previous.id,
              tab: 'agenda',
              day: inv.day,
            })
          }
          addGuest(db, s, uid, inv.day)
        }
        notify(
          [...managers(s), inv.author],
          me.name +
            ' · ' +
            (data.reply === 'accept' ? 'Poziv prihvaćen' : 'Poziv odbijen') +
            ' · ' +
            dateLabel(inv.day),
          'sites',
          { site: s.id, tab: 'agenda', day: inv.day },
        )
      }
      db.invites = db.invites.filter((x) => x.id !== id)
      break
    }
    case 'assignedHours':
    case 'guestHours': {
      const date = day(data.day)
      const s = required(db.sites, data.site)
      const row = db.shifts.find((x) => x.site === s.id && x.day === date && x.person === data.person)
      permit(row && !s.closed)
      if (action === 'guestHours') permit(row.guest && (manages(s.id) || (lead && row.person === uid)))
      else
        permit(
          manages(s.id) &&
            ((db.former || []).some((p) => p.id === row.person) ||
              (!row.guest && required(db.people, row.person).role === 'worker')),
        )
      requireThat(!leaveOn(db, row.person, date), 'Provjeri datum i odsutnosti.')
      const minutes = data.worked === '' ? null : numeric(data.worked, 0, 1440)
      checkHours(row.person, date, minutes)
      row.worked = minutes
      notify([row.person], 'Ažurirani sati · ' + dateLabel(date), 'schedule', { day: date })
      notify(managers(s), s.name + ' · Ažurirani sati · ' + dateLabel(date), 'sites', {
        site: s.id,
        tab: 'agenda',
        day: date,
      })
      break
    }
    case 'vehicleInfo':
    case 'removeVehicleInfo':
    case 'toggleVehicleInfo': {
      permit(drives(data.vehicle))
      const v = required(db.vehicles, data.vehicle)
      const info = v.info || []
      const old = id ? required(info, id) : null
      if (action === 'vehicleInfo') {
        const due = data.due ? day(data.due) : ''
        const at = data.at ?? ''
        requireThat(at === '' || (due && validClock(at)), 'Za termin upiši datum i ispravno vrijeme.')
        const note = optionalText(data.note, 500)
        requireThat(due || note, 'Dodaj datum ili napomenu.')
        const item = {
          id: old?.id ?? randomUUID(),
          name: line(data.name),
          due,
          at,
          note,
          done: Boolean(old?.done && old.due === due && old.at === at),
        }
        v.info = old ? info.map((i) => (i === old ? item : i)) : [...info, item]
      } else {
        requireThat(old, 'Nije pronađena stavka.')
        if (action === 'removeVehicleInfo') v.info = info.filter((i) => i !== old)
        else old.done = !old.done
      }
      notify([v.driver, ...office], v.plate + ' · Ažurirane informacije o vozilu', 'vehicles', {
        vehicle: v.id,
      })
      break
    }
    case 'shift':
    case 'removeShift': {
      permit(director || lead)
      const p = required(db.people, data.person)
      const original = required(db.people, data.original || p.id)
      const date = day(data.day)
      const old = db.shifts.find((s) => s.person === original.id && s.day === date)
      if (data.original) requireThat(old, 'Zapis više ne postoji.', 409)
      if (old?.guest) permit(action === 'removeShift' && manages(old.site))
      if (old) {
        const previous = activeSite(old.site)
        permit(action === 'removeShift' || old.guest || canSchedule(previous, original))
        requireThat(
          !leaveOn(db, original.id, date) || old.worked === null,
          'Postoje sati za dan odsutnosti. Prije ispravka uprava treba provjeriti odsutnost.',
        )
      }
      const label = dateLabel(date)
      if (action === 'removeShift') {
        requireThat(old && old.site === data.site, 'Zapis nije pronađen.')
        db.shifts = db.shifts.filter((x) => x !== old)
        notify([original.id], 'Uklonjeno iz rasporeda · ' + label, 'schedule', { day: date })
        break
      }
      const s = activeSite(data.site)
      permit(canSchedule(s, p))
      if (data.original !== undefined)
        requireThat(
          data.original ? old?.site === s.id : !old,
          'Zaposlenik je već raspoređen. Provjeri dnevni raspored.',
          409,
        )
      const { start, end } = workday(db, s.id, date)
      if (data.start !== undefined || data.end !== undefined) {
        checkTime(data)
        requireThat(
          data.start === start && data.end === end,
          'Radno vrijeme mijenja se za cijelu ekipu.',
          409,
        )
      }
      const worked = data.worked === '' ? null : numeric(data.worked, 0, 1440)
      requireThat(!leaveOn(db, p.id, date), 'Zaposlenik je odsutan tog dana.')
      const existing = db.shifts.find((x) => x.person === p.id && x.day === date && x !== old)
      requireThat(
        !(db.pastWork || []).some((r) => r.day === date && r.person === p.id && r.site === s.id),
        'Vrati osobu kroz Dodaj zaposlenika kako bi se sačuvali prethodni sati.',
      )
      checkHours(p.id, date, worked)
      if (existing) {
        checkHours(original.id, date, existing.worked)
        requireThat(
          data.swap === true && !existing.guest && existing.site === s.id && old?.site === s.id,
          'Zaposlenik je već u rasporedu za taj datum.',
        )
        requireThat(!leaveOn(db, original.id, date), 'Zaposlenik je odsutan tog dana.')
        existing.person = original.id
      }
      const shift = { person: p.id, day: date, site: s.id, start, end, worked }
      if (old) Object.assign(old, shift)
      else db.shifts.push(shift)
      notify([p.id, original.id], 'Promjena rasporeda i sati · ' + label, 'schedule', { day: date })
      break
    }
    case 'site': {
      permit(director)
      const current = id ? activeSite(id) : null
      const manager = required(db.people, data.lead)
      requireThat(['lead', 'director'].includes(manager.role), 'Odaberi voditelja ili direktora.')
      const others = data.others ?? current?.others ?? []
      const team = data.team ?? current?.team ?? []
      requireThat(
        Array.isArray(others) &&
          others.every((x) => required(db.people, x).role === 'lead') &&
          Array.isArray(team) &&
          team.every((x) => required(db.people, x).role === 'worker'),
        'Provjeri voditelje i ekipu.',
      )
      const site = {
        name: line(data.name),
        address: line(data.address, 200),
        lead: manager.id,
        others: [...new Set(others.filter((x) => x !== manager.id))],
        team: [...new Set(team)],
        phase: line(data.phase),
        note: optionalText(data.note, 500),
      }
      const joining = site.team.filter((id) => !current?.team.includes(id))
      for (const other of db.sites) {
        if (other === current || other.closed) continue
        const moved = other.team.filter((id) => joining.includes(id))
        if (!moved.length) continue
        other.team = other.team.filter((id) => !moved.includes(id))
        notify(managers(other), other.name + ' · Promjena stalne ekipe', 'sites', {
          site: other.id,
          tab: 'crew',
        })
      }
      notify(joining, 'Dodjela ekipi · ' + site.name, 'schedule')
      if (current) Object.assign(current, site)
      else db.sites.push({ id: randomUUID(), ...site })
      const saved = current || db.sites.at(-1)
      db.invites = (db.invites || []).filter((inv) => inv.site !== saved.id || inv.person !== saved.lead)
      for (const row of db.shifts)
        if (row.guest && row.site === saved.id && row.person === saved.lead && row.day >= now)
          delete row.guest
      notify(managers(saved), 'Dodjela ili izmjena gradilišta · ' + site.name, 'sites', {
        site: saved.id,
        tab: 'info',
      })
      break
    }
    case 'vehicle': {
      permit(director || (id && drives(id) && data.driver === uid))
      const person = required(db.people, data.driver)
      requireThat(['lead', 'director'].includes(person.role), 'Odaberi voditelja ili direktora.')
      const vehicle = {
        model: line(data.model),
        plate: line(data.plate, 20).toUpperCase(),
        driver: person.id,
        year: numeric(data.year, 1950, 2099),
        km: numeric(data.km, 0, 9999999),
        nextKm: numeric(data.nextKm, 0, 9999999),
        service: day(data.service),
        registration: day(data.registration),
      }
      requireThat(
        !db.vehicles.some((v) => v.id !== id && v.plate === vehicle.plate),
        'Registracija već postoji.',
      )
      if (id) Object.assign(required(db.vehicles, id), vehicle)
      else db.vehicles.push({ id: randomUUID(), ...vehicle })
      const saved = id ? required(db.vehicles, id) : db.vehicles.at(-1)
      notify([person.id, ...office], 'Podaci o vozilu · ' + vehicle.plate, 'vehicles', { vehicle: saved.id })
      break
    }
    case 'retire': {
      permit(director && id !== uid && id !== 'admin')
      const employee = required(db.people, id)
      permit(me.role === 'admin' || employee.role !== 'director')
      requireThat(data.confirm === 'yes', 'Potvrdi uklanjanje zaposlenika.')
      const sites = db.sites.filter((s) => !s.closed)
      const vehicles = db.vehicles.filter((v) => v.driver === id)
      const assignment = sites.some((s) => s.lead === id) || vehicles.length > 0
      const next = data.replacement === 'none' ? '' : data.replacement
      if (assignment) {
        requireThat(
          data.replacement === 'none' ||
            (next &&
              next !== id &&
              db.people.some((p) => p.id === next && ['lead', 'director'].includes(p.role))),
          'Odaberi tko preuzima zaduženja ili ih ostavi nedodijeljena.',
        )
      }
      for (const s of sites) {
        const wasLead = s.lead === id
        if (wasLead) s.lead = next
        s.others = (s.others || []).filter((x) => x !== id && x !== s.lead)
        s.team = s.team.filter((x) => x !== id)
        if (wasLead && next) {
          for (const row of db.shifts)
            if (row.site === s.id && row.person === next && row.day >= now) delete row.guest
          notify([next], 'Dodjela gradilišta · ' + s.name, 'sites', { site: s.id, tab: 'info' })
        }
      }
      for (const v of vehicles) {
        v.driver = next
        if (next) notify([next], 'Zaduženje vozila · ' + v.plate, 'vehicles', { vehicle: v.id })
      }
      db.shifts = db.shifts.filter(
        (r) => r.person !== id || r.day < now || (r.day === now && r.worked !== null),
      )
      db.invites = (db.invites || []).filter(
        (r) =>
          r.person !== id && r.author !== id && !sites.some((s) => s.id === r.site && s.lead === r.person),
      )
      for (const r of db.requests) {
        if (r.author !== id || r.group === 'material') continue
        if (r.status === 'Na čekanju' || (r.group === 'gear' && r.status === 'Odobreno'))
          r.status = 'Poništeno'
        if (activeLeave(r) && r.to > now) {
          if (r.from > now) r.status = 'Poništeno'
          else {
            r.previousEnd = r.to
            r.to = now
          }
        }
      }
      db.alerts = db.alerts.filter((a) => a.to !== id)
      const { name, job, role } = employee
      ;(db.former ??= []).push({ id, name, job, role, ended: now, endedBy: uid })
      db.people = db.people.filter((p) => p.id !== id)
      break
    }
    case 'person': {
      permit(director)
      const role = data.role
      if (id && id !== uid && me.role !== 'admin' && required(db.people, id).role === 'director')
        permit(role === 'director')
      requireThat(['worker', 'lead', 'director'].includes(role), 'Odaberi ulogu.')
      requireThat(id !== uid || role === 'director', 'Ne možeš ukloniti vlastita direktorska prava.')
      if (id && role === 'worker')
        requireThat(
          !db.sites.some((s) => !s.closed && managers(s).includes(id)) &&
            !db.vehicles.some((v) => v.driver === id),
          'Prvo dodijeli gradilišta i vozila drugom voditelju.',
        )
      if (id && role !== 'lead')
        requireThat(
          !db.sites.some((s) => !s.closed && s.others?.includes(id)),
          'Prvo promijeni dodatne voditelje.',
        )
      const person = {
        name: line(data.name),
        job: line(data.job),
        phone: line(data.phone, 30),
        email: optionalText(data.email, 160).toLowerCase(),
        role,
      }
      requireThat(
        /^[+\d][\d /()-]{5,}$/.test(person.phone) &&
          (!person.email || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(person.email)),
        'Provjeri telefon i e-poštu.',
      )
      if (id) {
        Object.assign(required(db.people, id), person)
        if (role !== 'lead') db.invites = (db.invites || []).filter((i) => i.person !== id)
        if (role !== 'worker')
          for (const s of db.sites) if (!s.closed) s.team = s.team.filter((x) => x !== id)
        notify([id], 'Ažurirani su tvoji podaci.', 'profile')
      } else db.people.push({ id: randomUUID(), ...person })
      break
    }
    default:
      throw new Issue('Nepoznata radnja.')
  }
  db.revision++
  db.alerts.unshift(...events)
  return events
}
