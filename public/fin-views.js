import { esc as e, icon, short, fmt, stamp } from './ui.js'
import { taxes, negative, ordinary, sum, status, euros } from './money.js'
import { title } from './paper.js'
import { bills, incoming, monthStats } from './register.js'
export { bills, incoming }
export const opts = (arr) => arr.map((x) => (typeof x === 'string' ? [x, x] : x))
export const pairs = (arr) => arr.map((x) => [x.id, x.name])
export const b = (action, label, id = '', cls = 'subtle', glyph = '') =>
  `<button type="button" class="btn ${cls}" data-f="${action}" data-id="${e(id)}">${glyph ? icon(glyph, 17) : ''}${e(label)}</button>`
export const plus = (act, label, id = '') => b(act, label, id, 'primary', 'Plus')
export const i = (label, n, v = '', type = 'text', extra = '') =>
  `<label>${e(label)}<input name="${n}" type="${type}" value="${e(v ?? '')}" ${extra}></label>`
export const dec = (label, n, v = '', extra = 'required') =>
  i(label, n, v, 'text', 'inputmode="decimal" ' + extra)
export const area = (label, n, v = '', extra = '') =>
  `<label class="fw">${e(label)}<textarea rows="3" name="${n}" ${extra}>${e(v)}</textarea></label>`
export const sel = (label, n, values, v = '', extra = '') =>
  `<label>${e(label)}<select name="${n}" ${extra}>${opts(values)
    .map(([k, t]) => `<option value="${e(k)}" ${String(k) === String(v) ? 'selected' : ''}>${e(t)}</option>`)
    .join('')}</select></label>`
export const hid = (n, v) => `<input type="hidden" name="${n}" value="${e(v)}">`
export const grid = (s) => '<div class="fgrid">' + s + '</div>'
export const actions = (...a) => '<div class="factions">' + a.join('') + '</div>'
export const blank = (t) => '<p class="placeholder">' + e(t) + '</p>'
export const block = (name, body, more = '') =>
  `<section class="fcard"><div class="fhead"><h2>${e(name)}</h2>${more}</div>${body}</section>`
export const money = (t, value, cap = '') =>
  `<div class="fmetric"><small>${e(t)}</small><b>${e(value)}</b>${cap ? '<small>' + e(cap) + '</small>' : ''}</div>`
export const strip = (...a) => '<div class="fstrip">' + a.join('') + '</div>'
export const info = (a, v) => `<div class="fdetail"><span>${e(a)}</span><b>${e(v)}</b></div>`
export const tag = (v) =>
  `<span class="fpill ${['Plaćeno', 'Odobreno', 'Prihvaćeno', 'Isporučeno'].includes(v) ? 'ok' : ['Kasni', 'Za povrat', 'Odbijeno'].includes(v) ? 'late' : ['Neplaćeno', 'Djelomično', 'Na čekanju', 'Uskoro'].includes(v) ? 'wait' : ''}">${e(v)}</span>`
export const find = (arr, id) => arr.find((x) => x.id === id)
export const where = (f, id) => find(f.sites, id)?.name || 'Bez gradilišta'
export const who = (f, id) => find(f.partners, id)?.name || 'Bez partnera'
export const docName = (d) =>
  d.kind === 'record'
    ? (incoming(d) ? 'Ulazni' : 'Izlazni') + ' račun · ' + d.name
    : d.kind === 'expense' || d.kind === 'in'
      ? [d.no, d.name].filter(Boolean).join(' · ')
      : title(d)
export const line = (act, id, name, sub = '', value = '', badge = '', ico = '') =>
  `<button type="button" class="frow" data-f="${act}" data-id="${e(id)}">${ico ? '<span class="fglyph">' + icon(ico, 19) + '</span>' : ''}<span class="flex"><strong>${e(name)}</strong><small>${e(sub)}</small></span>${badge ? tag(badge) : ''}<b>${e(value)}</b>${icon('ChevronRight', 16)}</button>`
export const fold = (label, content, opened = false) =>
  `<details class="ffold" ${opened ? 'open' : ''}><summary>${e(label)}</summary>${content}</details>`
