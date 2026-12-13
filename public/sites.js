import { diaryPage } from './diary.js'
import { vtrPanel, vtrEditor } from './vtr.js'
import { dayAgenda, dayEditor } from './day.js'
import {
  icon,
  esc,
  btn,
  ib,
  fmt,
  hours,
  total,
  find,
  person,
  avatar,
  site,
  map,
  contact,
  empty,
  detail,
  input,
  select,
  form,
  choices,
  panel,
  author,
  make,
  stamp,
  hidden,
} from './ui.js'
import { requestCard } from './requests.js'

const sections = {
  agenda: ['CalendarDays', 'Raspored i sati'],
  crew: ['UsersRound', 'Ekipa'],
  diary: ['NotebookPen', 'Dnevnik'],
  info: ['Building2', 'O gradilištu'],
  docs: ['FolderOpen', 'Dokumenti'],
  gallery: ['Images', 'Galerija'],
  notes: ['MessageSquareText', 'Bilješke'],
  materials: ['ShoppingCart', 'Materijal'],
  vtr: ['ClipboardCheck', 'VTR'],
}
export function selected(db, ui) {
  return db.sites.filter((s) => db.managed.includes(s.id) && Boolean(s.closed) === Boolean(ui.archive))
}
export function currentSite(db, ui) {
  const sites = selected(db, ui)
  return find(sites, ui.siteId) || sites[0]
}

const fieldset = (label, rows, key, checked) =>
  `<fieldset><legend>${label}</legend>${rows.map((p) => `<label class="tick"><input type="checkbox" name="${key}" value="${p.id}" ${checked?.includes(p.id) ? 'checked' : ''}>${esc(p.name)}</label>`).join('') || '<small>Nema dostupnih zaposlenika.</small>'}</fieldset>`

function info(db, s) {
  const extras = db.contacts.filter((c) => c.site === s.id)
  return `<div class="between"><div><h3>${esc(s.name)}</h3><p class="muted">${esc(s.address)}</p></div>${map(s)}</div>
 ${detail('Faza', s.phase)}${detail('Glavni voditelj', person(db, s.lead)?.name || 'Nije dodijeljen')}
 ${s.note ? '<p class="note">' + esc(s.note) + '</p>' : ''}
 <div class="between part"><h3>Investitor i izvođači</h3>${s.closed ? '' : make('contact', 'Kontakt')}</div>
 ${
   extras
     .map(
       (
         c,
       ) => `<div class="person"><div class="flex"><strong>${esc(c.company)}</strong><small>${esc(c.name)}</small><a href="tel:${esc(c.phone.replace(/[^+0-9]/g, ''))}">${esc(c.phone)}</a></div>
 ${s.closed ? '' : ib('contact', 'Pencil', 'Uredi kontakt', c.id) + ib('removeContact', 'Trash2', 'Ukloni kontakt', c.id)}</div>`,
     )
     .join('') || empty('Ovdje možeš pronaći brojeve investitora i drugih tvrtki.')
 }
 ${db.director && !s.closed ? `<div class="actions">${btn('complete', icon('Archive') + ' Završi gradilište', 'btn danger', s.id)}</div>` : ''}`
}
function files(db, s, photo) {
  const list = db.files.filter((f) => f.site === s.id && f.kind === (photo ? 'photo' : 'document'))
  const upload = !s.closed
    ? make('upload', photo ? 'Dodaj fotografije' : 'Dodaj dokumente', photo ? 'photo' : 'document')
    : ''
  const rows = list
    .map((f) => {
      const title = esc(f.name)
      const trash =
        !s.closed && (db.director || f.author === db.me.id)
          ? ib('removeFile', 'Trash2', 'Ukloni ' + f.name, f.id)
          : ''
      const caption = esc(author(db, f.author).name) + ' · ' + fmt(f.day)
      if (photo)
        return `<figure>${btn('photo', `<img loading="lazy" src="/file/${f.id}" alt="${title}">`, 'thumb', f.id)}<figcaption><small>${caption}</small>${trash}</figcaption></figure>`
      return `<div class="person">${icon('FileText', 23)}<div class="flex"><a href="/file/${f.id}" download>${title}</a><small>${caption} · ${Math.max(1, Math.round(f.size / 1024))} kB</small></div><a class="square" aria-label="Preuzmi ${title}" href="/file/${f.id}" download>${icon('Download')}</a>${trash}</div>`
    })
    .join('')
  return `<div class="between part"><small>${photo ? 'Fotografije s terena' : 'Projektna dokumentacija'} · ${list.length}</small>${upload}</div>${rows ? `<div class="${photo ? 'gallery' : ''}">${rows}</div>` : empty(photo ? 'Još nema fotografija.' : 'Još nema dokumenata.')}`
}

