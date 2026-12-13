import { add, days, duration, monday, activeLeave } from './calendar.js'
import {
  icon,
  esc,
  btn,
  fmt,
  short,
  weekday,
  period,
  hours,
  total,
  time,
  person,
  site,
  myShifts,
  map,
  contact,
  empty,
  detail,
  arrows,
  cap,
  panel,
} from './ui.js'

function gathering(db, day, siteId) {
  return db.meetings.find((m) => m.day === day && m.site === siteId)
}
function gatheringText(m) {
  return m
    ? `<span class="gathering">${icon('MapPin', 16)} <span><b>Okupljanje u ${m.at}</b> · ${esc(m.place)}</span></span>`
    : ''
}
function shiftRow(db, day, s, showHours) {
  const today = day === db.today
  const heading = weekday(day)
  const when = `<span class="day"><b>${+day.slice(-2)}.</b><span>${heading.slice(0, 3)}</span></span>`
  const absence = db.requests.find(
    (r) => r.author === db.me.id && activeLeave(r) && r.from <= day && r.to >= day,
  )
  if (absence)
    return `<div class="shift off ${today ? 'today' : ''}">${when}<strong>${esc(absence.kind)}</strong><span class="amount">Odsutnost</span></div>`
  const meetings = showHours ? [] : db.meetings.filter((m) => m.day === day)
  if (!s && meetings.length)
    return `<div class="shift off">${when}<div class="flex">${meetings.map((m) => `<div><strong>${esc(m.name)}</strong>${gatheringText(m)}</div>`).join('')}<small>Nisi u rasporedu za rad.</small></div></div>`
  const name = s ? esc(site(db, s.site).name) : 'Slobodno'
  const title = `<span class="shift-name"><strong>${name}</strong>${s ? `<small>${icon('Clock3', 15)} ${time(s)}</small>` : ''}${gatheringText(meetings[0])}</span>`
  const value = showHours
    ? s?.worked == null
      ? s?.planned != null
        ? 'Plan · ' + hours(s.planned)
        : s && day <= db.today
          ? 'Čeka unos'
          : '—'
      : hours(s.worked)
    : s
      ? hours(s.planned ?? duration(s))
      : ''
  const end = `<span class="amount">${value}</span>${s ? icon('ChevronRight', 18) : '<span class="space"></span>'}`
  const cls = 'shift' + (today ? ' today' : '') + (!s ? ' off' : '')
  const body = when + title + (today ? '<span class="tag">Danas</span>' : '') + end
  if (s)
    return btn(
      'details',
      body,
      cls,
      day,
      `${heading}, ${fmt(day)}, ${name}, ${time(s)}, ${value}${meetings[0] ? ', okupljanje ' + meetings[0].at + ', ' + meetings[0].place : ''}`,
    )
  return `<div class="${cls}">${body}</div>`
}

function banner(db, s) {
  if (!s)
    return `<div class="banner"><h2>Nema planiranog rada</h2><p>Ovdje će se prikazati tvoj sljedeći radni dan.</p></div>`
  const location = site(db, s.site)
  const when =
    s.day === db.today ? 'Danas' : s.day === add(db.today, 1) ? 'Sutra' : weekday(s.day) + ', ' + short(s.day)
  return `<section class="banner"><div class="banner-text">
    <div class="shift-time">${icon('Clock3', 18)} ${when} <span>·</span> ${time(s)}</div>
    <h2>${esc(location.name)}</h2>
    <p>${icon('MapPin', 18)} ${esc(location.address)}</p>
    ${gatheringText(gathering(db, s.day, s.site))}
    <div class="actions">${btn('details', 'Detalji dana', 'btn primary', s.day)}${map(location)}</div>
  </div></section>`
}

function totals(list, caption, link) {
  const worked = total(list)
  const planned = total(
    list.filter((r) => !r.prior),
    true,
  )
  return `<div class="totals"><div class="sum"><strong>${hours(worked)}</strong> evidentirano</div>
    <progress aria-label="Evidentirano od planiranih sati" max="${planned || 1}" value="${Math.min(worked, planned || 1)}"></progress>
    <div class="between"><span>${caption}</span><b>Planirano ${hours(planned)}</b></div></div>
    ${link ? btn('nav', `Pregled svih sati ${icon('ChevronRight', 17)}`, 'more', 'hours') : ''}`
}

