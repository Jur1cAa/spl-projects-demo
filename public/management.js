import { staffHours } from './staff-hours.js'
import { vehicleInfo, vehicleInfoEditor } from './vehicle-info.js'
import { add } from './calendar.js'
import {
  icon,
  esc,
  btn,
  ib,
  fmt,
  find,
  person,
  avatar,
  empty,
  detail,
  input,
  select,
  area,
  form,
  choices,
  panel,
  roles,
} from './ui.js'
const edit = (action, id) => btn(action, icon('Pencil', 16) + ' Uredi', 'btn subtle', id)
const create = (action, label, id) => btn(action, icon('Plus', 17) + ' ' + label, 'btn primary', id)
const managers = (db) => choices(db.people.filter((p) => p.role !== 'worker'))
const selectItem = (label, action, list, selected) =>
  list.length < 2
    ? ''
    : `<div class="select-item" data-pick="${action}">${select(label, 'pick', list, selected)}</div>`

const statuses = ['Prijavljeno', 'Na servisu', 'Riješeno']
export function vehicles(db, ui) {
  const v = find(db.vehicles, ui.vehicleId) || db.vehicles[0]
  const top = `<div class="heading"><h1>${db.director ? 'Vozila' : 'Moje vozilo'}</h1>${db.director ? create('vehicle', 'Novo vozilo') : ''}</div>`
  if (!v) return top + empty('Nema zaduženog vozila.')
  const faults = db.faults.filter((f) => f.vehicle === v.id)
  const due = v.service <= db.today || v.km >= v.nextKm
  const soon = v.service <= add(db.today, 14) || v.nextKm - v.km <= 1000
  const tag = due ? 'Servis je dospio' : soon ? 'Uskoro' : 'Planirano'
  const service = `<div class="inset"><div class="service ${due || soon ? 'warn' : ''}">${icon('Wrench', 22)}<div><strong>${fmt(v.service)}</strong><small>${v.nextKm.toLocaleString('hr-HR')} km</small></div><b>${tag}</b></div>
    ${detail('Kilometraža', v.km.toLocaleString('hr-HR') + ' km')}${detail('Registracija vrijedi do', fmt(v.registration))}
    ${detail('Godište', v.year)}${detail('Zaduženje', person(db, v.driver).name)}</div>`
  const reports = faults
    .map(
      (
        f,
      ) => `<article><div class="between"><b>${esc(person(db, f.author).name)}</b><span class="tag ${f.status === 'Riješeno' ? '' : 'warn'}">${f.status}</span></div>
    <small>${fmt(f.day)}</small><p class="note">${esc(f.description)}</p>${db.director ? btn('status', 'Promijeni status', 'btn subtle', f.id) : ''}</article>`,
    )
    .join('')
  return (
    top +
    selectItem(
      'Vozilo',
      'vehicleId',
      db.vehicles.map((v) => [v.id, v.plate + ' · ' + v.model]),
      v.id,
    ) +
    `
    <div class="columns vehicle">
    <div class="vehicle-stack"><div class="panel"><div class="vehicle-name"><span class="symbol">${icon('Truck', 31)}</span><div class="flex"><h2>${esc(v.model)}</h2><small>${esc(v.plate)}</small></div>${db.director ? edit('vehicle', v.id) : ''}</div>
    <div class="panel-head"><h2>Sljedeći servis</h2></div>${service}</div>${vehicleInfo(db, v)}</div>
    ${panel('Kvarovi', `<div class="inset">${reports || empty('Nema prijavljenih kvarova.')}</div>`, btn('report', icon('TriangleAlert', 17) + ' Prijavi kvar', 'btn primary', v.id))}
    </div>`
  )
}