function content(db, ui, s) {
  switch (ui.siteTab) {
    case 'diary':
      return diaryPage(db, ui, s)
    case 'vtr':
      return vtrPanel(db, ui, s)
    case 'crew':
      return (
        '<strong>Raspored · ' +
        fmt(ui.day) +
        '</strong>' +
        (db.shifts
          .filter((r) => r.site === s.id && r.day === ui.day && !r.absence)
          .map((r) => contact(person(db, r.person), true))
          .join('') || empty('Nema raspoređenih za odabrani datum.')) +
        '<div class="between part"><strong>Stalna ekipa</strong></div>' +
        [...new Set([s.lead, ...(s.others || []), ...s.team])]
          .filter(Boolean)
          .map((id) => contact(person(db, id), true))
          .join('') +
        (db.director && !s.closed
          ? `<div class="actions">${btn('site', 'Uredi ekipu', 'btn subtle', s.id)}</div>`
          : '')
      )
    case 'info':
      return info(db, s)
    case 'docs':
    case 'gallery':
      return files(db, s, ui.siteTab === 'gallery')
    case 'notes':
      return (
        (s.closed
          ? ''
          : `<form class="compose" data-action="note">${hidden('site', s.id)}<textarea aria-label="Nova bilješka" placeholder="Napiši bilješku za ovo gradilište…" name="text" rows="2" required maxlength="1000"></textarea><button type="submit" class="btn primary">${icon('Send', 16)} Pošalji</button><p class="error" role="alert"></p></form>`) +
        (db.notes
          .filter((n) => n.site === s.id)
          .map(
            (n) =>
              `<article class="message">${avatar(author(db, n.author))}<div class="flex"><strong>${esc(author(db, n.author).name)}</strong> <small>${stamp(n.stamp)}</small><p>${esc(n.text)}</p></div>${db.director || db.me.id === n.author ? ib('removeNote', 'Trash2', 'Obriši bilješku', n.id) : ''}</article>`,
          )
          .join('') || empty('Još nema bilježaka.'))
      )
    case 'materials':
      return (
        `<div class="between part"><small>${db.director ? 'Narudžbe gradilišta' : 'Moje narudžbe za direktora'}</small>${s.closed ? '' : make('order', 'Nova narudžba', s.id)}</div>` +
        (db.requests
          .filter((r) => r.group === 'material' && r.site === s.id)
          .map((r) => requestCard(db, r))
          .join('') || empty('Još nema narudžbi.'))
      )
    default:
      return dayAgenda(db, ui, s)
  }
}

export function workSites(db, ui) {
  const list = selected(db, ui),
    s = currentSite(db, ui)
  const top = `<div class="heading"><h1>Gradilišta</h1>${db.director ? make('site', 'Novo gradilište') : ''}</div>`
  const filter = db.director
    ? `<div class="segments">${btn('archive', 'Aktivna', ui.archive ? '' : 'on', '0')}${btn('archive', 'Završena', ui.archive ? 'on' : '', '1')}</div>`
    : ''
  const bar = `<div class="sitebar">${s ? `<div data-pick="siteId">${select('Odaberi gradilište', 'pick', choices(list), s.id)}</div>` : ''}${filter}</div>`
  if (!s)
    return top + bar + empty(ui.archive ? 'Nema završenih gradilišta.' : 'Nema dodijeljenih gradilišta.')
  const label = (id) => (id === 'diary' && db.lead ? 'Moj dnevnik' : sections[id][1])
  const menu = Object.entries(sections)
    .map(([id, [glyph]]) => btn('siteTab', icon(glyph, 19) + label(id), ui.siteTab === id ? 'on' : '', id))
    .join('')
  return (
    top +
    bar +
    `<div class="sitegrid">
 <aside class="site-menu panel">${menu}</aside><section class="panel site-content">
 <div class="panel-head"><h2>${label(ui.siteTab)}</h2>${s.closed ? `<span class="tag">Završeno ${fmt(s.closed)}</span>` : db.director ? btn('site', icon('Pencil', 16) + ' Uredi gradilište', 'btn subtle', s.id) : ''}</div>
 <div class="inset">${content(db, ui, s)}</div></section></div>`
  )
}

export function analytics(db, ui) {
  const month = ui.statsMonth
  const shifts = [...db.shifts, ...(db.pastWork || [])].filter(
    (s) => s.worked !== null && s.day.startsWith(month),
  )
  const sum = total(shifts)
  const list = db.sites
    .map((s) => ({ s, list: shifts.filter((r) => r.site === s.id) }))
    .sort((a, b) => total(b.list) - total(a.list))
  const rows = list
    .map(
      ({
        s,
        list,
      }) => `<details class="stat" data-id="${s.id}"><summary><div class="flex"><strong>${esc(s.name)}</strong> <small>${s.closed ? 'Završeno ' + fmt(s.closed) : 'Aktivno'}</small><progress max="${sum || 1}" value="${total(list)}" aria-label="${esc(s.name)}"></progress></div><strong>${hours(total(list))}</strong>${icon('ChevronDown')}</summary>
 ${[...new Set(list.map((r) => r.person))].map((id) => detail(esc(person(db, id).name), hours(total(list.filter((x) => x.person === id))))).join('') || empty('Nema upisanih sati.')}
 ${btn('goSite', 'Otvori gradilište', 'btn subtle', s.id)}</details>`,
    )
    .join('')
  return `<div class="heading"><h1>Analitika sati</h1><div class="controls"><input type="month" data-model="statsMonth" min="1900-01" max="2099-12" value="${month}" aria-label="Mjesec analitike">${btn('allTime', 'Sve vrijeme', 'btn ' + (month ? 'subtle' : 'primary'))}</div></div>
 <div class="columns">${panel('Utrošeni sati po gradilištu', `<div class="inset">${rows || empty('Nema gradilišta.')}</div>`)}<aside>
 ${panel('Evidentirani rad', `<div class="inset"><div class="sum"><strong>${hours(sum)}</strong></div>${detail('Aktivna gradilišta', hours(total(shifts.filter((x) => !site(db, x.site).closed))))}${detail('Završena gradilišta', hours(total(shifts.filter((x) => site(db, x.site).closed))))}</div>`, icon('ChartColumnBig', 22))}</aside></div>`
}

