import { units, activeLeave } from './calendar.js'
import {
  btn,
  ib,
  icon,
  esc,
  fmt,
  weekday,
  author,
  avatar,
  make,
  empty,
  input,
  select,
  form,
  hidden,
  find,
  stamp,
} from './ui.js'

const labels = { work: 'Radovi', material: 'Utrošeni materijal' }
export function diaryRow(type, row = {}) {
  const work = type === 'work'
  const quantity = row.amount?.toLocaleString('hr-HR', { useGrouping: false }) || ''
  const values = [...units, 'h']
  return `<div class="vtr-row diary-row">${hidden('rowType', type)}
 ${input(work ? 'Rad' : 'Materijal', 'item', row.name, 'text', 'required maxlength="100" placeholder="' + (work ? 'Npr. štemanje kutija' : 'Npr. kabel 3 × 2,5') + '"')}
 <div class="vtr-qty">${input('Količina', 'amount', quantity, 'text', 'required inputmode="decimal" placeholder="' + (work ? '20' : '100') + '"')}
 ${select(
   'Jedinica',
   'unit',
   values.map((u) => [u, u]),
   row.unit || (work ? 'kom' : 'm'),
 )}
 ${ib('dropDiaryRow', 'Trash2', 'Ukloni stavku')}</div></div>`
}
function breakdown(rows, type) {
  const list = rows.filter((x) => x.type === type)
  if (!list.length) return ''
  return `<section class="diary-lines"><h4>${icon(type === 'work' ? 'Wrench' : 'Boxes', 16)}${labels[type]}</h4>${list.map((x) => `<div class="line"><span>${esc(x.name)}</span><strong>${x.amount.toLocaleString('hr-HR')} ${esc(x.unit)}</strong></div>`).join('')}</section>`
}
function card(db, r, site) {
  const who = author(db, r.author)
  const own = r.author === db.me.id
  const title = site ? who.name : r.siteName
  const sub = site ? stamp(r.stamp) : who.name + ' · ' + stamp(r.stamp)
  return `<article class="vtr-card diary-card">
 <div class="diary-by">${avatar(who)}<div class="flex"><h3>${esc(title)}</h3><small>${esc(sub)}</small></div>
 ${own && !r.closed ? ib('diary', 'Pencil', 'Uredi zapis', r.id) : ''}${ib('removeDiary', 'Trash2', 'Obriši zapis', r.id)}</div>
 ${r.description ? '<p>' + esc(r.description) + '</p>' : ''}${breakdown(r.rows, 'work')}${breakdown(r.rows, 'material')}
 </article>`
}

function options(db, day) {
  const personal = [...db.shifts, ...(db.pastWork || [])].filter(
    (r) => r.day === day && r.person === db.me.id,
  )
  const ids = new Set(personal.map((r) => r.site))
  const sites = db.sites.filter((s) => ids.has(s.id) && !s.closed)
  return [...sites, ...db.diarySites.filter((s) => !ids.has(s.id)), { id: 'offsite', name: 'Bez gradilišta' }]
}
function available(db, day, site) {
  const used = new Set(
    db.diary.filter((r) => r.day === day && r.author === db.me.id).map((r) => r.site || 'offsite'),
  )
  return options(db, day).filter((s) => (!site || site.id === s.id) && !used.has(s.id))
}
export function diaryPage(db, ui, site = null) {
  if (!db.director && !db.lead) return ''
  const day = ui.day
  const records = db.diary
    .filter((r) => !site || r.site === site.id)
    .sort((a, b) => b.stamp.localeCompare(a.stamp))
  const current = records.filter((r) => r.day === day)
  const dates = new Map()
  for (const r of records) if (r.day !== day) dates.set(r.day, (dates.get(r.day) || 0) + 1)
  const history = [...dates.keys()].sort().reverse()
  const jump = day !== db.today ? btn('diaryDate', 'Danas', 'btn subtle', db.today) : ''
  const picker = `<div class="between calendar-line"><div><strong>${weekday(day)}</strong><small>${fmt(day)}</small></div>
 <div class="daypicker">${ib('day', 'ChevronLeft', 'Prethodni dan', '-1')}<input type="date" aria-label="Datum dnevnika" data-model="day" min="1900-01-01" max="2099-12-31" value="${day}">${ib('day', 'ChevronRight', 'Sljedeći dan', '1')}</div></div>`
  const add = available(db, day, site).length && !site?.closed ? make('diary', 'Novi zapis') : ''
  const top = `<div class="diary-tools"><div>${jump}</div>${add}</div>`
  const list =
    current.map((r) => card(db, r, site)).join('') ||
    `<div class="diary-blank">${icon('NotebookPen', 30)}<strong>Nema zapisa za ovaj dan</strong>${add ? '<small>Opiši radove i dodaj utrošeni materijal.</small>' : ''}</div>`
  const other = history.length
    ? `<details class="diary-history"><summary>Ostali dani · ${history.length}</summary>${history.map((d) => btn('diaryDate', '<span>' + fmt(d) + '</span><small>' + dates.get(d) + ' ' + icon('ChevronRight', 15) + '</small>', 'diary-jump', d)).join('')}</details>`
    : ''
  const content = `<div class="vtr-list diary-view">${picker}${top}${list}${other}</div>`
  if (site) return content
  return `<div class="heading"><h1>${db.director ? 'Svi dnevnici' : 'Moj dnevnik'}</h1></div><div class="panel diary-main"><div class="inset">${content}</div></div>`
}