export function personnel(db, ui = {}) {
  if (!db.director) return ''
  const report = ui.staffTab === 'report'
  const head = `<div class="heading"><h1>Zaposlenici</h1>${report ? '' : create('person', 'Dodaj zaposlenika')}</div>
  <div class="hr-switch">${btn('staffTab', icon('UsersRound', 17) + ' Imenik', 'btn ' + (report ? '' : 'active'), 'list')}${btn('staffTab', icon('Clock3', 17) + ' Izvještaj sati', 'btn ' + (report ? 'active' : ''), 'report')}</div>`
  if (report) return head + staffHours(db, ui)

  return (
    head +
    `
   <div class="panel inset"><p class="muted access-hint">Za postavljanje privremene lozinke odaberi ključ uz zaposlenika.</p>${db.people
     .map(
       (p) => `<div class="person">${avatar(p)}
   <div class="flex"><strong>${esc(p.name)}</strong><small>${esc(p.job)}${db.accounts.includes(p.id) ? '' : ' · Bez prijave'}</small></div>
   <span class="muted">${roles[p.role]}</span>${p.id !== db.me.id && (db.me.role === 'admin' || p.role !== 'director') ? ib('access', 'KeyRound', 'Pristup za ' + p.name, p.id) : ''}${ib('person', 'Pencil', 'Uredi djelatnika ' + p.name, p.id)}</div>`,
     )
     .join('')}</div>`
  )
}

export function editor(db, ui, action, id) {
  switch (action) {
    case 'vehicleInfo':
    case 'removeVehicleInfo':
      return vehicleInfoEditor(db, ui, action, id)
    case 'report':
      return [
        'Prijavi kvar',
        form(
          'report',
          `<h3>${esc(find(db.vehicles, id).model)}</h3><p class="muted">${esc(find(db.vehicles, id).plate)}</p>
      <input type="hidden" name="vehicle" value="${id}">${area('Opiši kvar', 'description')}`,
          'Pošalji prijavu',
        ),
      ]
    case 'status':
      return [
        'Status kvara',
        form(
          'status',
          select(
            'Status',
            'status',
            statuses.map((s) => [s, s]),
            find(db.faults, id).status,
          ),
          'Spremi',
          id,
        ),
      ]
    case 'vehicle': {
      if (!managers(db).length)
        return ['Novo vozilo', '<p>Prvo dodaj voditelja ili direktora u modulu Zaposlenici.</p>']
      const v = find(db.vehicles, id) || {}
      return [
        id ? 'Uredi vozilo' : 'Novo vozilo',
        form(
          'vehicle',
          input('Marka i model', 'model', v.model) +
            `<div class="pair">${input('Registracija', 'plate', v.plate)}${input('Godište', 'year', v.year, 'number')}</div>` +
            select('Zaduženje', 'driver', managers(db), v.driver) +
            input('Registracija vrijedi do', 'registration', v.registration, 'date') +
            input('Kilometraža', 'km', v.km, 'number') +
            input('Sljedeći servis (km)', 'nextKm', v.nextKm, 'number') +
            input('Datum servisa', 'service', v.service, 'date'),
          'Spremi',
          id,
        ),
      ]
    }
    case 'access': {
      const p = person(db, id)
      return [
        'Pristup portalu',
        form(
          action,
          `<h3>${esc(p.name)}</h3><p class="muted">Prijava putem ${esc(p.email)}</p>
      <p class="note">${db.accounts.includes(p.id) ? 'Nova lozinka odjavljuje sve postojeće sesije. ' : ''}Pri prvoj prijavi zaposlenik mora promijeniti lozinku.</p>` +
            input(
              'Privremena lozinka',
              'password',
              '',
              'password',
              'required autocomplete="new-password" minlength="10" maxlength="128"',
            ),
          'Postavi lozinku',
          id,
        ) + (db.accounts.includes(p.id) ? btn('disableAccount', 'Onemogući pristup', 'btn danger', id) : ''),
      ]
    }
    case 'person': {
      const p = person(db, id) || {}
      return [
        id ? 'Uredi zaposlenika' : 'Dodaj zaposlenika',
        form(
          'person',
          input('Ime i prezime', 'name', p.name) +
            input('Radno mjesto', 'job', p.job) +
            select('Uloga', 'role', Object.entries(roles), p.role) +
            input('Službeni telefon', 'phone', p.phone, 'tel') +
            input('Službena e-pošta', 'email', p.email, 'email'),
          'Spremi',
          id,
        ),
      ]
    }
  }
}

export function confirmDisable(db, id) {
  return form(
    'disable',
    `<p>Odjaviti korisnika ${esc(person(db, id).name)} i onemogućiti pristup dok mu se ne dodijeli nova lozinka?</p>`,
    'Onemogući',
    id,
  )
}