export function siteEditor(db, ui, action, id) {
  const s = currentSite(db, ui)
  switch (action) {
    case 'vtr':
    case 'finishVtr':
      return vtrEditor(db, s, id, action === 'finishVtr')
    case 'site': {
      const loc = site(db, id) || {}
      const leads = db.people.filter((p) => p.role === 'lead')
      const managers = db.people.filter((p) => p.role !== 'worker')
      if (!managers.length)
        return [
          'Novo gradilište',
          '<p>Prvo dodaj voditelja ili direktora u modulu Zaposlenici.</p><div class="actions">' +
            btn('nav', 'Zaposlenici', 'btn primary', 'staff') +
            '</div>',
        ]
      return [
        id ? 'Uredi gradilište' : 'Novo gradilište',
        form(
          'site',
          input('Naziv', 'name', loc.name) +
            input('Adresa', 'address', loc.address) +
            select(
              'Glavni voditelj',
              'lead',
              loc.id && !loc.lead ? [['', 'Odaberi voditelja'], ...choices(managers)] : choices(managers),
              loc.lead,
            ) +
            input('Faza radova', 'phase', loc.phase || 'U pripremi') +
            `<label>Opće upute za dolazak (neobavezno)<textarea name="note" rows="3" maxlength="500" placeholder="Npr. ulaz s dvorišne strane">${esc(loc.note)}</textarea></label>` +
            fieldset('Dodatni voditelji sa stalnim pristupom', leads, 'others', loc.others) +
            fieldset(
              'Stalna ekipa (neobavezno)',
              db.people.filter((p) => p.role === 'worker'),
              'team',
              loc.team,
            ) +
            '<small>Dodavanjem u stalnu ekipu radnik se uklanja iz drugih stalnih ekipa. Dnevni rasporedi ostaju sačuvani. Za jedan datum koristi Raspored i sati.</small>',
          'Spremi',
          id,
        ),
      ]
    }
    case 'contact': {
      const c = find(db.contacts, id) || {}
      return [
        id ? 'Uredi kontakt' : 'Novi kontakt',
        form(
          action,
          hidden('site', s.id) +
            input('Tvrtka ili investitor', 'company', c.company) +
            input('Kontakt osoba', 'name', c.name) +
            input('Telefon', 'phone', c.phone, 'tel'),
          'Spremi',
          id,
        ),
      ]
    }
    case 'complete':
      return [
        'Završi gradilište',
        form(
          action,
          `<h3>${esc(s.name)}</h3><p>Gradilište više neće biti dostupno voditeljima. Iz rasporeda se uklanjaju svi budući unosi i današnji unosi bez sati. Sati i datoteke ostaju u arhivi.</p>`,
          'Završi gradilište',
          id,
        ),
      ]
    case 'removeFile':
    case 'removeContact':
      return [
        'Potvrdi uklanjanje',
        form(
          action,
          `<p>Ukloniti zapis „${esc(find(action === 'removeFile' ? db.files : db.contacts, id).name)}”?</p>`,
          'Ukloni',
          id,
        ),
      ]
    case 'upload': {
      const photos = id === 'photo'
      const types = photos ? '.jpg,.jpeg,.png,.webp' : '.pdf,.dwg,.dxf,.xlsx,.docx,.zip,.jpg,.jpeg,.png,.webp'
      return [
        photos ? 'Dodaj fotografije' : 'Dodaj dokumente',
        form(
          action,
          hidden('site', s.id) +
            hidden('kind', id) +
            `<label>Odaberi datoteke<input type="file" name="files" multiple accept="${types}" required></label><small>Do 20 MB po datoteci · ${types.replaceAll('.', '').replaceAll(',', ', ').toUpperCase()}</small><p id="uploadStatus"></p>`,
          'Prenesi',
        ),
      ]
    }
    case 'photo': {
      const f = find(db.files, id)
      return [
        'Fotografija',
        `<img class="large-photo" src="/file/${id}" alt="${esc(f.name)}"><a class="btn subtle" href="/file/${id}" download="${esc(f.name)}">${icon('Download')} Preuzmi fotografiju</a>`,
      ]
    }
    default:
      return dayEditor(db, ui, s, action, id)
  }
}
