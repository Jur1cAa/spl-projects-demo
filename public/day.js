import { workday, activeLeave } from './calendar.js'
import {
  icon,
  esc,
  btn,
  ib,
  fmt,
  weekday,
  hours,
  total,
  time,
  find,
  person,
  avatar,
  empty,
  input,
  select,
  form,
  choices,
  make,
  hidden,
} from './ui.js'

function tile(action, glyph, title, text, editable) {
  const content = `${icon(glyph, 20)}<span class="flex"><small>${title}</small><strong>${esc(text)}</strong></span>${editable ? icon('Pencil', 16) : ''}`
  return editable ? btn(action, content, 'day-item') : `<div class="day-item">${content}</div>`
}

export function dayAgenda(db, ui, s) {
  const date = ui.day
  const team = db.shifts.filter((r) => r.site === s.id && r.day === date)
  const prior = (db.pastWork || []).filter((r) => r.site === s.id && r.day === date)
  const present = team.filter((r) => !r.absence).length
  const canEdit = !s.closed
  const plan = workday(db, s.id, date)
  const meeting = plan.meeting
  const controls = `<div class="daypicker">${ib('day', 'ChevronLeft', 'Prethodni dan', '-1')}<input aria-label="Datum rada" type="date" value="${date}" data-model="day" min="1900-01-01" max="2099-12-31">${ib('day', 'ChevronRight', 'Sljedeći dan', '1')}</div>`
  const when = tile('workday', 'Clock3', 'Radno vrijeme', time(plan), canEdit)
  const where = meeting
    ? tile('meeting', 'MapPin', 'Okupljanje', meeting.at + ' · ' + meeting.place, canEdit)
    : canEdit
      ? btn('meeting', icon('MapPin') + ' Dodaj okupljanje', 'day-item add-meeting')
      : ''
  const controlsForDay = `<div class="day-tools">${when}${where}</div>`
  const rows = team
    .map((r) => {
      const p = person(db, r.person)
      const amount = r.absence
        ? esc(r.absence)
        : r.worked !== null
          ? hours(r.worked)
          : date > db.today
            ? r.planned == null
              ? 'Planirano'
              : 'Plan · ' + hours(r.planned)
            : 'Čeka unos'
      const role = r.guest
        ? 'Voditelj u ispomoći'
        : r.person === s.lead
          ? 'Glavni voditelj'
          : s.others?.includes(r.person)
            ? 'Voditelj'
            : p.job
      const body = `${avatar(p)}<div class="flex"><strong>${esc(p.name)}${p.id === db.me.id ? ' (ja)' : ''}</strong><small>${esc(role)}</small></div><span class="muted">${amount}</span>`
      if (r.hoursOnly && r.absence) return `<div class="person">${body}</div>`
      if (r.hoursOnly && canEdit)
        return btn('assignedHours', body + icon('Pencil', 17), 'person full', r.person)
      return canEdit && (r.guest || s.allowed.includes(r.person))
        ? btn(r.guest ? 'guestHours' : 'shift', body + icon('Pencil', 17), 'person full', r.person)
        : `<div class="person">${body}</div>`
    })
    .join('')
  // Odsutnost bez smjene nije radna obveza i ne povećava broj članova ekipe.
  const unassigned = db.director
    ? db.requests
        .filter(
          (r) =>
            activeLeave(r) &&
            r.from <= date &&
            date <= r.to &&
            (r.originSite === s.id ||
              s.team.includes(r.author) ||
              s.lead === r.author ||
              s.others?.includes(r.author)) &&
            !db.shifts.some((x) => x.person === r.author && x.day === date),
        )
        .map((r) => {
          const p = person(db, r.author)
          return btn(
            'decision',
            avatar(p) +
              '<span class="flex"><strong>' +
              esc(p.name) +
              '</strong><small>Bez rasporeda rada</small></span><span class="muted">' +
              esc(r.kind) +
              '</span>' +
              icon('ChevronRight', 16),
            'person full',
            r.id,
          )
        })
        .join('')
    : ''
  const waiting = db.invites.filter((i) => i.site === s.id && i.day === date)
  const pending = waiting
    .map(
      (i) =>
        `<div class="person">${avatar(person(db, i.person))}<div class="flex"><strong>${esc(person(db, i.person).name)}</strong><small>Čeka se potvrda premještaja</small></div>${btn('cancelInvite', 'Povuci poziv', 'btn subtle', i.id)}</div>`,
    )
    .join('')
  const recorded = prior.length
    ? '<div class="before-move"><h3>Odrađeno prije premještaja</h3>' +
      prior
        .map((r) => {
          const p = person(db, r.person)
          const body =
            avatar(p) +
            '<span class="flex">' +
            esc(p.name) +
            '</span><strong>' +
            hours(r.worked) +
            '</strong>'
          return canEdit
            ? btn('priorHours', body + icon('Pencil', 16), 'person full', r.person)
            : '<div class="person">' + body + '</div>'
        })
        .join('') +
      '</div>'
    : ''
  const manage = canEdit
    ? `<div class="daily-actions">${make('shift', 'Dodaj zaposlenika')}${btn('guest', icon('HardHat', 18) + ' Dodaj voditelja', 'btn subtle')}${db.director ? btn('assignLeave', icon('CalendarDays', 18) + ' Upiši odsutnost', 'btn subtle day-leave') : ''}</div>`
    : ''
  return `<div class="between calendar-line"><div><strong>${weekday(date)}</strong><small>Ekipa · ${present} &nbsp;·&nbsp; ${
    date > db.today
      ? 'Planirano ' +
        hours(
          total(
            team.filter((r) => !r.absence),
            true,
          ),
        )
      : 'Ukupno ' + hours(total(team) + total(prior))
  }</small></div>${controls}</div>
  ${controlsForDay}${rows + unassigned || empty('Za ovaj dan još nitko nije u rasporedu.')}${pending}${recorded}${manage}`
}

