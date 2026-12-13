import { date, duration, add } from './calendar.js'

export const $ = (sel) => document.querySelector(sel)
export const esc = (s = '') =>
  String(s).replace(
    /[&<>"']/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch],
  )
export const icon = (name, size = 19) =>
  `<svg aria-hidden="true" width="${size}" height="${size}" class="icon"><use href="/icons.svg#${name}"/></svg>`
export const btn = (act, label, cls = 'btn', val = '', title = '') =>
  `<button type="button" class="${cls}" data-do="${act}" data-val="${esc(val)}" ${title ? `aria-label="${esc(title)}" title="${esc(title)}"` : ''}>${label}</button>`
export const ib = (act, glyph, title, val = '') => btn(act, icon(glyph), 'square', val, title)
export const roles = { worker: 'Radnik', lead: 'Voditelj', director: 'Direktor' }
export const cap = (s) => s[0].toUpperCase() + s.slice(1)
export const fmt = (d, pattern = { day: 'numeric', month: 'long', year: 'numeric' }) =>
  date(d).toLocaleDateString('hr-HR', { ...pattern, timeZone: 'UTC' })
export const short = (d) => fmt(d, { day: 'numeric', month: 'numeric' })
export const weekday = (d) => cap(fmt(d, { weekday: 'long' }))
export const period = (first) => {
  const end = add(first, 6)
  return (
    (first.slice(0, 7) === end.slice(0, 7) ? Number(first.slice(-2)) + '.' : short(first)) +
    ' – ' +
    short(end)
  )
}
export const hours = (mins) =>
  mins === null
    ? '—'
    : (mins < 60 && mins > 0 ? '' : Math.floor(mins / 60) + ' h') +
      (mins % 60 ? ' ' + (mins % 60) + ' min' : '')
export const total = (list, plan = false) =>
  list.reduce((sum, s) => sum + (plan ? (s.planned ?? duration(s)) : s.worked || 0), 0)
export const time = (s) => s.start + ' – ' + s.end
export const find = (list, id) => list.find((x) => x.id === id)
export const person = (db, id) => find(db.people, id) || find(db.former || [], id)
export const site = (db, id) => find(db.sites, id)
export const myShifts = (db) =>
  db.shifts.filter((s) => s.person === db.me.id).sort((a, b) => a.day.localeCompare(b.day))
export const avatar = (p) =>
  `<span aria-hidden="true" class="avatar shade${p.name.charCodeAt(0) % 4}">${esc(
    p.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((s) => s[0])
      .join(''),
  )}</span>`
export const map = (s) =>
  `<a class="btn outline" href="https://www.google.com/maps/dir/?api=1&amp;destination=${encodeURIComponent(s.address)}" target="_blank" rel="noopener noreferrer">${icon('Navigation', 17)} Upute</a>`
export const phone = (p) =>
  !p?.phone
    ? ''
    : `<a class="call" href="tel:${esc(p.phone.replace(/[^+0-9]/g, ''))}" aria-label="Nazovi ${esc(p.name)}">${icon('Phone', 18)}</a>`
export const contact = (p, detail = false) =>
  !p
    ? '<p class="muted">Voditelj nije dodijeljen.</p>'
    : p.former
      ? `<div class="person">${avatar(p)}<div><strong>${esc(p.name)}</strong><small>Bivši zaposlenik</small></div></div>`
      : `<div class="person">${avatar(p)}<div class="flex"><strong>${esc(p.name)}</strong><small>${esc(detail ? p.job : p.phone)}</small>
${detail ? `<a href="tel:${esc(p.phone.replace(/[^+0-9]/g, ''))}">${esc(p.phone)}</a>${p.email ? `<a href="mailto:${esc(p.email)}">${esc(p.email)}</a>` : ''}` : ''}</div>${phone(p)}</div>`
export const empty = (text) => `<p class="placeholder">${text}</p>`
export const detail = (name, value) =>
  `<div class="line"><span>${name}</span><strong>${esc(value)}</strong></div>`
export const arrows = (key, label, unit) =>
  `<div class="arrows">${ib(key, 'ChevronLeft', 'Prethodni ' + unit, '-1')}<strong>${label}</strong>${ib(key, 'ChevronRight', 'Sljedeći ' + unit, '1')}</div>`
export const input = (label, name, value = '', type = 'text', extra = 'required') =>
  `<label>${label}<input name="${name}" type="${type}" value="${esc(value)}" ${extra}></label>`
export const area = (label, name, value = '', max = 1000) =>
  `<label>${label}<textarea name="${name}" required maxlength="${max}" rows="4">${esc(value)}</textarea></label>`
export const select = (label, name, options, val) =>
  `<label>${label}<select name="${name}" required>${options.map(([id, text]) => `<option value="${esc(id)}" ${val === id ? 'selected' : ''}>${esc(text)}</option>`).join('')}</select></label>`
export const form = (action, fields, label = 'Spremi', id = '') =>
  `<form data-action="${action}"><input type="hidden" name="id" value="${esc(id)}">${fields}<p class="error" role="alert"></p><div class="actions">${btn('close', 'Odustani', 'btn subtle')}<button class="btn primary" type="submit">${label}</button></div></form>`
export const choices = (list) => list.map((p) => [p.id, p.name])
export const tabs = (act, options, active) =>
  `<div class="tabs">${Object.entries(options)
    .map(([key, title]) => btn(act, title, active === key ? 'on' : '', key))
    .join('')}</div>`
export const panel = (title, body, extra = '') =>
  `<section class="panel"><div class="panel-head"><h2>${title}</h2>${extra}</div>${body}</section>`

export const roleName = (p) => (p.role === 'admin' ? 'Upravljanje portalom' : roles[p.role])
export const author = (db, uid) => person(db, uid) || { id: 'admin', name: 'Administrator' }
export const make = (action, label, val = '') =>
  btn(action, icon('Plus', 17) + ' ' + label, 'btn primary', val)
export const stamp = (d) =>
  new Date(d).toLocaleString('hr-HR', {
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Europe/Zagreb',
  })
export const hidden = (key, val) => `<input type="hidden" name="${key}" value="${esc(val)}">`
