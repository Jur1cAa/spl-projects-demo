import { add, date, activeLeave } from './calendar.js'
import { btn, esc, icon, avatar, hours, fmt } from './ui.js'

export function periodBounds(month) {
  const from = month + '-01',
    next = date(from)
  next.setUTCMonth(next.getUTCMonth() + 1)
  return { from, to: add(next.toISOString().slice(0, 10), -1) }
}
const shortDate = (day) => fmt(day, { year: 'numeric', month: '2-digit', day: '2-digit' })
const logged = (r) => Number.isInteger(r.worked) && !r.absence
const value = (r) =>
  r.absence ||
  (r.planned != null ? 'Plan · ' + hours(r.planned) : null) ||
  (logged(r) ? hours(r.worked) : 'Nije upisano')
export function staffSummary(db, ui) {
  if (!db.director) throw Error('Izvještaj je dostupan upravi.')
  const defaults = periodBounds(db.today.slice(0, 7))
  const from = ui.reportFrom || defaults.from,
    to = ui.reportTo || defaults.to
  const sites = new Map(db.sites.map((s) => [s.id, s.name]))
  const byPerson = new Map()
  for (const s of [...db.shifts, ...(db.pastWork || [])]) {
    if (s.day < from || s.day > to) continue
    if (!byPerson.has(s.person)) byPerson.set(s.person, [])
    byPerson.get(s.person).push({ ...s, siteName: sites.get(s.site) || '—' })
  }
  const present = new Set(db.shifts.map((s) => s.person + '|' + s.day))
  for (const r of db.requests || []) {
    if (!activeLeave(r) || r.from > to || r.to < from) continue
    for (let d = r.from < from ? from : r.from; d <= r.to && d <= to; d = add(d, 1)) {
      if (!present.has(r.author + '|' + d)) {
        if (!byPerson.has(r.author)) byPerson.set(r.author, [])
        byPerson
          .get(r.author)
          .push({ day: d, absence: r.kind, start: '', end: '', siteName: 'Bez rasporeda rada' })
      }
    }
  }
  const list = [
    ...db.people,
    ...(db.former || []).filter((p) => byPerson.has(p.id) || ui.reportPerson === p.id),
  ]
    .filter((p) => !ui.reportPerson || ui.reportPerson === p.id)
    .map((p) => {
      const rows = (byPerson.get(p.id) || []).sort((a, b) => a.day.localeCompare(b.day))
      const total = rows.reduce((s, r) => s + (logged(r) ? r.worked : 0), 0)
      return {
        p,
        rows,
        total,
        days: new Set(rows.filter((r) => logged(r) && r.worked > 0).map((r) => r.day)).size,
        missing: rows.filter((r) => !logged(r) && !r.absence && r.day < db.today).length,
      }
    })
  return { from, to, list, total: list.reduce((s, r) => s + r.total, 0) }
}
function personReport({ p, rows, total, days, missing }, opened) {
  const body = rows
    .map(
      (r) =>
        `<div class="hr-line"><span>${shortDate(r.day)}</span><strong>${esc(r.siteName)}</strong><span>${r.start ? esc(r.start) + ' – ' + esc(r.end) : '—'}</span><b class="${logged(r) ? '' : 'hr-none'}">${esc(value(r))}</b></div>`,
    )
    .join('')
  return `<details data-person-hours="${esc(p.id)}" ${opened ? 'open' : ''}><summary>${avatar(p)}<span class="flex"><strong>${esc(p.name)}</strong><small>${esc(p.job)}${p.former ? ' · Bivši zaposlenik' : ''} · Odrađeni dani ${days}${missing ? ' · Bez upisa ' + missing : ''}</small></span><b>${hours(total)}</b>${icon('ChevronDown', 17)}</summary><div class="hr-table">${rows.length ? '' : '<p class="muted">Nema rasporeda za odabrano razdoblje.</p>'}${rows.length ? '<div class="hr-line hr-header"><span>Datum</span><span>Gradilište</span><span>Raspored od – do</span><span>Odrađeno</span></div>' : ''}${body}<div class="hr-subtotal"><strong>Ukupno · ${esc(p.name)}</strong><b>${hours(total)}</b></div></div></details>`
}
export function staffHours(db, ui) {
  const { from, to, list, total } = staffSummary(db, ui)
  const month = from.slice(0, 7),
    full = from.endsWith('-01') && periodBounds(month).to === to
  const option = (p) =>
    `<option value="${esc(p.id)}" ${ui.reportPerson === p.id ? 'selected' : ''}>${esc(p.name)}${p.former ? ' · bivši zaposlenik' : ''}</option>`
  const ctl = (label, key, type, v) =>
    `<label>${label}<input type="${type}" data-hours-filter="${key}" min="1900-01${type === 'date' ? '-01' : ''}" max="2099-12${type === 'date' ? '-31' : ''}" value="${v}" required></label>`
  const expanded = ui.reportOpen || []
  return `<section class="hr-report">
 <div class="hr-title"><h2>Izvještaj radnih sati</h2><div class="hr-buttons">${btn('hoursExport', icon('Download', 16) + ' CSV', 'btn outline')}${btn('hoursPrint', 'Ispis', 'btn outline')}</div></div>
 <div class="hr-controls">${ctl('Mjesec', 'month', 'month', full ? month : '')}${ctl('Od', 'from', 'date', from)}${ctl('Do', 'to', 'date', to)}
 <label>Zaposlenik<select data-hours-filter="person"><option value="">Svi zaposlenici</option>${[...db.people, ...(db.former || [])].map(option).join('')}</select></label></div>
 <div class="hr-period">${shortDate(from)} – ${shortDate(to)}</div>
 <div class="hr-meta"><p>Početak i kraj su iz rasporeda. Zbrajaju se samo upisani sati rada, bez odsutnosti.</p>${btn('hoursExpand', list.every((x) => expanded.includes(x.p.id)) ? 'Sažmi sve' : 'Proširi sve', 'btn subtle')}</div>
 <div class="hr-people">${list.map((x) => personReport(x, expanded.includes(x.p.id))).join('')}</div>
 <div class="hr-total"><strong>${list.length === 1 ? 'Ukupno za razdoblje' : 'Ukupno za sve zaposlenike'}</strong><b>${hours(total)}</b></div>
 </section>`
}
export function exportHours(db, ui) {
  const { from, to, list, total } = staffSummary(db, ui)
  const rows = [['Zaposlenik', 'Datum', 'Gradilište', 'Od (raspored)', 'Do (raspored)', 'Odrađeno', 'Minute']]
  for (const { p, rows: shifts, total } of list) {
    for (const s of shifts)
      rows.push([p.name, s.day, s.siteName, s.start, s.end, value(s), logged(s) ? s.worked : ''])
    rows.push([p.name, '', 'Ukupno', '', '', hours(total), total])
  }
  rows.push(['Sveukupno', from, to, '', '', hours(total), total])
  const quote = (x) =>
    '"' +
    String(x)
      .replace(/^(?=\s*[=+@-])/, "'")
      .replaceAll('"', '""') +
    '"'
  const url = URL.createObjectURL(
    new Blob(['\uFEFF', rows.map((r) => r.map(quote).join(';')).join('\r\n')], {
      type: 'text/csv;charset=utf-8',
    }),
  )
  const a = document.createElement('a')
  a.href = url
  a.download = 'SPL-sati-' + from + '_' + to + '.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 20000)
}
export function printHours() {
  const folded = [...document.querySelectorAll('.hr-people details:not([open])')]
  folded.forEach((d) => (d.open = true))
  window.addEventListener('afterprint', () => folded.forEach((d) => (d.open = false)), { once: true })
  window.print()
}
