import { esc as e, fmt, icon } from './ui.js'
import { add } from './calendar.js'
import { taxes, terms, negative, ordinary, euros, ledger, totals, numbering, status, sum } from './money.js'
import { title, paper } from './paper.js'
import {
  b,
  actions,
  blank,
  line,
  info,
  fold,
  i,
  dec,
  sel,
  area,
  hid,
  grid,
  find,
  pairs,
  where,
  who,
  history,
  incoming,
  bills,
  docRow,
  editable,
  boss,
  tag,
} from './fin-views.js'

const required = 'required'
const inp = (label, name, val = '') => i(label, name, val, 'text', required)
const date = (label, name, val) => i(label, name, val, 'date', required)
const named = (label, n, list, v = '', allow = true) =>
  sel(label, n, [['', allow ? 'Bez odabira' : 'Odaberi…'], ...pairs(list)], v, allow ? '' : 'required')
const party = (f, v, label = 'Klijent', n = 'partnerId', optional = false) => {
  const score = (x) => (x.role === label ? 0 : x.role === 'Oboje' ? 1 : 2)
  const list = [...f.partners]
    .sort((a, b) => score(a) - score(b))
    .map((x) => ({ ...x, name: x.name + (score(x) === 2 ? ' · ' + x.role.toLowerCase() : '') }))
  return named(label, n, list, v, optional)
}
const place = (f, v, optional = true) => named('Gradilište', 'site', f.sites, v, optional)
const K = (v = '') =>
  i('KPD 2025', 'kpd', v, 'text', 'list="finKpd" placeholder="Oznaka ili pojam" autocomplete="off"')
const vat = (v) => sel('Porezni tretman', 'tax', Object.entries(taxes), v)
const contact = (p) =>
  inp('Naziv', 'name', p.name) +
  i('OIB', 'oib', p.oib, 'text', 'inputmode="numeric" maxlength="11"') +
  i('Matični broj', 'mb', p.mb) +
  i('E-pošta', 'email', p.email, 'email') +
  i('Adresa', 'address', p.address) +
  i('Grad', 'city', p.city) +
  i('Poštanski broj', 'zip', p.zip) +
  i('Telefon', 'phone', p.phone) +
  i('Kontakt osoba', 'contact', p.contact)
const label = (v) => `<p class="fnote">${e(v)}</p>`
const end = (name) =>
  `<div role="alert" class="ferror"></div>${actions(b('close', 'Odustani'), `<button type="submit" class="btn primary">${e(name)}</button>`)}`
export const form = (act, body, id = '', save = 'Spremi') =>
  `<form data-fin="${act}">${id ? hid('id', id) : ''}${body}${end(save)}</form>`
const attachment = (f, key, id) =>
  fold(
    'Prilozi',
    f.attachments
      .filter((a) => a.key === key && a.target === id)
      .map(
        (a) =>
          `<a class="fin-file" href="/fin/file/${a.id}" download>${icon('Paperclip')}${e(a.name)}</a>${editable(f) ? b('removeAttachment', 'Obriši prilog', a.id, 'danger', 'Trash2') : ''}`,
      )
      .join('') + (editable(f) ? b('upload', 'Dodaj prilog', key + '|' + id, 'subtle', 'Upload') : ''),
  )
const dueFor = (f, d) => {
  const a = ledger(f, d)
  return (
    info('Iznos nakon ispravaka', euros(a.total)) +
    info('Podmireno', euros(a.paid)) +
    info(a.left < 0 ? 'Za povrat' : 'Preostalo', euros(Math.abs(a.left))) +
    (a.left && editable(f)
      ? b('settle', a.left < 0 ? 'Povrat uplate' : 'Evidentiraj uplatu', d.id, 'primary', 'Plus')
      : '') +
    fold('Povijest plaćanja', history(f, [d.id]))
  )
}
export const catalogSearch = (f, mode = 'doc') =>
  `<div class="fcatalog">${i('Dodaj iz cjenika', 'q', '', 'search', 'placeholder="Upiši šifru ili naziv…" autocomplete="off" data-search="' + mode + '"')}<div class="fmatches"></div></div>`