const actualInput = (record, future = false) => {
  const value = record?.planned ?? record?.worked
  return (
    input(
      future ? 'Planirani sati (npr. 7,5)' : 'Odrađeni sati (npr. 7,5)',
      'actual',
      value == null ? '' : (value / 60).toLocaleString('hr-HR', { maximumFractionDigits: 2 }),
      'text',
      'inputmode="decimal" placeholder="npr. 7,5"',
    ) +
    (future
      ? '<small>Upisani sati ulaze u evidenciju na datum rada. Ostavi prazno ako ih želiš unijeti kasnije.</small>'
      : '')
  )
}
const leaveBtn = (id) => btn('assignLeave', icon('CalendarDays', 17) + ' Upiši odsutnost', 'btn subtle', id)
const removeBtn = (id) => btn('confirmRemove', icon('Trash2', 16) + ' Ukloni iz rasporeda', 'btn danger', id)
const replyMessage = (db, invite) => {
  const prior = db.shifts.find((x) => x.person === db.me.id && x.day === invite.day)
  return `<h3>${esc(invite.name)}</h3><p class="muted">${fmt(invite.day)}</p>
    <p class="note">${prior ? 'Prihvaćanjem će se tvoj raspored za taj dan premjestiti s gradilišta „' + esc(find(db.sites, prior.site).name) + '”.' : 'Prihvaćanjem ćeš biti dodan u ekipu za taj dan.'} Glavni voditelj ostaje isti.</p>`
}