export function schedule(db, ui) {
  const shifts = myShifts(db)
  const next = shifts.find(
    (s) => s.day >= db.today && s.worked === null && !s.absence && !site(db, s.site).closed,
  )
  const week = days(ui.week, 7)
  const list = shifts.filter((s) => week.includes(s.day))
  const prior = (db.pastWork || []).filter((r) => r.person === db.me.id && week.includes(r.day))
  const thisWeek = ui.week === monday(db.today)
  const manager = next && person(db, site(db, next.site).lead)
  const controls = `<div class="controls">${!thisWeek ? btn('now', 'Danas', 'btn subtle') : ''}${arrows('week', period(ui.week), 'tjedan')}</div>`
  const rows = week
    .map((d) =>
      shiftRow(
        db,
        d,
        list.find((s) => s.day === d),
        false,
      ),
    )
    .join('')
  return `<div class="heading"><h1>Moj raspored</h1><div class="date">${icon('CalendarDays', 18)}${weekday(db.today)}, ${fmt(db.today)}</div></div>
  ${db.invites
    .filter((i) => i.person === db.me.id)
    .map((i) =>
      btn(
        'invite',
        icon('HardHat') + ' Poziv za ispomoć · ' + esc(i.name) + ' · ' + fmt(i.day),
        'btn offer',
        i.id,
      ),
    )
    .join('')}
  ${banner(db, next)}
  <div class="columns">
    ${panel('Tjedni raspored', rows, controls)}
    <aside>${panel(
      'Moji sati',
      totals([...list.filter((s) => !s.absence), ...prior], thisWeek ? 'Ovaj tjedan' : period(ui.week), true),
      icon('Clock3', 21),
    )}
    ${manager && manager.id !== db.me.id ? panel('Voditelj gradilišta', `<div class="inset">${contact(manager)}</div>`, icon('HardHat', 22)) : ''}
    </aside>
  </div>`
}

export function hourPage(db, ui) {
  const first = ui.month
  const list = [...myShifts(db), ...(db.pastWork || []).filter((r) => r.person === db.me.id)].filter((s) =>
    s.day.startsWith(first.slice(0, 7)),
  )
  const sum = totals(
    list.filter((s) => !s.absence),
    cap(fmt(first, { month: 'long' })),
    false,
  )
  const recorded = list.filter((s) => s.worked !== null)
  const breakdown = db.sites
    .map((s) => {
      const assigned = recorded.filter((shift) => shift.site === s.id)
      return assigned.length ? detail(esc(s.name), hours(total(assigned))) : ''
    })
    .join('')
  const timeline = days(first, 31).filter(
    (d) =>
      d.startsWith(first.slice(0, 7)) &&
      (list.some((s) => s.day === d) ||
        db.requests.some((r) => r.author === db.me.id && activeLeave(r) && r.from <= d && r.to >= d)),
  )
  const rows =
    timeline
      .map((d) => {
        const current = list.find((s) => !s.prior && s.day === d)
        const prior = list.filter((s) => s.prior && s.day === d)
        return (
          (current || !prior.length ? shiftRow(db, d, current, true) : '') +
          prior
            .map(
              (s) =>
                `<div class="shift"><span class="day"><b>${+d.slice(-2)}.</b><span>${weekday(d).slice(0, 3)}</span></span><span class="shift-name"><strong>${esc(site(db, s.site).name)}</strong><small>Prije premještaja</small></span><span class="amount">${hours(s.worked)}</span></div>`,
            )
            .join('')
        )
      })
      .join('') || empty('Za ovaj mjesec još nema zapisa.')
  return `<div class="heading"><h1>Moji sati</h1>${arrows('month', cap(fmt(first, { month: 'long', year: 'numeric' })), 'mjesec')}</div>
    <div class="columns hours-page">${panel('Dnevna evidencija', rows)}
     <aside>${panel('Ukupno sati', sum, icon('Clock3'))}
     ${panel('Po gradilištu', `<div class="inset">${breakdown || empty('Još nema evidentiranih sati.')}</div>`)}</aside></div>`
}

export function details(db, day) {
  const s = myShifts(db).find((s) => s.day === day)
  const loc = site(db, s.site)
  return `<h3>${esc(loc.name)}</h3>${s.guest ? '<span class="tag">Voditelj u ispomoći</span>' : ''}<p class="muted">${esc(loc.address)}</p>
    ${gatheringText(gathering(db, s.day, s.site))}
    ${detail('Datum', weekday(day) + ', ' + fmt(day))}${detail('Radno vrijeme', time(s))}${detail('Planirano', hours(s.planned ?? duration(s)))}
    ${detail('Evidentirano', s.worked === null ? 'Nije upisano' : hours(s.worked))}
    ${loc.note ? '<h4>Opće upute za dolazak</h4><p class="note">' + esc(loc.note) + '</p>' : ''}<h4>Voditelj gradilišta</h4>${contact(person(db, loc.lead))}
    <div class="actions">${s.guest && !loc.closed && db.lead ? btn('ownGuestHours', 'Upiši svoje sate', 'btn primary', day) : ''}${db.director || db.lead ? btn('openDiary', icon('NotebookPen', 16) + ' Dnevnik', 'btn subtle', day) : ''}${map(loc)}</div>`
}