export const row = (x = {}, fixed = false) => {
  const locked = !!x.source
  return `<fieldset class="fitem" ${fixed ? 'data-fixed' : ''}>${hid('source', x.source || '')}${hid('code', x.code || '')}<div class="fdescription">${inp('Opis', 'name', x.name)}${fixed ? '' : b('drop', 'Ukloni', '', 'flink', 'Trash2')}</div>
 <div class="flines">${dec('Količina', 'qty', x.qty || '1', locked ? 'readonly' : 'required')}${i('Jedinica', 'unit', x.unit || 'kom', 'text', locked ? 'readonly' : 'required list="finUnits"')}${dec('Cijena €', 'price', x.price ?? '')}${dec('Popust', 'discount', x.discount || '0', '')}${sel(
   'Vrsta',
   'mode',
   [
     ['pct', '%'],
     ['eur', '€'],
   ],
   x.mode,
 )}${vat(x.tax)}${hid('kpd', x.kpd || '')}</div></fieldset>`
}
export function lineValues(el) {
  return Object.fromEntries([...el.querySelectorAll('input,select')].map((x) => [x.name, x.value]))
}
export function collect(form) {
  const obj = Object.fromEntries(new FormData(form))
  if (form.dataset.fin === 'draft') {
    obj.rows = [...form.querySelectorAll('.fitem')].map(lineValues)
    for (const key of [
      'q',
      'name',
      'qty',
      'code',
      'unit',
      'price',
      'tax',
      'mode',
      'source',
      'discount',
      'kpd',
    ])
      delete obj[key]
  }

  return obj
}
const kpdNotice = label(
  'Oznaku provjeri prema stvarnoj isporuci. KPD 2025 prilagođava se datumu dokumenta, uključujući izmjene od 1. siječnja 2027.',
)
export function docForm(f, { base = {}, edit = false, partner = '', resume = false } = {}) {
  const c = f.settings,
    x = base
  const date0 = edit || resume ? x.date : f.today
  const clock = new Intl.DateTimeFormat('hr-HR', {
    timeZone: 'Europe/Zagreb',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date())
  const data = x.rows || [{ tax: c.regime }]
  const formBody =
    hid('kind', 'offer') +
    hid('ref', '') +
    '<div class="rclient">' +
    party(f, partner || x.partnerId) +
    b('firstPartner', 'Novi klijent', 'offer', 'subtle', 'UserPlus') +
    '</div><div class="fpartner"></div>' +
    grid(
      date('Datum ponude', 'date', date0) +
        date('Vrijedi do', 'due', edit || resume ? x.due : add(date0, c.term)),
    ) +
    i(
      'Uvjeti plaćanja',
      'conditions',
      x.conditions || '',
      'text',
      'maxlength="600" placeholder="Npr. 30 % predujma, ostatak po završetku radova"',
    ) +
    fold(
      'Dodatne postavke',
      grid(
        place(f, x.site) +
          sel('Način plaćanja', 'method', terms, x.method) +
          inp('Ponudu pripremio/la', 'operator', edit || resume ? x.operator : f.operator) +
          i('Vrijeme izrade', 'time', edit || resume ? x.time : clock, 'time', required) +
          i('Model', 'model', x.model || '') +
          i('Poziv na broj', 'reference', edit || resume ? x.reference : ''),
      ) + area('Tekst e-pošte', 'emailText', x.emailText ?? c.emailText),
    ) +
    hid('delivery', date0) +
    `<div class="fhead"><h3>Stavke</h3>${b('row', 'Ručna stavka', '', 'subtle', 'Plus')}</div>${catalogSearch(f)}<div class="fitems">${data.map((r) => row(r)).join('')}</div>
    ${b('row', 'Dodaj stavku', '', 'flink', 'Plus')}${i('Pravna osnova za posebni tretman PDV-a', 'basis', x.basis)}${area('Napomena', 'note', x.note ?? c.note)}<div class="flive-sum"></div>`
  return [
    edit ? 'Uredi ponudu' : 'Nova ponuda',
    `<div class="feditor">${form('draft', formBody, edit ? x.id : '', boss(f) ? 'Spremi ponudu' : 'Spremi za potvrdu')}<aside><div class="fhead"><h3>A4 pregled</h3><span data-num></span></div><div class="flive"></div></aside></div>`,
    'big',
  ]
}
export function updatePaper(root, f) {
  const form = root.querySelector('form[data-fin=draft]')
  if (!form) return
  for (const field of form.querySelectorAll('[data-fixed] input,[data-fixed] select')) field.disabled = true
  const x = collect(form)
  const p = find(f.docs, x.ref)?.partner || find(f.partners, x.partnerId)
  const basis = form.elements.basis
  basis.closest('label').hidden = !basis.value && x.rows.every((r) => ['25', '13', '5'].includes(r.tax))
  form.querySelector('.fpartner').textContent = p
    ? [p.oib && 'OIB ' + p.oib, p.address, p.email].filter(Boolean).join(' · ')
    : ''
  root.querySelector('[data-num]').textContent = 'Predviđeni broj ' + numbering(f, x).number
  const summary = form.querySelector('.flive-sum')
  try {
    const t = totals(x.rows.map((r) => ({ ...r, qty: r.qty || '1', price: r.price || '0' })))
    const sign = negative(x) ? -1 : 1
    const d = {
      ...x,
      preview: true,
      number: numbering(f, x).number,
      totals: t,
      rows: x.rows.map((r) => ({ ...r, qty: r.qty || '1', price: r.price || '0' })),
      date: x.date || f.today,
      due: x.due || f.today,
      delivery: x.delivery || f.today,
      partner: p || { name: 'Odaberi klijenta' },
      siteName: x.site ? where(f, x.site) : '',
      company: f.settings,
      refNumber: find(f.docs, x.ref)?.number,
    }
    root.querySelector('.flive').innerHTML = paper(d)
    const custom = root.querySelector('.paper.custom')
    if (custom) custom.style.setProperty('--brand', f.settings.color)
    summary.innerHTML =
      info('Popust', euros(t.cut)) +
      info('Osnovica', euros(sign * t.net)) +
      info('PDV', euros(sign * t.vat)) +
      info('Ukupno', euros(sign * t.gross))
  } catch (err) {
    summary.textContent = err.message
    root.querySelector('.flive').innerHTML = blank(err.message)
  }
}
export function showDoc(f, id) {
  const d = find(f.docs, id),
    editor = editable(f),
    admin = boss(f)
  const tool = actions(
    ...['PDF', 'XLSX', 'DOCX', 'HTML'].map((x) =>
      b('export', x, id + '|' + x.toLowerCase(), 'subtle', 'Download'),
    ),
    b('print', 'Ispis', id),
  )
  const related = f.docs.filter((x) => !x.discarded && (x.ref === id || x.id === d.ref))
  let buttons = []
  if (editor && d.kind === 'offer') {
    if (!d.number)
      buttons.push(
        b('editDoc', 'Uredi', id, 'subtle', 'Pencil'),
        admin ? b('confirmIssue', 'Zaključi ponudu', id, 'primary', 'ShieldCheck') : '',
      )
    else {
      if (admin && d.state !== 'converted')
        buttons.push(b('accept', 'Prihvati', id), b('decline', 'Odbij', id))
      buttons.push(b('mail', 'Pripremi e-poštu', id))
    }
    buttons.push(
      b('copy', 'Kopiraj', id),
      b('archiveOne', d.archived ? 'Vrati iz arhive' : 'Arhiviraj', id),
      b('removeOffers', 'Obriši ponudu', id, 'danger', 'Trash2'),
    )
  }
  return [
    title(d),
    `<div class="fviewer"><div>${paper(d)}</div><aside>${tag(status(f, d, f.today))}${d.number && ordinary(d) ? dueFor(f, d) : ''}${actions(...buttons)}${fold('Ispis i izvoz', tool, true)}
 ${attachment(f, 'doc', id)}${related.length ? fold('Povezani dokumenti', related.map((x) => docRow(f, x)).join(''), true) : ''}
 ${label(d.kind === 'offer' ? 'Ponuda se ne uračunava u promet. Slanje je isključeno.' : 'Raniji dokument u arhivi.')}</aside></div>`,
    'big',
  ]
}
export function modalContent(f, u, act, id) {
  const p = find(f.partners, id) || {}
  const c = f.settings
  const order = find(f.orders, id)
  const d = find(f.docs, id)
  const item = find(f.catalog, id) || {}
  const bill = find(bills(f), id)
  const write = editable(f),
    director = boss(f)
  switch (act) {
    case 'removeOffers': {
      const ids = id ? [id] : u.checked
      const docs = ids.map((key) => find(f.docs, key))
      const list = docs
        .map((d) => info(d.number || 'Ponuda', d.partner.name + ' · ' + euros(d.totals.gross)))
        .join('')
      return [
        id ? 'Obrisati ponudu?' : 'Obrisati označene ponude?',
        form(
          act,
          hid('ids', JSON.stringify(ids)) +
            list +
            label(
              'Uklanjaju se i pripremljene poruke te prilozi. Dodijeljeni brojevi ostaju zauzeti, a brisanje se bilježi.',
            ),
          '',
          id ? 'Obriši ponudu' : 'Obriši ponude',
        ),
      ]
    }
    case 'removeAttachment':
    case 'removePartner':
    case 'removeItem':
    case 'removeMail': {
      const meta = {
        removeAttachment: ['prilog', find(f.attachments, id)?.name],
        removePartner: ['partnera', p.name],
        removeItem: ['stavku cjenika', item.name],
        removeMail: ['poruku', find(f.messages, id)?.subject],
      }[act]
      return [
        'Obrisati ' + meta[0] + '?',
        form(
          act,
          info('Odabrano', meta[1]) +
            label('Postojeći dokumenti zadržavaju svoje podatke. Brisanje se bilježi.'),
          id,
          'Obriši',
        ),
      ]
    }
    case 'partner':
      return [
        id ? 'Uredi partnera' : 'Novi partner',
        form(
          'partner',
          grid(sel('Vrsta', 'role', ['Klijent', 'Dobavljač', 'Oboje'], p.role) + contact(p)),
          id,
        ),
      ]
    case 'partyView': {
      const docs = f.docs.filter((x) => x.partnerId === id && !x.discarded),
        costs = f.costs.filter((x) => x.supplier === id)
      const related = bills(f).filter((x) => x.partnerId === id || x.supplier === id)
      const records = related.filter((d) => d.kind === 'record')
      return [
        p.name,
        info('OIB', p.oib) +
          info('Matični broj', p.mb) +
          info('Adresa', [p.address, p.zip, p.city].join(' ')) +
          info('Kontakt', [p.contact, p.phone, p.email].join(' · ')) +
          info(
            'Potraživanje',
            euros(
              sum(
                related.filter((x) => !incoming(x)),
                (r) => ledger(f, r).left,
              ),
            ),
          ) +
          info('Obveze', euros(sum(related.filter(incoming), (x) => ledger(f, x).left))) +
          (write
            ? actions(
                b('partner', 'Uredi', id),
                b('partyOffer', 'Nova ponuda', id, 'primary'),
                b('removePartner', 'Obriši partnera', id, 'danger', 'Trash2'),
              )
            : '') +
          fold(
            'Dokumenti i troškovi',
            records
              .map((r) =>
                line(
                  'recordView',
                  r.id,
                  incoming(r) ? 'Ulazni račun' : 'Izlazni račun',
                  fmt(r.date),
                  euros(r.gross),
                  status(f, r, f.today),
                ),
              )
              .join('') +
              docs.map((r) => docRow(f, r)).join('') +
              costs.map((r) => line('costView', r.id, r.name, r.no, euros(r.gross))).join('') ||
              blank('Nema dokumenata.'),
            true,
          ) +
          fold(
            'Plaćanja',
            history(
              f,
              related.map((r) => r.id),
            ),
          ),
      ]
    }
    case 'item':
      return [
        id ? 'Stavka cjenika' : 'Nova stavka',
        form(
          'item',
          `<fieldset ${write ? '' : 'disabled'}>${grid(inp('Šifra', 'code', item.code) + sel('Vrsta', 'type', ['Materijal', 'Usluga'], item.type) + inp('Naziv', 'name', item.name) + i('Jedinica', 'unit', item.unit || 'kom', 'text', 'list="finUnits" required') + dec('Nabavna cijena €', 'buy', item.buy || '0') + dec('Prodajna cijena €', 'price', item.price) + vat(item.tax || c.regime) + K(item.kpd) + area('Opis', 'description', item.description))}</fieldset>` +
            kpdNotice +
            (id && write ? b('removeItem', 'Obriši stavku', id, 'danger', 'Trash2') : ''),
          id,
        ),
      ]
    case 'costView':
      return [
        bill.name,
        info('Dobavljač', bill.partner?.name || '—') +
          info('Dokument', bill.no || '—') +
          info('Gradilište', where(f, bill.site)) +
          info('Datum', fmt(bill.date)) +
          info('Dospijeće', fmt(bill.due)) +
          info('Osnovica', euros(bill.net)) +
          info('PDV', euros(bill.vat)) +
          dueFor(f, bill) +
          attachment(f, 'cost', id) +
          (bill.order && find(f.orders, bill.order) ? b('orderView', 'Izvorna narudžba', bill.order) : ''),
      ]
    case 'orderView':
      return [
        'Narudžba materijala',
        tag(order.status) +
          info('Gradilište', where(f, order.site)) +
          info('Autor', order.author) +
          info('Dobavljač', who(f, order.supplier)) +
          info('Planirana isporuka', order.due ? fmt(order.due) : '—') +
          order.rows
            .map((x) =>
              info(
                x.name + (find(f.catalog, x.article) ? ' · ' + find(f.catalog, x.article).code : ''),
                x.amount + ' ' + x.unit,
              ),
            )
            .join('') +
          (order.cost ? b('costView', 'Ulazni račun', order.cost) : '') +
          attachment(f, 'order', id),
      ]
    case 'mail':
    case 'reminder': {
      const msg = act === 'reminder' ? c.reminder : d.emailText
      const body = msg
        .replaceAll('{broj}', d.number)
        .replaceAll('{iznos}', euros(d.totals.gross))
        .replaceAll('{dug}', euros(ledger(f, d).left))
        .replaceAll('{rok}', fmt(d.due))
      return [
        'Priprema poruke',
        form(
          'email',
          i('Primatelj', 'email', d.partner.email, 'email', required) +
            inp('Predmet', 'subject', (act === 'reminder' ? 'Opomena · ' : '') + title(d)) +
            area('Poruka', 'body', body, required) +
            label('Spremanje otvara pregled za odobrenje. Poruka se ne šalje.'),
          id,
          'Spremi za pregled',
        ),
      ]
    }
    case 'mailView': {
      const m = find(f.messages, id)
      return [
        'Pregled e-pošte',
        info('Za', m.email) +
          info('Predmet', m.subject) +
          `<p class="fnote">${e(m.body)}</p>` +
          label('Nije poslano. EML je lokalna poruka bez privitka.') +
          actions(
            b('open', 'Dokument', m.doc),
            write ? b('removeMail', 'Obriši poruku', id, 'danger', 'Trash2') : '',
            m.approved
              ? b('export', 'Preuzmi EML', id + '|eml')
              : director
                ? b('approveMail', 'Odobri poruku', id, 'primary')
                : '',
          ),
      ]
    }
    case 'settings':
      return [
        'Postavke financija',
        form(
          'settings',
          grid(
            contact(c) +
              i('IBAN', 'iban', c.iban) +
              sel('Valuta', 'currency', ['EUR']) +
              sel('Zadani porezni tretman', 'regime', Object.entries(taxes), c.regime) +
              dec('Zadani rok u danima', 'term', c.term),
          ) +
            fold(
              'Numeracija ponuda',
              grid(
                inp('Poslovni prostor', 'office', c.office) +
                  inp('Uređaj', 'device', c.device) +
                  hid('first', c.first),
              ) + label('Broj ponude dodjeljuje se pri zaključivanju, zasebno za svaku godinu.'),
            ) +
            fold(
              'Izgled i tekstovi',
              grid(
                hid('template', c.template) +
                  sel(
                    'Predložak ponude',
                    'offerTemplate',
                    ['SPL', 'Klasik', 'Vlastiti'],
                    c.offerTemplate || c.template,
                  ) +
                  i('Boja vlastitog dizajna', 'color', c.color, 'color') +
                  area('Podnožje', 'footer', c.footer) +
                  area('Zadana napomena', 'note', c.note) +
                  area('E-pošta', 'emailText', c.emailText) +
                  hid('reminder', c.reminder),
              ) + label('Oznake za automatsku zamjenu · {broj}, {rok}, {iznos}, {dug}'),
            ),
        ),
      ]
    case 'grant':
      return [
        'Dodjela ovlasti',
        form(
          'grant',
          label(find(f.eligible, id).name) +
            sel(
              'Pristup svim financijama',
              'access',
              [
                ['', 'Bez pristupa'],
                ['read', 'Pregled i izvoz'],
                ['write', 'Pregled, izvoz i unos'],
              ],
              find(f.grants, id)?.access,
            ) +
            label('Zaključivanje, odobrenja, postavke i dodjela ovlasti ostaju direktoru.'),
          id,
        ),
      ]
    case 'upload':
      return [
        'Dodaj datoteku',
        form(
          'upload',
          i('Odaberi datoteku', 'file', '', 'file', required) +
            label(
              id.startsWith('logo')
                ? 'PNG ili JPG do 150 kB.'
                : 'Do 10 MB. PDF, fotografije ili projektni dokumenti.',
            ),
          id,
          'Prenesi',
        ),
      ]
    case 'confirmIssue':
      return [
        'Zaključiti ponudu?',
        form(
          'issue',
          label(title(d) + ' · ' + d.partner.name + ' · ' + euros(d.totals.gross)) +
            info('Predviđeni broj', numbering(f, d).number) +
            label(
              'Zaključana ponuda dobiva broj. Ponudu možeš kopirati za novu verziju. Nema slanja ni upisa u evidenciju računa.',
            ),
          id,
          'Zaključi ponudu',
        ),
      ]
    case 'discard':
      return [
        'Ukloniti ponudu?',
        form('discard', label('Uklonit će se ponuda bez dodijeljenog broja.'), id, 'Ukloni ponudu'),
      ]
  }
}
