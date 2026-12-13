import { units } from './calendar.js'
import {
  btn,
  icon,
  esc,
  make,
  fmt,
  hours,
  author,
  empty,
  input,
  select,
  form,
  hidden,
  find,
  ib,
} from './ui.js'

export const vtrRow = (r = {}) => `<div class="vtr-row">
${input('Materijal', 'item', r.name, 'text', 'required maxlength="100" placeholder="Npr. kabel 3 × 2,5"')}
<div class="vtr-qty">${input('Količina', 'amount', r.amount?.toLocaleString('hr-HR', { useGrouping: false }) || '', 'text', 'required inputmode="decimal" placeholder="0"')}
${select(
  'Jedinica',
  'unit',
  units.map((u) => [u, u]),
  r.unit,
)}
${ib('dropVtrRow', 'Trash2', 'Ukloni materijal')}</div></div>`

export function vtrPanel(db, ui, s) {
  const all = (db.vtrs || []).filter((r) => r.site === s.id)
  const complete = all.filter((r) => r.state === 'done')
  const key = ui.vtrFilter || 'all'
  const list = all
    .filter((r) => key === 'all' || r.state === key)
    .sort((a, b) => b.stamp.localeCompare(a.stamp))
  const filters = [
    ['all', 'Svi', all.length],
    ['requested', 'Zatraženi', all.length - complete.length],
    ['done', 'Odrađeni', complete.length],
  ]
  const card = (r) => `<article class="vtr-card">
 <div class="vtr-head"><h3>${esc(r.title)}</h3><span class="vtr-state ${r.state === 'done' ? 'done' : ''}">${r.state === 'done' ? 'Odrađeno' : 'Zatraženo'}</span></div>
 <small>${fmt(r.requested)}${r.requestedBy ? ' · Zatražio ' + esc(r.requestedBy) : ''}</small>
 <p>${esc(r.description)}</p>
 ${r.state === 'done' ? `<strong class="vtr-time">${icon('Clock3', 16)} ${hours(r.minutes)} · ${fmt(r.completed)}</strong>` : ''}
 ${r.result ? `<p>${esc(r.result)}</p>` : ''}
 ${r.rows.length ? `<div class="vtr-materials"><b>Utrošeni materijal</b>${r.rows.map((x) => `<div class="line"><span>${esc(x.name)}</span><strong>${x.amount.toLocaleString('hr-HR')} ${esc(x.unit)}</strong></div>`).join('')}</div>` : ''}
 <div class="vtr-foot"><small>${esc(author(db, r.updatedBy).name)}</small>${ib('removeVtr', 'Trash2', 'Obriši VTR', r.id)}${s.closed ? '' : btn('vtr', icon('Pencil', 15) + ' Uredi', 'btn subtle', r.id) + (r.state === 'requested' ? btn('finishVtr', icon('Check', 16) + ' Završi rad', 'btn outline', r.id) : '')}</div></article>`
  return `<div class="vtr-list">
 <div class="vtr-head"><div><h3>Izvantroškovnički radovi</h3><small>Ukupno odrađeno · ${hours(complete.reduce((n, r) => n + r.minutes, 0))}</small></div>${s.closed ? '' : make('vtr', 'Novi VTR')}</div>
 <div class="vtr-tabs">${filters.map(([id, n, count]) => btn('vtrFilter', n + ' · ' + count, 'btn ' + (key === id ? 'active' : ''), id)).join('')}</div>
 ${list.map(card).join('') || empty(all.length ? 'Nema radova s ovim statusom.' : 'Još nema VTR radova na ovom gradilištu.')}
 </div>`
}
export function vtrEditor(db, s, id, finish) {
  const r = find(db.vtrs || [], id) || {}
  const done = finish || r.state === 'done'
  const fields =
    hidden('site', s.id) +
    input(
      'Naziv rada',
      'title',
      r.title,
      'text',
      'required maxlength="120" placeholder="Npr. dodatna rasvjeta stubišta"',
    ) +
    select(
      'Status',
      'state',
      [
        ['requested', 'Zatraženo'],
        ['done', 'Odrađeno'],
      ],
      done ? 'done' : 'requested',
    ) +
    `<div class="pair">${input('Datum zahtjeva', 'requested', r.requested || db.today, 'date')}${input('Tko je tražio', 'requestedBy', r.requestedBy, 'text', 'maxlength="140" placeholder="Neobavezno"')}</div>
 <label>Opis radova<textarea name="description" rows="3" maxlength="3000" required placeholder="Što je zatraženo i gdje?">${esc(r.description)}</textarea></label>
 <div data-done ${done ? '' : 'hidden'}><div class="pair">${input('Datum izvedbe', 'completed', r.completed || db.today, 'date', 'required max="' + db.today + '" ' + (done ? '' : 'disabled'))}
 ${input('Utrošeni sati', 'actual', r.minutes ? String(Math.round((r.minutes * 100) / 60) / 100).replace('.', ',') : '', 'text', 'required inputmode="decimal" placeholder="Npr. 3,5" ' + (done ? '' : 'disabled'))}</div>
 <small>Ukupni sati ekipe za ovaj rad. Šihtarica se vodi zasebno.</small></div>
 <label>Izvedba i ostali utrošak<textarea name="result" rows="2" maxlength="2000" placeholder="Neobavezno">${esc(r.result)}</textarea></label>
 <div id="vtrRows">${(r.rows || []).map(vtrRow).join('')}</div>` +
    btn('addVtrRow', icon('Plus', 17) + ' Dodaj materijal', 'btn subtle')
  return [finish ? 'Završi VTR' : id ? 'Uredi VTR' : 'Novi VTR', form('vtr', fields, 'Spremi VTR', id)]
}
export function vtrMinutes(value) {
  const normalized = String(value || '')
    .trim()
    .replace(',', '.')
  if (!/^\d{1,5}([.]\d{1,2})?$/.test(normalized) || Number(normalized) > 10000 || !Number(normalized))
    throw Error('Upiši broj sati veći od nule, npr. 3,5.')
  return Math.round(Number(normalized) * 60)
}