export function dayEditor(db, ui, s, action, id) {
  if (action === 'invite') {
    const inv = find(db.invites, id)
    if (!inv) return ['Poziv', empty('Poziv više nije aktivan.')]
    return [
      'Poziv za ispomoć',
      form(
        'guestReply',
        hidden('day', inv.day) +
          replyMessage(db, inv) +
          select('Odgovor', 'reply', [
            ['accept', 'Prihvaćam'],
            ['decline', 'Odbijam'],
          ]),
        'Potvrdi',
        inv.id,
      ),
    ]
  }
  if (action === 'cancelInvite') {
    const inv = find(db.invites, id)
    return [
      'Povuci poziv',
      form(action, `<p>${esc(person(db, inv.person).name)} · ${fmt(inv.day)}</p>`, 'Povuci poziv', id),
    ]
  }
  if (action === 'shift' || action === 'guestHours') {
    const absent = db.shifts.find((r) => r.site === s?.id && r.day === ui.day && r.person === id && r.absence)
    if (absent && db.director) {
      const r = db.requests.find(
        (x) => activeLeave(x) && x.author === id && x.from <= ui.day && x.to >= ui.day,
      )
      if (r)
        return [
          'Odsutnost',
          '<h3>' +
            esc(person(db, id).name) +
            '</h3><p>' +
            esc(r.kind) +
            ' · ' +
            fmt(r.from) +
            (r.to === r.from ? '' : ' – ' + fmt(r.to)) +
            '</p><p class="note">' +
            (absent.protectedHours
              ? 'Nakon poništavanja prethodno upisani sati ponovno ulaze u zbroj.'
              : 'Odsutnost vrijedi za cijeli dan.') +
            '</p>' +
            btn('decision', 'Poništi odsutnost', 'btn subtle', r.id),
        ]
    }
    if (absent)
      return [
        'Odsutnost',
        `<h3>${esc(person(db, id).name)}</h3><p class="muted">${fmt(ui.day)}</p>
      <p class="note">Za dan odsutnosti ne možeš upisati sate. ${absent.protectedHours ? 'Prethodno upisani sati ostaju sačuvani. Za ispravak je potrebno provjeriti odsutnost s upravom.' : 'Po potrebi dodaj drugog zaposlenika u dnevni raspored.'}</p>${absent.protectedHours ? '' : removeBtn(id)}`,
      ]
  }
  if (action === 'ownGuestHours' || action === 'guestHours') {
    const self = action === 'ownGuestHours'
    const date = self ? id : ui.day
    const record = db.shifts.find((x) => x.guest && x.day === date && x.person === (self ? db.me.id : id))
    if (!record) return ['Ispomoć', empty('Zapis više ne postoji.')]
    const fields =
      hidden('person', record.person) +
      hidden('day', date) +
      hidden('site', record.site) +
      `<h3>${esc(person(db, record.person).name)}</h3><p class="muted">${fmt(date)} · ${time(record)}</p>`
    const remove = self ? '' : (db.director ? leaveBtn(record.person) : '') + removeBtn(record.person)
    if (record.absence) return ['Voditelj u ispomoći', fields + remove]
    return [
      'Sati voditelja u ispomoći',
      form('guestHours', fields + actualInput(record, date > db.today) + remove),
    ]
  }
  if (!s) return
  const date = ui.day
  const plan = workday(db, s.id, date)
  const head =
    hidden('day', date) + hidden('site', s.id) + `<p class="muted">${esc(s.name)} · ${fmt(date)}</p>`
  const texts = head + `<p class="fixed-time">${icon('Clock3', 17)} ${time(plan)}</p>`
  if (action === 'guest' || (action === 'shift' && !id)) {
    const guest = action === 'guest'
    const title = guest ? 'Dodaj voditelja' : 'Dodaj zaposlenika'
    const blocked = new Set(db.unavailable.filter((r) => r.from <= date && date <= r.to).map((r) => r.person))
    const busy = new Set((db.reserved || []).filter((r) => r.day === date).map((r) => r.person))
    const here = new Set()
    for (const r of db.shifts.filter((x) => x.day === date)) (r.site === s.id ? here : busy).add(r.person)
    const candidates = db.people
      .filter(
        (p) =>
          !here.has(p.id) &&
          !blocked.has(p.id) &&
          (guest
            ? db.leads.includes(p.id) && p.id !== s.lead && p.id !== db.me.id
            : db.schedulable.includes(p.id) &&
              (!db.directors?.includes(p.id) || s.allowed.includes(p.id)) &&
              (!db.leads.includes(p.id) || p.id === s.lead || p.id === db.me.id || s.others?.includes(p.id))),
      )
      .sort(
        (a, b) =>
          Number(b.id === s.lead || s.team.includes(b.id)) -
            Number(a.id === s.lead || s.team.includes(a.id)) || a.name.localeCompare(b.name, 'hr'),
      )
    if (!candidates.length)
      return [
        title,
        empty(
          guest ? 'Nema dostupnih voditelja za ovaj dan.' : 'Nema drugih dostupnih zaposlenika za ovaj dan.',
        ),
      ]
    const options = [
      ['', 'Odaberi osobu'],
      ...candidates.map((p) => [
        p.id,
        p.name + (db.directors?.includes(p.id) ? ' · Direktor' : '') + (busy.has(p.id) ? ' · premjesti' : ''),
      ]),
    ]
    return [
      title,
      form(
        guest ? 'guest' : 'assignDay',
        texts +
          select(guest ? 'Voditelj u ispomoći' : 'Zaposlenik', 'person', options) +
          '<p id="moveHint" class="note" hidden></p>' +
          actualInput(null, date > db.today) +
          '<small>Vrijedi samo za odabrani datum.' +
          (guest && s.lead ? ' Glavni voditelj ostaje ' + esc(person(db, s.lead).name) + '.' : '') +
          '</small>',
        'Dodaj za ovaj dan',
      ),
    ]
  }
  switch (action) {
    case 'priorHours': {
      const r = db.pastWork.find((r) => r.day === date && r.person === id && r.site === s.id)
      return [
        'Sati prije premještaja',
        form(
          action,
          hidden('person', id) +
            head +
            '<h3>' +
            esc(person(db, id).name) +
            '</h3>' +
            actualInput(r) +
            '<small>Za brisanje prethodnih sati isprazni polje i spremi.</small>',
        ),
      ]
    }
    case 'assignedHours': {
      const row = db.shifts.find((r) => r.hoursOnly && r.day === date && r.person === id && r.site === s.id)
      if (!row) return ['Odrađeni sati', empty('Zapis više nije dostupan.')]
      return [
        date > db.today ? 'Planirani sati' : 'Odrađeni sati',
        form(
          action,
          hidden('person', id) +
            `<h3>${esc(person(db, id).name)}</h3>` +
            texts +
            actualInput(row, date > db.today) +
            (person(db, id)?.former ? '' : removeBtn(id)),
        ),
      ]
    }
    case 'workday':
      return [
        'Radno vrijeme',
        form(
          action,
          head +
            `<div class="pair">${input('Početak', 'start', plan.start, 'time')}${input('Kraj', 'end', plan.end, 'time')}</div><small>Vrijedi za cijelu ekipu na ovaj datum. Odrađeni sati ostaju sačuvani.</small>`,
        ),
      ]
    case 'meeting':
      return [
        'Okupljanje ekipe',
        form(
          action,
          head +
            input('Vrijeme okupljanja', 'at', plan.meeting?.at || '', 'time') +
            input(
              'Mjesto okupljanja',
              'place',
              plan.meeting?.place || '',
              'text',
              'required maxlength="180" placeholder="Npr. parkiralište ispred skladišta"',
            ) +
            '<small>Ekipa će vidjeti dogovor u svom rasporedu.</small>' +
            (plan.meeting
              ? btn('removeMeeting', icon('Trash2', 16) + ' Ukloni okupljanje', 'btn danger')
              : ''),
        ),
      ]
    case 'removeMeeting':
      return [
        'Ukloni okupljanje',
        form(action, head + `<p>${esc(plan.meeting.at)} · ${esc(plan.meeting.place)}</p>`, 'Ukloni'),
      ]
    case 'shift': {
      const current = db.shifts.find((x) => x.person === id && x.day === date && x.site === s.id)
      const blocked = new Set(
        db.unavailable.filter((r) => r.from <= date && date <= r.to).map((r) => r.person),
      )
      for (const row of db.reserved || []) if (row.day === date) blocked.add(row.person)
      const options = db.people
        .filter((p) => !blocked.has(p.id))
        .filter(
          (p) =>
            s.allowed.includes(p.id) &&
            (!db.leads.includes(p.id) || p.id === id || p.id === s.lead || s.others?.includes(p.id)),
        )
        .flatMap((p) => {
          const booked = db.shifts.find((x) => x.person === p.id && x.day === date)
          if (booked && p.id !== id && (!current || booked.site !== s.id || booked.absence || booked.guest))
            return []
          return [[p.id, p.name + (booked && id !== p.id ? ' · zamijeni sate' : '')]]
        })
      if (!options.length)
        return ['Dodaj zaposlenika', empty('Svi dostupni članovi ekipe već su u rasporedu za ovaj dan.')]
      const fields =
        hidden('original', id) +
        texts +
        select('Zaposlenik', 'person', options, id) +
        '<p id="swapInfo" class="note" hidden></p>' +
        actualInput(current, date > db.today) +
        (current && db.director ? leaveBtn(id) : '') +
        (current ? removeBtn(id) : '')
      return [current ? 'Uredi dnevni zapis' : 'Dodaj zaposlenika', form(action, fields)]
    }
    case 'confirmRemove':
      return [
        'Ukloni iz rasporeda',
        form(
          'removeShift',
          hidden('person', id) +
            hidden('day', date) +
            hidden('site', s.id) +
            `<p>${esc(person(db, id).name)} · ${fmt(date)}</p><p>Uklonit će se i pripadajući sati.</p>`,
          'Ukloni',
        ),
      ]
  }
}