export const yes = (label, key, v = false) =>
  `<label class="fcheck"><input type="checkbox" name="${key}" ${v ? 'checked' : ''}>${e(label)}</label>`
export const pages = {
  home: ['Pregled', 'ChartColumnBig'],
  records: ['Računi', 'ClipboardList'],
  docs: ['Ponude', 'FileText'],
  partners: ['Partneri', 'UsersRound'],
  catalog: ['Cjenik', 'Boxes'],
  settings: ['Postavke', 'Settings'],
}
const norm = (v) => String(v).normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/gi, 'd').toLowerCase()
export const search = (s, v) => norm(v).includes(norm(s || ''))
export const editable = (f) => f.rights !== 'read'
export const boss = (f) => f.rights === 'director'
export const docRow = (f, d, check = '') =>
  `<div class="fdrow">${check}${line('open', d.id, d.partner.name, docName(d) + ' · ' + fmt(d.date) + (ordinary(d) ? ' · Rok ' + short(d.due) : ''), euros((negative(d) ? -1 : 1) * d.totals.gross), status(f, d, f.today))}</div>`
const monthName = (m) => fmt(m + '-01', { month: 'short', year: '2-digit' })
const mshift = (m, k) => {
  const a = new Date(m + '-01T12:00Z')
  a.setUTCMonth(a.getUTCMonth() + k)
  return a.toISOString().slice(0, 7)
}
export function chart(f, m, items) {
  const months = Array.from({ length: 6 }, (_, i) => mshift(m, i - 5))
  const series = months.map((a) => {
      const x = monthStats(f, a, items)
      return { income: x.issued, spent: x.received }
    }),
    peak = Math.max(100, ...series.flatMap((x) => [Math.abs(x.income), x.spent]))
  const negative = series.some((x) => x.income < 0),
    h = negative ? 61 : 117,
    base = negative ? 76 : 134
  return `<div class="fchart"><svg role="img" aria-label="Izlazni i ulazni računi po mjesecima" viewBox="0 0 510 165"><g stroke="#e9ebef">${[16, 46, 76, 106, 135].map((y) => `<path d="M0 ${y}H510"/>`).join('')}</g>${series
    .map((s, k) => {
      const x = k * 85 + 42
      const bar = (n, dx, c) => {
        const y = (h * Math.abs(n)) / peak
        return `<rect rx="4" x="${x + dx}" width="19" height="${y}" y="${n >= 0 ? base - y : base}" fill="${c}"/>`
      }
      return `<g><title>${e(months[k])} · ${euros(s.income)} / ${euros(s.spent)}</title>${bar(s.income, -21, '#303b50')}${bar(s.spent, 2, '#de4752')}<text font-size="12" x="${x}" y="157" fill="#545867" text-anchor="middle">${e(monthName(months[k]))}</text></g>`
    })
    .join(
      '',
    )}</svg></div>${fold('Iznosi po mjesecima', series.map((x, k) => info(monthName(months[k]), euros(x.income) + ' / ' + euros(x.spent))).join(''))}`
}
const filter = (label, n, list, val, first) => sel(label, n, [['', first], ...list], val, 'data-filter')
const span = (t) => `<span class="muted">${e(t)}</span>`
export function docList(f, u) {
  const q = u.query
  const list = f.docs.filter(
    (d) =>
      d.kind === 'offer' &&
      !d.discarded &&
      !!d.archived === !!u.archive &&
      (q.from ? d.date >= q.from : true) &&
      (q.to ? d.date <= q.to : true) &&
      (!q.kind || q.kind === d.kind) &&
      (!q.status || status(f, d, f.today) === q.status) &&
      search(
        q.keyword,
        [
          d.number,
          d.partner.name,
          d.partner.oib,
          d.siteName,
          d.reference,
          d.rows.map((x) => x.name).join(' '),
        ].join(' '),
      ),
  )
  list.sort((a, b) =>
    q.sort === 'price'
      ? b.totals.gross - a.totals.gross
      : q.sort === 'partner'
        ? a.partner.name.localeCompare(b.partner.name, 'hr')
        : q.sort === 'due'
          ? a.due.localeCompare(b.due)
          : b.date.localeCompare(a.date) || b.time.localeCompare(a.time),
  )
  const ids = list.map((x) => x.id)
  u.checked = u.checked.filter((x) => ids.includes(x))
  const checked = `<label class="fcheck"><input type="checkbox" data-all ${ids.length && u.checked.length === ids.length ? 'checked' : ''}>Sve</label>`
  const menu = actions(
    checked,
    sel('Skupne radnje', 'batch', [
      'PDF',
      'XLSX',
      'DOCX',
      'HTML',
      ...(editable(f) ? [u.archive ? 'Vrati iz arhive' : 'Arhiviraj', 'Obriši ponude'] : []),
    ]),
    b('batch', 'Primijeni'),
  )
  return `<div class="ftop">${actions(b('archive', 'Ponude', '', !u.archive ? 'on' : 'subtle'), b('archive', 'Arhiva', 'yes', u.archive ? 'on' : 'subtle', 'Archive'))}${editable(f) ? plus('new', 'Nova ponuda', 'offer') : ''}</div>
 <div class="fcard"><div class="ffilters quotes">${i('Pretraži', 'keyword', q.keyword, 'search', 'data-filter placeholder="Broj, klijent, stavka…"')}${filter('Status', 'status', ['Za potvrdu', 'Zaključeno', 'Prihvaćeno', 'Odbijeno', 'Pretvoreno'], q.status, 'Svi statusi')}${sel(
   'Poredaj',
   'sort',
   [
     ['new', 'Najnovije'],
     ['due', 'Vrijedi do'],
     ['price', 'Iznos'],
     ['partner', 'Klijent'],
   ],
   q.sort,
   'data-filter',
 )}${i('Od', 'from', q.from, 'date', 'data-filter')}${i('Do', 'to', q.to, 'date', 'data-filter')}${b('clear', 'Poništi', '', 'flink')}</div>
 <div class="fsum">${span('Broj ponuda · ' + list.length)}${span('Ukupna vrijednost ' + euros(sum(list, (d) => d.totals.gross)))}</div>
 ${list.map((d) => docRow(f, d, `<input type="checkbox" aria-label="Označi ${e(docName(d))}" data-check="${d.id}" ${u.checked.includes(d.id) ? 'checked' : ''}>`)).join('') || blank('Nema ponuda za odabrane uvjete.')}${list.length ? menu : ''}</div>`
}
export function partners(f, u) {
  const q = u.query
  const list = f.partners.filter(
    (p) =>
      search(q.keyword, Object.values(p).join(' ')) && (!q.role || p.role === q.role || p.role === 'Oboje'),
  )
  return block(
    'Klijenti i dobavljači',
    actions(
      i('Pretraži', 'keyword', q.keyword, 'search', 'data-filter placeholder="Naziv, OIB, e-pošta"'),
      filter('Uloga', 'role', ['Klijent', 'Dobavljač'], q.role, 'Sve'),
    ) +
      (list
        .map((p) => line('partyView', p.id, p.name, p.oib || p.email, p.city, p.role, 'Building2'))
        .join('') || blank('Dodaj prvog poslovnog partnera.')),
    editable(f) ? plus('partner', 'Novi partner') : '',
  )
}
export function catalog(f, u) {
  const q = u.query
  const list = f.catalog.filter((p) => search(q.keyword, Object.values(p).join(' ')))
  return block(
    'Roba i usluge',
    actions(
      i('Pretraži cjenik', 'keyword', q.keyword, 'search', 'data-filter placeholder="Šifra, naziv ili KPD"'),
    ) +
      (list
        .map((p) =>
          line(
            'item',
            p.id,
            p.name,
            p.code + ' · ' + p.type + ' · ' + (p.kpd || 'KPD nije odabran'),
            p.price + ' € / ' + p.unit,
            '',
            'Boxes',
          ),
        )
        .join('') || blank('Nema stavki.')),
    editable(f) ? plus('item', 'Nova stavka') : '',
  )
}
export const history = (f, ids) =>
  f.payments
    .filter((p) => !ids || ids.includes(p.target))
    .map((p) => {
      const d = find(bills(f), p.target)
      return line(
        'recordView',
        d.id,
        docName(d),
        fmt(p.date) + ' · ' + p.method + ' · ' + p.note,
        euros(p.amount),
        incoming(d) ? 'Izlaz' : 'Ulaz',
      )
    })
    .join('') || blank('Nema evidentiranih uplata.')
