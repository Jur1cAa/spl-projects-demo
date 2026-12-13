import { equipmentTypes, leaveTypes, officeLeaveTypes, units, activeLeave } from './calendar.js'
import {
  btn,
  ib,
  icon,
  esc,
  make,
  fmt,
  author,
  find,
  site,
  empty,
  input,
  area,
  select,
  form,
  hidden,
  tabs,
  panel,
} from './ui.js'

const labels = { leave: 'Odsutnosti', gear: 'Oprema', material: 'Materijal' }
const options = (list) => list.map((x) => [x, x])
export function requestCard(db, r, showActions = true) {
  const title = r.group === 'material' ? site(db, r.site).name : r.kind
  const body =
    r.group === 'material'
      ? r.rows
          .map(
            (row) =>
              `<div class="line"><span>${esc(row.name)}</span><strong>${row.amount.toLocaleString('hr-HR')} ${esc(row.unit)}</strong></div>`,
          )
          .join('')
      : r.group === 'leave'
        ? `<p>${fmt(r.from)}${r.from === r.to ? '' : ' – ' + fmt(r.to)}</p>`
        : `<p class="note">${esc(r.description)}</p>`
  const pending = r.status === 'Na čekanju'
  const controls =
    db.director && (pending || activeLeave(r) || (r.group !== 'leave' && r.status === 'Odobreno'))
      ? btn(
          'decision',
          pending ? 'Odluči' : activeLeave(r) ? 'Poništi odsutnost' : 'Potvrdi isporuku',
          'btn subtle',
          r.id,
        )
      : ''
  const remove =
    showActions && (db.director || (r.author === db.me.id && !r.assignedBy))
      ? btn('removeRequest', icon('Trash2', 16) + ' Obriši', 'btn danger', r.id)
      : ''
  return `<article class="request"><div class="between"><strong>${esc(title)}</strong><span class="tag ${pending ? 'warn' : ''}">${r.status}</span></div><small>${esc(author(db, r.author).name)} · ${fmt(r.day)}${r.assignedBy ? ' · Upisala uprava' : ''}</small>${body}${showActions && (remove || controls) ? '<div class="request-controls">' + controls + remove + '</div>' : ''}</article>`
}
export function requests(db, ui) {
  const admin = db.me.role === 'admin'
  const group = ui.group
  const rows = db.requests.filter((r) => r.group === group)
  const menu = { ...labels }
  if (!db.director) delete menu.material
  const pending = rows.filter((r) => r.status === 'Na čekanju')
  const history = rows.filter((r) => r.status !== 'Na čekanju')
  const cards = (list) => list.map((r) => requestCard(db, r)).join('')
  return `<div class="heading"><h1>${db.director ? 'Zahtjevi' : 'Moji zahtjevi'}</h1>
 ${db.director && group === 'leave' ? make('assignLeave', 'Upiši odsutnost') : admin || group === 'material' ? '' : make('request', group === 'leave' ? 'Nova odsutnost' : 'Zatraži opremu', group)}</div>
 <div class="panel">${tabs('group', menu, group)}<div class="inset">
 ${cards(pending)}${cards(history)}${rows.length ? '' : empty('Nema zahtjeva za ovu kategoriju.')}
 </div></div>`
}

export function materialRow() {
  return `<div class="material-row">${input('Materijal', 'item', '', 'text', 'required maxlength="100" placeholder="Npr. kabel 3 × 2,5"')}<div class="amount-row">${input('Količina', 'amount', '', 'text', 'required inputmode="decimal" placeholder="npr. 2,5"')}${select('Jedinica', 'unit', options(units), 'kom')}${ib('dropRow', 'Trash2', 'Ukloni stavku')}</div></div>`
}
export function requestEditor(db, ui, action, id) {
  if (action === 'order')
    return [
      'Nova narudžba',
      form(
        'order',
        hidden('site', id) +
          `<p class="muted">${esc(site(db, id).name)}</p><div id="orderRows">${materialRow()}</div>${btn('row', icon('Plus') + ' Dodaj stavku', 'btn subtle')}`,
        'Pošalji direktoru',
      ),
    ]
  if (action === 'assignLeave' && db.director) {
    const fromSite = ui.page === 'sites'
    const date = fromSite ? ui.day : db.today
    const siteId = fromSite
      ? db.sites.find((s) => !s.closed && s.id === ui.siteId)?.id || db.sites.find((s) => !s.closed)?.id
      : ''
    const crew = new Set(db.shifts.filter((r) => r.day === date && r.site === siteId).map((r) => r.person))
    const list = [...db.people].sort(
      (a, b) => Number(crew.has(b.id)) - Number(crew.has(a.id)) || a.name.localeCompare(b.name, 'hr'),
    )
    return [
      'Upiši odsutnost',
      form(
        action,
        (siteId ? hidden('site', siteId) : '') +
          select(
            'Zaposlenik',
            'person',
            [['', 'Odaberi zaposlenika'], ...list.map((p) => [p.id, p.name])],
            id,
          ) +
          select('Razlog', 'kind', options(officeLeaveTypes)) +
          `<div class="pair">${input('Od', 'from', date, 'date')}${input('Do', 'to', date, 'date')}</div>` +
          '<small id="absenceHint">Za jedan dan odaberi isti datum. Odsutnost se odmah prikazuje u rasporedu i šihtarici. Prethodno upisani sati ostaju sačuvani i izuzimaju se iz zbroja.</small>',
        'Spremi odsutnost',
      ),
    ]
  }
  if (action === 'request') {
    const leave = id === 'leave'
    const fields = leave
      ? `<div class="pair">${input('Od', 'from', db.today, 'date')}${input('Do', 'to', db.today, 'date')}</div><small id="leaveHint">Zahtjev se šalje direktoru na odobrenje.</small>`
      : area('Što trebaš? Upiši naziv, veličinu i količinu.', 'description', '', 500)
    return [
      leave ? 'Nova odsutnost' : 'Zatraži opremu',
      form(
        action,
        select(
          leave ? 'Vrsta odsutnosti' : 'Vrsta opreme',
          'kind',
          options(leave ? leaveTypes : equipmentTypes),
        ) + fields,
        'Pošalji direktoru',
      ),
    ]
  }
  if (action === 'decision') {
    const r = find(db.requests, id)
    const statuses =
      r.status === 'Na čekanju' ? ['Odobreno', 'Odbijeno'] : activeLeave(r) ? ['Poništeno'] : ['Isporučeno']
    return [
      activeLeave(r) ? 'Poništi odsutnost' : 'Odluka o zahtjevu',
      form(action, requestCard(db, r, false) + select('Status', 'status', options(statuses)), 'Potvrdi', id),
    ]
  }
}
