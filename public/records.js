import { esc as e, icon, fmt, cap } from './ui.js'
import { add } from './calendar.js'
import { euros, asText, sum } from './money.js'
import { register, incoming, monthStats } from './register.js'
import {
  b,
  plus,
  editable,
  boss,
  blank,
  info,
  block,
  strip,
  money,
  i,
  grid,
  hid,
  sel,
  dec,
  actions,
  find,
  line,
  tag,
  chart,
  search,
  fold,
} from './fin-views.js'
import { form } from './fin-forms.js'

const dateLabel = (d) => fmt(d, { day: '2-digit', month: '2-digit', year: 'numeric' })
const kind = (d) => (incoming(d) ? 'Ulazni' : 'Izlazni')
const quick = (f, offer = true) =>
  editable(f)
    ? actions(
        plus('record', 'Unesi izdani račun', 'out'),
        b('record', 'Unesi ulazni račun', 'in', 'subtle', 'Plus'),
        offer ? b('new', 'Nova ponuda', 'offer', 'subtle', 'FileText') : '',
      )
    : ''
const navMonth = (m, all = false) => `<div class="rmonth">
 <button data-f="shiftMonth" data-id="-1" aria-label="Prethodni mjesec" ${m === '1900-01' || all ? 'disabled' : ''}>${icon('ChevronLeft')}</button>
 <label>${all ? 'Svi mjeseci' : e(cap(fmt(m + '-01', { month: 'long', year: 'numeric' })))}${icon('ChevronDown', 15)}<input type="month" name="month" aria-label="Mjesec" value="${m}" min="1900-01" max="2099-12" required data-filter></label>
 <button data-f="shiftMonth" data-id="1" aria-label="Sljedeći mjesec" ${m === '2099-12' || all ? 'disabled' : ''}>${icon('ChevronRight')}</button>
 </div>`
const balanceLabel = (row) =>
  row.left < 0 ? 'Za povrat' : row.direction === 'in' ? 'Za platiti' : 'Za naplatu'
function rowView(row, f) {
  const { d, state, name, total, left, paidOn, paid } = row
  const detail = paidOn ? 'Plaćeno ' + dateLabel(paidOn) : paid && left ? 'Preostalo ' + euros(left) : ''
  return `<div class="rline">
 <button type="button" class="rmain" data-f="recordView" data-id="${e(d.id)}">
 <span class="rpartner"><span class="rkind ${row.direction}">${icon('ArrowUpRight', 18)}</span><span><strong>${e(name)}</strong><small>${kind(d)}${d.number || d.no ? ' · ' + e(d.number || d.no) : ''}</small></span></span>
 <span><small class="rmob">Datum</small>${dateLabel(d.date)}</span>
 <span><small class="rmob">Rok</small>${dateLabel(d.due)}</span>
 <span class="rstate">${tag(state)}${detail ? '<small>' + e(detail) + '</small>' : ''}</span>
 <b>${euros(total)}</b></button>${editable(f) && left ? b('settle', left < 0 ? 'Povrat' : 'Plaćeno', d.id, 'rpay', 'Check') : b('recordView', 'Detalji', d.id, 'flink', 'ChevronRight')}</div>`
}
const table = (f, list) =>
  list.length
    ? `<div class="rhead"><div class="rmain"><span>Partner</span><span>Datum računa</span><span>Rok plaćanja</span><span>Status</span><span>Iznos</span></div></div>` +
      list.map((row) => rowView(row, f)).join('')
    : blank('Nema računa za odabrane uvjete.')