const activity = {
  record: 'Unos ili izmjena računa',
  removeMaterial: 'Brisanje materijala',
  removeRecord: 'Brisanje zapisa',
  removePartner: 'Brisanje partnera',
  removeOffers: 'Brisanje ponuda',
  removeMail: 'Brisanje poruke',
  removeAttachment: 'Brisanje priloga',
  removeItem: 'Brisanje stavke cjenika',
  cancelPayment: 'Poništenje plaćanja',
  grant: 'Dodjela ovlasti',
  revoke: 'Opoziv pristupa',
  settings: 'Postavke',
  logo: 'Logotip',
  partner: 'Partner',
  item: 'Cjenik',
  draft: 'Priprema dokumenta',
  offer: 'Spremanje ponude',
  issue: 'Zaključivanje',
  decision: 'Odluka o ponudi',
  discard: 'Uklanjanje dokumenta',
  archive: 'Arhiva',
  email: 'Poruka',
  approveMail: 'Odobrenje poruke',
  order: 'Narudžba',
  orderState: 'Status narudžbe',
  cost: 'Trošak',
  attach: 'Prilog',
  pay: 'Plaćanje ili povrat',
  project: 'Ugovor i satnice',
  work: 'Rad ili VTR',
  workState: 'Status rada',
  rule: 'Ponavljanje',
  pause: 'Pauza ili nastavak',
  generate: 'Nacrt prema rasporedu',
  inspect: 'Provjera arhive',
  download: 'Preuzimanje',
}
const logTitle = (a) =>
  activity[a.action] ||
  (a.action === 'export-accountant'
    ? 'Raniji izvoz'
    : a.action === 'export-prepare'
      ? 'Priprema za eRačun'
      : a.action.replace('export-', 'Izvoz ').toUpperCase())