export function diaryEditor(db, ui, id, site) {
  if (!db.director && !db.lead) return ['Pristup', empty('Nemaš pristup.')]
  const old = id ? find(db.diary, id) : null
  if (id && (!old || old.author !== db.me.id || old.closed))
    return ['Dnevnik', empty('Zapis nije dostupan za uređivanje.')]
  const choices = available(db, ui.day, site)
  if (!old && !choices.length) return ['Dnevnik', empty('Za ovaj dan već postoji zapis.')]
  const place =
    old || site
      ? hidden('site', old ? old.site : site.id) +
        '<strong>' +
        esc(old ? old.siteName : site.name) +
        '</strong>'
      : select(
          'Gradilište',
          'site',
          choices.map((s) => [s.id, s.name]),
        )
  const rows = old?.rows || []
  return [
    old ? 'Uredi zapis' : 'Novi dnevni zapis',
    form(
      'diary',
      hidden('day', ui.day) +
        '<small>' +
        fmt(ui.day) +
        '</small>' +
        place +
        `<label>Opis dana<textarea maxlength="3000" rows="4" name="description" placeholder="Što se danas radilo?">${esc(old?.description)}</textarea></label>
   <div id="diaryRows">${rows.map((r) => diaryRow(r.type, r)).join('')}</div>
   <div class="diary-tools">${btn('addDiaryRow', icon('Plus', 16) + ' Dodaj rad', 'btn subtle', 'work')}${btn('addDiaryRow', icon('Plus', 16) + ' Dodaj materijal', 'btn subtle', 'material')}</div>
   <small>Stavke dnevnika ne mijenjaju sate ni narudžbe.</small>`,
      'Spremi zapis',
      id,
    ),
  ]
}

export function removeEditor(db, action, id) {
  const config = {
    removeDiary: ['diary', 'zapis dnevnika'],
    removeNote: ['notes', 'bilješku'],
    removeVtr: ['vtrs', 'VTR'],
    removeRequest: ['requests', 'zahtjev'],
    removeFault: ['faults', 'prijavu kvara'],
  }[action]
  if (!config) return
  const row = find(db[config[0]], id)
  if (!row) return ['Brisanje', empty('Zapis više nije dostupan.')]
  const name = row.group === 'material' ? 'narudžbu' : config[1]
  const text = row.title || row.text || row.description || row.kind || row.siteName
  const details = [
    row.siteName || db.sites.find((s) => s.id === row.site)?.name,
    author(db, row.author || row.updatedBy).name,
    fmt(row.day || row.requested),
  ].filter(Boolean)
  const body =
    `<p>${esc(details.join(' · '))}</p><p class="note">${esc(text)}</p>` +
    (row.from ? '<p>' + fmt(row.from) + ' – ' + fmt(row.to) + '</p>' : '') +
    (row.rows || [])
      .map(
        (r) =>
          `<div class="line"><span>${esc(r.name)}</span><strong>${r.amount.toLocaleString('hr-HR')} ${esc(r.unit)}</strong></div>`,
      )
      .join('') +
    (activeLeave(row)
      ? '<p>Odsutnost se uklanja iz rasporeda. Prethodno upisani sati ponovno ulaze u zbroj.</p>'
      : '') +
    (row.group === 'material' && row.rows.length > 1
      ? select('Što želiš obrisati?', 'rowIndex', [
          ['', 'Odaberi stavku ili cijelu narudžbu'],
          ...row.rows.map((r, i) => [
            String(i),
            r.name + ' · ' + r.amount.toLocaleString('hr-HR') + ' ' + r.unit,
          ]),
          ['all', 'Cijelu narudžbu'],
        ])
      : '') +
    (row.group === 'material' ? '<p>Brisanje u portalu ne otkazuje narudžbu kod dobavljača.</p>' : '')
  return ['Obrisati ' + name + '?', form(action, body, 'Obriši', id)]
}