export function overview(f, u) {
  const m = u.month,
    list = register(f),
    month = monthStats(f, m, list)
  const monthRows = list
    .filter((x) => x.d.date.startsWith(m))
    .sort((a, b) => b.d.date.localeCompare(a.d.date))
  const open = list.filter((r) => r.left > 0).sort((a, b) => a.d.due.localeCompare(b.d.due))
  const late = open.filter((x) => x.d.due < f.today)
  const due = open.filter((x) => x.d.due >= f.today && x.d.due <= add(f.today, 7))
  const subset = u.due === 'late' ? late : due
  const unpaid = (dir) =>
    euros(
      sum(
        open.filter((x) => x.direction === dir),
        (r) => r.left,
      ),
    )
  return `<div class="ftop">${navMonth(m)}${quick(f)}</div>
 ${strip(money('Izlazni računi', euros(month.issued), 'Prema datumu računa'), money('Ulazni računi', euros(month.received), 'Prema datumu računa'), money('Naplaćeno', euros(month.paidIn), 'Primljeno u mjesecu'), money('Plaćeno', euros(month.paidOut), 'Isplaćeno u mjesecu'))}
 <div class="fcols">${block('Usporedba mjeseci', chart(f, m, list) + info('Razlika uplata i isplata', euros(month.balance)), '<span class="flegend">Izlazni <b>Ulazni</b></span>')}
 ${block(
   'Otvoreni računi',
   `<div class="rdues">${info('Za naplatu', unpaid('out'))}${info('Za platiti', unpaid('in'))}</div>` +
     actions(
       b('due', 'Kasni · ' + late.length, 'late', u.due === 'late' ? 'on' : 'subtle'),
       b('due', 'U 7 dana · ' + due.length, 'soon', u.due === 'soon' ? 'on' : 'subtle'),
     ) +
     (subset
       .slice(0, 4)
       .map((x) =>
         line('recordView', x.d.id, x.name, balanceLabel(x) + ' · ' + dateLabel(x.d.due), euros(x.left)),
       )
       .join('') || blank('Nema računa u ovoj skupini.')),
   b('allOpen', 'Svi mjeseci', '', 'flink'),
 )}</div>
 ${block('Računi u mjesecu', table(f, monthRows.slice(0, 5)), b('tab', 'Svi računi', 'records', 'flink', 'ChevronRight'))}`
}
export function records(f, u) {
  const q = u.query
  const matches = register(f).filter(
    (r) =>
      (!q.direction || q.direction === r.direction) &&
      (!q.balance ||
        (q.balance === 'open' ? !!r.left : q.balance === 'paid' ? !r.left : q.balance === r.state)) &&
      search(q.keyword, [r.name, r.d.no, r.d.number].join(' ')),
  )
  const list = matches
    .filter((r) => u.all || r.d.date.startsWith(u.month))
    .sort((a, b) => (q.sort === 'due' ? a.d.due.localeCompare(b.d.due) : b.d.date.localeCompare(a.d.date)))
  const filters =
    i('Pretraži', 'keyword', q.keyword, 'search', 'data-filter placeholder="Naziv partnera…"') +
    sel(
      'Vrsta',
      'direction',
      [
        ['', 'Svi računi'],
        ['out', 'Izlazni'],
        ['in', 'Ulazni'],
      ],
      q.direction,
      'data-filter',
    ) +
    sel(
      'Status',
      'balance',
      [['', 'Svi statusi'], ['open', 'Otvoreno'], ['paid', 'Podmireno'], 'Kasni', 'Za povrat'],
      q.balance,
      'data-filter',
    ) +
    sel(
      'Poredaj',
      'sort',
      [
        ['new', 'Najnovije'],
        ['due', 'Dospijeće'],
      ],
      q.sort,
      'data-filter',
    )
  return `<div class="ftop">${actions(navMonth(u.month, u.all), b('allMonths', u.all ? 'Odabrani mjesec' : 'Svi mjeseci', '', u.all ? 'on' : 'subtle'))}${quick(f, false)}</div>
 <div class="fcard"><div class="rfilters">${filters}${b('clear', 'Poništi', '', 'flink')}</div>
 <div class="fsum"><b>Broj računa · ${list.length}</b><span>Izlazni ${euros(
   sum(
     list.filter((x) => x.direction === 'out'),
     (x) => x.total,
   ),
 )}</span><span>Ulazni ${euros(
   sum(
     list.filter((x) => x.direction === 'in'),
     (x) => x.total,
   ),
 )}</span></div>${table(f, list)}</div>
 ${block('Plaćanja po datumu', listPayments(matches, u), '<span class="muted">' + (u.all ? 'Svi mjeseci' : cap(fmt(u.month + '-01', { month: 'long', year: 'numeric' }))) + '</span>')}`
}
function listPayments(matches, u) {
  const items = matches
    .flatMap((r) => r.payments.filter((p) => u.all || p.date.startsWith(u.month)).map((p) => ({ p, r })))
    .sort((a, b) => b.p.date.localeCompare(a.p.date))
  const render = ({ p, r }) =>
    line(
      'recordView',
      r.d.id,
      r.name,
      (r.direction === 'in' ? 'Isplata' : 'Naplata') + ' · ' + dateLabel(p.date),
      euros(p.amount),
    )
  return items.length
    ? items.slice(0, 5).map(render).join('') +
        (items.length > 5
          ? fold('Ostala plaćanja · ' + (items.length - 5), items.slice(5).map(render).join(''))
          : '')
    : blank('Nema evidentiranih plaćanja.')
}
export function recordForm(f, u, id) {
  const old = find(f.entries || [], id)
  const dir = old?.direction || id
  const m = u.all ? f.today.slice(0, 7) : u.month
  const date = old?.date || (m < f.today.slice(0, 7) ? m + '-01' : f.today)
  const name = dir === 'out' ? 'Klijent' : 'Dobavljač'
  const main =
    hid('direction', dir) +
    hid('partnerId', old?.partnerId || '') +
    `<div class="rlookup">${i(name, 'name', old?.name, 'search', 'autocomplete="off" required maxlength="180" placeholder="Počni pisati ili upiši novi naziv" data-partner-search aria-controls="rresults"')}<div id="rresults"></div></div>` +
    dec('Ukupan iznos računa (€)', 'amount', old ? asText(old.gross) : '', 'required placeholder="0,00"') +
    grid(
      i('Datum računa', 'date', date, 'date', 'required max="' + f.today + '"') +
        i(
          'Rok plaćanja',
          'due',
          old?.due || add(date, f.settings.term),
          'date',
          'required min="' + date + '"',
        ),
    ) +
    (!old
      ? `<label class="fcheck"><input type="checkbox" data-already>Račun je već plaćen</label><div hidden data-paid>${i('Datum plaćanja', 'paidOn', f.today, 'date', 'disabled required min="' + date + '" max="' + f.today + '"')}</div>`
      : '') +
    `<label class="fcheck" data-duplicate hidden><input type="checkbox" name="confirmDuplicate">Potvrđujem da je ovo drugi račun s istim iznosom, partnerom i datumom.</label>` +
    '<small class="muted">Samo evidencija. Račun može obuhvaćati više gradilišta.</small>'
  return [
    old ? 'Uredi zapis' : dir === 'out' ? 'Unesi izdani račun' : 'Unesi ulazni račun',
    form('record', main, old?.id || '', 'Spremi u evidenciju'),
  ]
}
export function recordDetails(f, id) {
  const row = register(f).find((x) => x.d.id === id)
  const { d, name, left, total, paid, state, payments } = row
  return [
    kind(d) + ' račun',
    tag(state) +
      info(incoming(d) ? 'Dobavljač' : 'Klijent', name) +
      grid(info('Datum', dateLabel(d.date)) + info('Rok', dateLabel(d.due))) +
      info('Ukupan iznos', euros(total)) +
      info('Podmireno', euros(paid)) +
      info(balanceLabel(row), euros(Math.abs(left))) +
      actions(
        left && editable(f)
          ? b('settle', left < 0 ? 'Povrat' : 'Evidentiraj plaćanje', id, 'primary', 'Check')
          : '',
        d.kind === 'record'
          ? (editable(f) ? b('record', 'Uredi zapis', id, 'subtle', 'Pencil') : '') +
              (editable(f) ? b('removeRecord', 'Obriši zapis', id, 'danger', 'Trash2') : '')
          : b(incoming(d) ? 'costView' : 'open', 'Izvorni dokument', d.id) +
              (boss(f) ? b('removeRecord', 'Obriši iz evidencije', id, 'danger', 'Trash2') : ''),
      ) +
      (payments.length
        ? fold(
            'Povijest plaćanja',
            payments
              .map(
                (p) =>
                  `<div class="rpmt">${info(dateLabel(p.date), euros(p.amount))}${(d.kind === 'record' ? editable(f) : boss(f)) ? b('cancelPayment', 'Poništi', p.id, 'flink') : ''}</div>`,
              )
              .join(''),
            true,
          )
        : ''),
  ]
}
export function settle(f, id) {
  const { d, name, left } = register(f).find((x) => x.d.id === id)
  return [
    left < 0 ? 'Povrat' : incoming(d) ? 'Plaćanje ulaznog računa' : 'Naplata izdanog računa',
    form(
      'pay',
      hid('target', id) +
        info('Partner', name) +
        info('Preostalo', euros(Math.abs(left))) +
        i('Datum plaćanja', 'date', f.today, 'date', 'required min="' + d.date + '" max="' + f.today + '"') +
        dec('Iznos (€)', 'amount', asText(Math.abs(left))) +
        '<small class="muted">Za djelomično plaćanje smanji iznos.</small>',
      '',
      'Spremi plaćanje',
    ),
  ]
}
export function confirmRemove(f, action, id) {
  const payment = action === 'cancelPayment',
    p = find(f.payments, id),
    r = register(f).find((x) => x.d.id === (payment ? p.target : id))
  return [
    payment ? 'Poništiti plaćanje?' : 'Obrisati zapis?',
    form(
      action,
      info('Partner', r.name) +
        info('Iznos', euros(payment ? p.amount : r.total)) +
        (!payment && r.payments.length
          ? '<label class="fcheck"><input type="checkbox" name="withPayments" value="yes" required>Poništi i povezana plaćanja (' +
            r.payments.length +
            ').</label>'
          : '') +
        (!payment && r.d.kind !== 'record'
          ? '<p>Uklonit će se i povezani ispravci te prilozi. Izvornik izdanog dokumenta ostaje zaštićen.</p>'
          : '') +
        '<p>Promjena će ostati zabilježena u dnevniku. Vanjski računi i bankovne transakcije ostaju nepromijenjeni.</p>',
      id,
      payment ? 'Poništi plaćanje' : 'Obriši zapis',
    ),
  ]
}