export function settingsView(f) {
  const s = f.settings
  return (
    block(
      'Podaci i predlošci',
      info('Izdavatelj', s.name) +
        info('IBAN', s.iban || 'Nije upisan') +
        info('PDV', taxes[s.regime]) +
        info('Broj ponude', 'P-broj / ' + s.office + ' / ' + s.device) +
        info('Rok', s.term + ' dana') +
        info('Predložak ponude', s.offerTemplate || s.template) +
        (boss(f)
          ? actions(
              b('settings', 'Uredi postavke', '', 'primary', 'Settings'),
              b('upload', 'Promijeni logotip', 'logo|settings'),
              s.logo ? b('clearLogo', 'Vrati SPL logo') : '',
            )
          : ''),
    ) +
    (f.messages.length
      ? block(
          'Pripremljena e-pošta',
          f.messages
            .map((m) =>
              line('mailView', m.id, m.subject, m.email, '', m.approved ? 'Odobreno' : 'Na čekanju'),
            )
            .join(''),
        )
      : '') +
    (boss(f)
      ? block(
          'Financijske ovlasti',
          f.eligible
            .map((p) =>
              line(
                'grant',
                p.id,
                p.name,
                '',
                { read: 'Pregled', write: 'Unos i pregled' }[find(f.grants, p.id)?.access] || 'Bez pristupa',
              ),
            )
            .join(''),
        ) +
        block(
          'Dnevnik promjena',
          fold(
            'Posljednjih 200 zapisa',
            f.events
              .map((a) =>
                info(
                  stamp(a.stamp) + ' · ' + a.name + (a.owner !== a.actor ? ' (ogledni profil)' : ''),
                  logTitle(a) + ' · ' + (a.number || a.target.slice(0, 8)),
                ),
              )
              .join('') || blank('Nema događaja.'),
          ),
        )
      : '')
  )
}
