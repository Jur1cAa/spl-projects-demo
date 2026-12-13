import { add } from './calendar.js'
import { esc, icon, btn, ib, fmt, input, form, find, hidden, panel } from './ui.js'

export function vehicleInfo(db, v) {
  const entries = [...(v.info || [])].sort(
    (a, b) =>
      Number(a.done) - Number(b.done) ||
      (a.due || '9999').localeCompare(b.due || '9999') ||
      a.at.localeCompare(b.at),
  )
  const editable = db.director || (db.lead && v.driver === db.me.id)
  const rows = entries
    .map((item) => {
      const due = item.due
      const late = due && due < db.today
      const soon = due && due <= add(db.today, 14)
      const status = item.done
        ? 'Obavljeno'
        : late
          ? 'Rok je prošao'
          : due === db.today
            ? 'Danas'
            : soon
              ? 'Uskoro'
              : ''
      const tag = status
        ? `<span class="tag ${item.done ? '' : late ? 'overdue' : 'warn'}">${status}</span>`
        : ''
      const when = due
        ? `<small>${icon('CalendarDays', 16)} ${fmt(due)}${item.at ? ' · ' + item.at : ''}</small>`
        : ''
      return `<article class="vehicle-entry"><div class="between"><strong>${esc(item.name)}</strong>${tag}</div>${when}
    ${item.note ? `<p>${esc(item.note)}</p>` : ''}
    ${editable ? `<div class="controls">${btn('toggleVehicleInfo', icon(item.done ? 'CalendarClock' : 'Check', 16) + (item.done ? ' Ponovno otvori' : ' Označi obavljeno'), 'btn subtle', item.id)}${ib('vehicleInfo', 'Pencil', 'Uredi ' + item.name, item.id)}${ib('removeVehicleInfo', 'Trash2', 'Ukloni ' + item.name, item.id)}</div>` : ''}</article>`
    })
    .join('')
  return panel(
    'Rokovi i napomene',
    `<div class="inset">${rows || '<small>Dodaj termin za gume, pregled vatrogasnog aparata ili drugu napomenu.</small>'}</div>`,
    editable ? btn('vehicleInfo', icon('Plus', 17) + ' Dodaj', 'btn subtle') : icon('CalendarClock'),
  )
}

export function vehicleInfoEditor(db, ui, action, id) {
  const v = find(db.vehicles, ui.vehicleId) || db.vehicles[0]
  const item = find(v.info || [], id)
  const ref = hidden('vehicle', v.id)
  if (action === 'removeVehicleInfo')
    return [
      'Ukloni stavku',
      form(action, ref + `<p>Ukloniti „${esc(item.name)}” za vozilo ${esc(v.plate)}?</p>`, 'Ukloni', id),
    ]
  const presets = ['Zamjena guma', 'Pregled vatrogasnog aparata']
  const fields =
    ref +
    `<p class="muted">${esc(v.model)} · ${esc(v.plate)}</p>` +
    input(
      'Naziv',
      'name',
      item?.name,
      'text',
      'required maxlength="100" placeholder="Upiši naziv ili odaberi primjer"',
    ) +
    (item
      ? ''
      : `<div class="presets">${presets.map((label) => btn('infoPreset', label, '', label)).join('')}</div>`) +
    `<div class="pair">${input('Datum ili rok', 'due', item?.due, 'date', 'min="1900-01-01" max="2099-12-31"')}${input('Vrijeme', 'at', item?.at, 'time', '')}</div>
 <label>Napomena<textarea rows="3" name="note" maxlength="500" placeholder="Npr. gdje i kada treba ostaviti vozilo">${esc(item?.note)}</textarea></label>
 <small>Uz naziv upiši datum, napomenu ili oboje.</small>`
  return [item ? 'Uredi stavku' : 'Dodaj rok ili napomenu', form(action, fields, 'Spremi', id)]
}
