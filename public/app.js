import { install, installButton, downloadPanel } from './install.js'
import { vtrRow, vtrMinutes } from './vtr.js'
import { periodBounds, exportHours, printHours } from './staff-hours.js'
import { mountFinance } from './fin-ui.js'
import { canRetry, workedMinutes } from './edits.js'
import { monday, add, date } from './calendar.js'
import { $, esc, icon, btn, ib, avatar, contact, empty, find, roleName, site, person } from './ui.js'
import { schedule, hourPage, details } from './schedule.js'
import { vehicles, personnel, editor, confirmDisable } from './management.js'
import { diaryPage, diaryEditor, diaryRow, removeEditor } from './diary.js'
import { workSites, analytics, siteEditor, currentSite } from './sites.js'
import { requests, requestEditor, materialRow } from './requests.js'
import { entry, logo, profile, passwordDialog, notices, registerPush } from './account.js'

let db,
  ui,
  busy = false,
  timer,
  dialog = '',
  syncing = false
const modal = $('#modal')
const drafts = new Map()
const defaults = () => ({
  page: db.director ? 'sites' : 'schedule',
  week: monday(db.today),
  month: db.today.slice(0, 7) + '-01',
  day: db.today,
  vehicleId: '',
  siteId: '',
  siteTab: 'agenda',
  archive: false,
  statsMonth: '',
  group: 'leave',
})
async function read(res) {
  const result = await res.json()
  if (!res.ok) {
    if (res.status === 401 && (db?.me || db?.temporary)) location.reload()
    throw Object.assign(new Error(result.error || 'Pokušaj ponovno.'), { status: res.status })
  }
  return result
}
async function request(data, snapshot = db) {
  return read(
    await fetch(
      '/api',
      data
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              ...data,
              revision: snapshot?.revision,
              actor: snapshot?.me?.id || snapshot?.temporaryId,
            }),
          }
        : {},
    ),
  )
}
async function commit(data) {
  try {
    return await request(data)
  } catch (error) {
    if (error.status !== 409 || !db?.me) throw error
    const fresh = await request()
    if (fresh.me?.id !== db.me.id) {
      location.reload()
      throw error
    }
    if (!canRetry(db, fresh, data)) throw error
    return request(data, fresh)
  }
}
function toast(text) {
  clearTimeout(timer)
  $('#toast').textContent = text
  timer = setTimeout(() => ($('#toast').textContent = ''), 3500)
}
function render() {
  if (!db.me) {
    modal.close()
    $('#app').innerHTML = entry(db.temporary, installButton())
    document.title = 'SPL Projects · Prijava'
    return
  }
  const expanded = [...document.querySelectorAll('details.stat[open]')].map((el) => el.dataset.id)
  const oldFin = $('#fin')
  const pages = {
    finance: ['Financije', 'FileText', () => '<div id="fin"></div>'],
    schedule: ['Raspored', 'CalendarDays', schedule],
    diary: ['Dnevnik', 'NotebookPen', diaryPage],
    hours: ['Moji sati', 'Clock3', hourPage],
    sites: ['Gradilišta', 'HardHat', workSites],
    vehicles: [db.director ? 'Vozila' : 'Vozilo', 'Truck', vehicles],
    requests: ['Zahtjevi', 'ClipboardList', requests],
    staff: ['Zaposlenici', 'UsersRound', personnel],
    stats: ['Analitika', 'ChartColumnBig', analytics],
  }
  const items = db.director
    ? ['sites', 'vehicles', 'requests', 'staff', 'stats']
    : db.lead
      ? ['schedule', 'hours', 'sites', 'vehicles', 'requests']
      : ['schedule', 'hours', 'requests']
  if (db.financeAccess) items.push('finance')
  if (
    !(ui.page === 'diary' && (db.director || db.lead)) &&
    !items.includes(ui.page) &&
    !(db.me.role === 'director' && ['hours', 'schedule'].includes(ui.page))
  )
    ui.page = items[0]
  const nav = items
    .map((id) => btn('nav', icon(pages[id][1], 20) + pages[id][0], ui.page === id ? 'active' : '', id))
    .join('')
  const unread = db.alerts.filter((a) => !a.read).length
  const bell = icon('Bell', 20) + (unread ? `<span class="badge">${unread > 99 ? '99+' : unread}</span>` : '')
  document.title = 'SPL Projects · ' + pages[ui.page][0]
  $('#app').innerHTML = `<header><div class="wrap bar">
    ${btn('nav', logo, 'brand', items[0])}
    <nav aria-label="Glavni izbornik">${nav}</nav>
    <div class="tools">${btn('contacts', icon('UsersRound', 21), 'directory', '', 'Kontakti zaposlenika')}
    ${btn('bell', bell, 'directory bell', '', 'Obavijesti' + (unread ? ' (' + unread + ')' : ''))}
    ${btn('accounts', `${avatar(db.me)}<span class="who"><b>${esc(db.me.name)}</b><small>${db.me.role === 'admin' ? 'Upravljanje portalom' : roleName(db.me)}</small></span>${icon('ChevronDown', 16)}`, 'profile', '', 'Moj račun')}</div>
    </div></header>
    ${db.acting ? `<div class="acting">Pregled · ${esc(db.me.name)} ${btn('preview', 'Vrati se na admin', '', 'admin')}</div>` : ''}
    <main class="wrap">${pages[ui.page][2](db, ui)}</main>
    <footer class="wrap"><small>SPL Projects d.o.o.${db.sample ? ' · Ogledni podaci' : ''}</small>
    ${db.preview && !db.acting ? btn('accounts', 'Isprobaj uloge', 'demo') : ''}
    ${db.download ? `<a href="/spl-portal.zip" download>${icon('Download', 16)} Preuzmi kod</a>` : ''}</footer>`
  if (new URLSearchParams(location.search).has('preuzmi')) {
    history.replaceState(null, '', '/')
    if (db.download) openDialog('Preuzimanje portala', downloadPanel())
    else toast('Za preuzimanje se prijavi kao direktor ili administrator.')
  }
  $('nav .active')?.setAttribute('aria-current', 'page')
  if ($('#fin')) mountFinance($('#fin'), db, oldFin, toast)
  for (const item of document.querySelectorAll('details.stat')) item.open = expanded.includes(item.dataset.id)
  const note = $('.compose')
  for (const id of drafts.keys()) if (!db.managed.includes(id)) drafts.delete(id)
  if (note) note.elements.text.value = drafts.get(note.elements.site.value) || ''
}
function openDialog(title, body, key = '') {
  dialog = key
  modal.innerHTML = `<div class="dialog-head"><h2 id="modal-heading">${title}</h2>${ib('close', 'X', 'Zatvori')}</div><div class="dialog-body">${body}</div>`
  if (!modal.open) modal.showModal()
  modal.scrollTop = 0
}
function directory(filter = '') {
  const clean = (s) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .replace(/đ/g, 'd')
      .replace(/[\s()+/\-]/g, '')
  const rows = db.people
    .filter(
      (p) => p.id !== db.me.id && clean([p.name, p.job, p.phone, p.email].join(' ')).includes(clean(filter)),
    )
    .sort((a, b) => a.name.localeCompare(b.name, 'hr'))
  $('#contacts').innerHTML =
    rows.map((p) => contact(p, true)).join('') || empty('Nema odgovarajućih kontakata.')
}
function showBell() {
  openDialog('Obavijesti', notices(db), 'bell')
}
function target(a) {
  if (a.page === 'profile') return openDialog('Moj račun', profile(db, installButton()))
  ui.page = a.page
  if (a.site) {
    ui.siteId = a.site
    ui.siteTab = a.tab || 'info'
    ui.archive = !!site(db, a.site)?.closed
  }
  if (a.vehicle) ui.vehicleId = a.vehicle
  if (a.group) ui.group = a.group
  if (a.day) {
    ui.week = monday(a.day)
    if (a.page === 'schedule') ui.month = a.day.slice(0, 7) + '-01'
    ui.day = a.day
  }
  window.scrollTo(0, 0)
}
async function upload(data, form) {
  const files = [...form.elements.files.files]
  const sent = (form.sent ??= new Set())
  const key = (f) => JSON.stringify([f.name, f.lastModified, f.size])
  let uploaded = 0
  form.elements.files.disabled = true
  try {
    for (let i = 0; i < files.length; i++) {
      const file = files[i]
      if (sent.has(key(file))) continue
      $('#uploadStatus').textContent = `Prijenos ${i + 1} od ${files.length} · ${file.name}`
      if (file.size > 20 * 1024 * 1024) throw new Error('Najveća veličina pojedine datoteke je 20 MB.')
      db = await read(
        await fetch('/upload', {
          method: 'POST',
          headers: {
            'X-Site': data.site,
            'X-Kind': data.kind,
            'X-Actor': db.me.id,
            'X-Filename': encodeURIComponent(file.name),
          },
          body: file,
        }),
      )
      sent.add(key(file))
      uploaded++
    }
    return db
  } catch (e) {
    if (uploaded) render()
    if (sent.size)
      $('#uploadStatus').textContent =
        'Već preneseno datoteka · ' + sent.size + '. Odaberi preostale datoteke.'
    throw e
  } finally {
    form.elements.files.disabled = false
  }
}
async function save(data, form = null, jump = null) {
  if (busy) return
  busy = true
  const submit = form?.querySelector('[type=submit]')
  if (submit) submit.disabled = true
  const a = data.action
  try {
    if (a === 'vtr' && data.state === 'done') data.worked = vtrMinutes(data.actual)
    if (['assignDay', 'guest', 'priorHours', 'shift', 'assignedHours', 'guestHours'].includes(a))
      data.worked = workedMinutes(data.actual)
    if (a === 'password' && data.password !== data.repeat) throw new Error('Lozinke se ne podudaraju.')
    if (a === 'testPush') {
      await request(data)
      modal.close()
      toast('Push usluga prihvatila je testnu obavijest.')
      return
    }
    db =
      a === 'upload'
        ? await upload(data, form)
        : a === 'subscribe'
          ? await registerPush(db, request)
          : await commit(data)
    if (a === 'retire') ui.reportPerson = ''
    if (a === 'vtr') ui.vtrFilter = 'all'
    if (a === 'note') drafts.delete(data.site)
    if (a === 'assignLeave' && ui.page === 'sites') ui.day = data.from
    if (a === 'request' && data.kind === 'Bolovanje') {
      ui.month = data.from.slice(0, 7) + '-01'
      ui.week = monday(data.from)
    }
    if (['login', 'preview', 'logout', 'password'].includes(a)) drafts.clear()
    if (db.me && ['login', 'password', 'preview'].includes(a)) ui = defaults()
    if (a === 'site' && !data.id) {
      ui.siteId = db.sites.at(-1).id
      ui.archive = false
      ui.siteTab = 'info'
    }
    if (a === 'person' && !data.id) ui.page = 'staff'
    if (a === 'vehicle' && !data.id) ui.vehicleId = db.vehicles.at(-1).id
    if (a === 'complete') {
      ui.archive = false
      ui.siteId = ''
      ui.siteTab = 'agenda'
    }
    modal.close()
    if (['preview', 'logout', 'login'].includes(a)) $('#toast').textContent = ''
    if (a === 'guestReply' && data.reply === 'accept') {
      ui.page = 'schedule'
      ui.week = monday(data.day)
    }
    if (jump) target(jump)
    render()
    if (db.me && ['login', 'password'].includes(a) && location.search.includes('obavijesti')) {
      history.replaceState(null, '', '/')
      return showBell()
    }
    if (a === 'person' && !data.id) {
      const added = db.people.at(-1)
      if (db.me.role === 'admin' || added.role !== 'director')
        return openDialog(...editor(db, ui, 'access', added.id))
    }
    if (['subscribe', 'read'].includes(a) && !jump) return showBell()
    if (['preview', 'login', 'password', 'logout'].includes(a)) window.scrollTo(0, 0)
    else if (!jump)
      toast(
        {
          assignLeave: 'Odsutnost je upisana u raspored.',
          report: 'Kvar je prijavljen.',
          retire: 'Zaposlenik je uklonjen. Odrađeni sati su sačuvani.',
          diary: 'Dnevni zapis je spremljen.',
          removeDiary: 'Zapis dnevnika je obrisan.',
          removeRequest: 'Zapis je obrisan.',
          removeNote: 'Bilješka je obrisana.',
          removeVtr: 'VTR je obrisan.',
          removeFault: 'Prijava je obrisana.',
          note: 'Bilješka je poslana.',
          removeShift: 'Zaposlenik je uklonjen iz rasporeda.',
          workday: 'Radno vrijeme je spremljeno za cijelu ekipu.',
          meeting: 'Okupljanje je spremljeno.',
          removeMeeting: 'Okupljanje je uklonjeno.',
          guest: 'Voditelj je dodan za odabrani datum.',
          assignDay: 'Spremljen je raspored za odabrani datum.',
          vtr: 'VTR je spremljen.',
          guestReply: data.reply === 'accept' ? 'Prihvatio si poziv.' : 'Poziv je odbijen.',
          cancelInvite: 'Poziv je povučen.',
          vehicleInfo: 'Informacije o vozilu su spremljene.',
          removeVehicleInfo: 'Stavka je uklonjena.',
          order: 'Narudžba je poslana direktoru.',
          request: data.kind === 'Bolovanje' ? 'Bolovanje je evidentirano.' : 'Zahtjev je poslan direktoru.',
          complete: 'Gradilište je premješteno u arhivu.',
          upload: 'Prijenos je završen.',
        }[a] || 'Promjene su spremljene.',
      )
  } catch (e) {
    const error = form?.querySelector('.error') || (modal.open && modal.querySelector('.error'))
    const message =
      e instanceof TypeError && /fetch/i.test(e.message)
        ? 'Veza je prekinuta. Provjeri je li promjena spremljena.'
        : e.message
    if (error) {
      error.textContent = message
      if (e.status === 409 && modal.open)
        error.insertAdjacentHTML('beforeend', btn('refreshConflict', 'Prikaži zadnje podatke', 'btn subtle'))
      error.scrollIntoView({ block: 'nearest' })
    } else {
      toast(message)
      if (e.status === 409) setTimeout(() => sync(true), 0)
    }
  } finally {
    busy = false
    if (submit) submit.disabled = false
  }
}

document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-do]')
  if (!button || busy) return
  const { do: act, val } = button.dataset
  if (!db.director && !db.lead && ['openDiary', 'diary', 'removeDiary', 'diaryDate'].includes(act)) return
  switch (act) {
    case 'reveal': {
      const field = $('.passfield input')
      field.type = field.type === 'password' ? 'text' : 'password'
      button.innerHTML = icon(field.type === 'password' ? 'Eye' : 'EyeOff')
      button.setAttribute('aria-label', field.type === 'password' ? 'Prikaži lozinku' : 'Sakrij lozinku')
      return
    }
    case 'refreshConflict':
      modal.close()
      return sync(true)
    case 'staffTab':
      if (!db.director) return
      ui.staffTab = val
      break
    case 'hoursExport':
      if (db.director) exportHours(db, ui)
      return
    case 'hoursPrint':
      if (db.director) printHours()
      return
    case 'hoursExpand': {
      const items = [...document.querySelectorAll('[data-person-hours]')]
      const open = items.some((x) => !x.open)
      items.forEach((el) => (el.open = open))
      ui.reportOpen = open ? items.map((el) => el.dataset.personHours) : []
      button.textContent = open ? 'Sažmi sve' : 'Proširi sve'
      return
    }
    case 'diaryDate':
      ui.day = val
      break
    case 'openDiary':
      ui.page = 'diary'
      ui.day = val
      modal.close()
      window.scrollTo(0, 0)
      break
    case 'diary':
      return openDialog(...diaryEditor(db, ui, val, ui.page === 'sites' ? currentSite(db, ui) : null))
    case 'addDiaryRow': {
      const items = $('#diaryRows')
      if (items.children.length >= 50) return toast('Možeš dodati do 50 stavki.')
      items.insertAdjacentHTML('beforeend', diaryRow(val))
      items.lastElementChild.querySelector('[name=item]').focus()
      return
    }
    case 'dropDiaryRow':
      button.closest('.diary-row').remove()
      return
    case 'nav':
      if (val === 'hours' && button.classList.contains('more')) {
        const focus = ui.week === monday(db.today) ? db.today : add(ui.week, 3)
        ui.month = focus.slice(0, 7) + '-01'
      }
      modal.close()
      ui.page = val
      window.scrollTo(0, 0)
      break
    case 'week':
      ui.week = add(ui.week, 7 * Number(val))
      break
    case 'day': {
      const nextDay = add(ui.day, Number(val))
      if (nextDay >= '1900-01-01' && nextDay <= '2099-12-31') ui.day = nextDay
      break
    }
    case 'month': {
      const d = date(ui.month)
      d.setUTCMonth(d.getUTCMonth() + Number(val))
      ui.month = d.toISOString().slice(0, 10)
      break
    }
    case 'now':
      ui.month = db.today.slice(0, 7) + '-01'
      ui.week = monday(db.today)
      break
    case 'siteTab':
      ui.vtrFilter = 'all'
      ui.siteTab = val
      break
    case 'archive':
      ui.archive = val === '1'
      ui.siteId = ''
      ui.siteTab = ui.archive ? 'info' : 'agenda'
      break
    case 'goSite':
      target({ page: 'sites', site: val })
      break
    case 'allTime':
      ui.statsMonth = ''
      break
    case 'group':
      ui.group = val
      break
    case 'vtrFilter':
      ui.vtrFilter = val
      break
    case 'addVtrRow':
      if ($('#vtrRows').children.length < 50) {
        $('#vtrRows').insertAdjacentHTML('beforeend', vtrRow())
        $('#vtrRows').lastElementChild.querySelector('input').focus()
      }
      return
    case 'dropVtrRow':
      button.closest('.vtr-row').remove()
      return
    case 'row':
      if ($('#orderRows').children.length < 50) $('#orderRows').insertAdjacentHTML('beforeend', materialRow())
      return
    case 'dropRow':
      if ($('#orderRows').children.length > 1) button.closest('.material-row').remove()
      return
    case 'install':
      return install(openDialog, toast)
    case 'downloadPanel':
      if (db.download) openDialog('Preuzimanje portala', downloadPanel())
      return
    case 'accounts':
      return openDialog('Moj račun', profile(db, installButton()))
    case 'disableAccount':
      return openDialog('Onemogući pristup', confirmDisable(db, val))
    case 'passwordDialog':
      return openDialog(...passwordDialog())
    case 'preview':
    case 'logout':
    case 'read':
    case 'subscribe':
    case 'testPush':
      return save({ action: act, id: val })
    case 'bell':
      return showBell()
    case 'notice': {
      const alert = find(db.alerts, val)
      if (alert?.invite) return openDialog(...siteEditor(db, ui, 'invite', alert.invite))
      return save({ action: 'read', id: val }, null, alert)
    }
    case 'close':
      return modal.close()
    case 'toggleVehicleInfo':
      return save({ action: act, id: val, vehicle: ui.vehicleId || db.vehicles[0].id })
    case 'infoPreset': {
      const field = modal.querySelector('[name=name]')
      field.value = val
      field.focus()
      return
    }
    case 'details':
      return openDialog('Detalji radnog dana', details(db, val))
    case 'contacts':
      openDialog(
        'Kontakti zaposlenika',
        `<div class="search">${icon('Search')}<input type="search" aria-label="Pretraži kontakte" placeholder="Ime, radno mjesto ili telefon"></div><div id="contacts"></div>`,
      )
      directory()
      $('.search input').addEventListener('input', (e) => directory(e.target.value))
      $('.search input').focus()
      return
    default: {
      const form =
        removeEditor(db, act, val) ||
        siteEditor(db, ui, act, val) ||
        requestEditor(db, ui, act, val) ||
        editor(db, ui, act, val)
      if (form) openDialog(...form)
      return
    }
  }
  render()
})

document.addEventListener(
  'toggle',
  (e) => {
    if (!e.target.matches?.('[data-person-hours]') || !e.target.isConnected || !db?.director) return
    const items = [...document.querySelectorAll('[data-person-hours]')]
    ui.reportOpen = items.filter((x) => x.open).map((x) => x.dataset.personHours)
    const expand = $('[data-do=hoursExpand]')
    if (expand) expand.textContent = items.every((x) => x.open) ? 'Sažmi sve' : 'Proširi sve'
  },
  true,
)
document.addEventListener('change', (e) => {
  const filter = e.target.dataset.hoursFilter
  if (filter && db.director) {
    const v = e.target.value
    if (!e.target.validity.valid) return render()
    if (filter === 'person') {
      ui.reportPerson = v
      ui.reportOpen = v ? [v] : []
    } else {
      let { from, to } = ui.reportFrom
        ? { from: ui.reportFrom, to: ui.reportTo }
        : periodBounds(db.today.slice(0, 7))
      if (filter === 'month') ({ from, to } = periodBounds(v))
      if (filter === 'from') {
        from = v
        if (from > to) to = from
      }
      if (filter === 'to') {
        to = v
        if (from > to) from = to
      }
      ui.reportFrom = from
      ui.reportTo = to
    }
    return render()
  }
  const field = e.target
  const form = field.form
  if (form) {
    if (form.dataset.action === 'vtr' && field.name === 'state') {
      const done = form.querySelector('[data-done]')
      done.hidden = field.value !== 'done'
      for (const el of done.querySelectorAll('input')) el.disabled = done.hidden
    }
    if (field.name === 'person' && form.querySelector('#moveHint')) {
      const busy = field.selectedOptions[0]?.textContent.endsWith(' · premjesti')
      const prior = (db.pastWork || []).some(
        (r) =>
          r.person === field.value &&
          r.site === form.elements.site.value &&
          r.day === form.elements.day.value,
      )
      const hint = form.querySelector('#moveHint')
      hint.hidden = !busy && !prior
      hint.textContent =
        (busy
          ? 'Spremanjem se osoba odmah premješta s drugog gradilišta za ovaj dan. Prethodno odrađeni sati ostaju tamo. '
          : '') + (prior ? 'Vratit će se sati prethodno upisani na ovom gradilištu.' : '')
      if (form.elements.actual) {
        form.elements.actual.disabled = prior
        form.elements.actual.value = ''
      }
      form.querySelector('[type=submit]').textContent = busy ? 'Premjesti za ovaj dan' : 'Dodaj za ovaj dan'
    }
    if (field.name === 'files') $('#uploadStatus').textContent = ''
    if (field.name === 'kind' && $('#leaveHint'))
      $('#leaveHint').textContent =
        field.value === 'Bolovanje'
          ? 'Bolovanje odmah ulazi u šihtaricu. Direktor dobiva obavijest.'
          : 'Zahtjev se šalje direktoru na odobrenje.'
    if (field.name === 'from' && form.elements.to) {
      const end = form.elements.to
      if (end.value < field.value || (form.dataset.action === 'assignLeave' && !end.dataset.chosen))
        end.value = field.value
      end.min = field.value
    }
    if (field.name === 'to' && form.dataset.action === 'assignLeave') field.dataset.chosen = '1'
    if (field.name === 'person' && form.elements.original?.value) {
      const orig = form.elements.original.value
      const hint = $('#swapInfo')
      const other = db.shifts.find((s) => s.person === field.value && s.day === ui.day)
      hint.hidden = orig === field.value
      hint.textContent = other
        ? 'Zamijenit će se upisani sati za oba zaposlenika.'
        : 'Zapis i sati prenose se na odabranog zaposlenika.'
    }
    return
  }
  const key = field.dataset.model || field.closest('[data-pick]')?.dataset.pick
  if (!key) return
  if (!field.validity.valid || (!field.value && key !== 'statsMonth')) {
    field.value = ui[key] || ''
    return
  }
  if (key === 'statsMonth' && field.value && !/^(19|20)\d\d-(0[1-9]|1[0-2])$/.test(field.value)) return
  ui[key] = field.value
  render()
})

document.addEventListener('input', (e) => {
  const field = e.target
  if (!field.matches('.compose textarea')) return
  const id = field.form.elements.site.value
  if (field.value) drafts.set(id, field.value)
  else drafts.delete(id)
})
document.addEventListener('submit', (e) => {
  e.preventDefault()
  const form = e.target
  const fields = new FormData(form)
  const data = Object.fromEntries(fields)
  data.action = form.dataset.action
  if (data.action === 'disable') {
    data.action = 'access'
    data.disable = true
  }
  if (data.action === 'shift') {
    data.swap = !!data.original && data.original !== data.person
  }
  if (data.action === 'site') {
    data.team = fields.getAll('team')
    data.others = fields.getAll('others')
  }
  if (data.action === 'diary') {
    if (data.site === 'offsite') data.site = ''
    const types = fields.getAll('rowType'),
      amounts = fields.getAll('amount'),
      units = fields.getAll('unit')
    data.rows = fields
      .getAll('item')
      .map((name, i) => ({ name, type: types[i], amount: amounts[i], unit: units[i] }))
  }
  if (['order', 'vtr'].includes(data.action))
    data.rows = fields
      .getAll('item')
      .map((name, i) => ({ name, amount: fields.getAll('amount')[i], unit: fields.getAll('unit')[i] }))
  save(data, form)
})
modal.addEventListener('close', () => {
  if (!modal.open) modal.replaceChildren()
})
modal.addEventListener('cancel', (e) => {
  if (busy) e.preventDefault()
})
modal.addEventListener('click', (e) => {
  if (busy) return
  const r = modal.getBoundingClientRect()
  if (
    e.target === modal &&
    (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom)
  )
    modal.close()
})

async function sync(force = false) {
  if (!db?.me || busy || syncing || (document.hidden && !force)) return
  syncing = true
  try {
    const prev = db
    const state = await read(await fetch('/sync'))
    if (busy || prev !== db) return
    if (state.uid !== db.me.id) return location.reload()
    if (
      !force &&
      state.revision === db.revision &&
      state.today === db.today &&
      state.unread === db.alerts.filter((a) => !a.read).length
    )
      return
    if (
      (modal.open && dialog !== 'bell') ||
      (!force && document.activeElement?.matches('.compose textarea, [data-model]'))
    )
      return
    const fresh = await request()
    if (
      busy ||
      prev !== db ||
      (modal.open && dialog !== 'bell') ||
      (!force && document.activeElement?.matches('.compose textarea, [data-model]'))
    )
      return
    if (!fresh.me || fresh.me.id !== db.me.id) return location.reload()
    if (ui.day === db.today) ui.day = fresh.today
    if (ui.week === monday(db.today)) ui.week = monday(fresh.today)
    if (ui.month === db.today.slice(0, 7) + '-01') ui.month = fresh.today.slice(0, 7) + '-01'
    db = fresh
    render()
    if (modal.open) {
      const offset = modal.scrollTop
      showBell()
      modal.scrollTop = offset
    }
  } catch {
  } finally {
    syncing = false
  }
}
try {
  db = await request()
  if (db.me) ui = defaults()
  render()
  if (db.me && location.search.includes('obavijesti')) {
    showBell()
    history.replaceState(null, '', '/')
  }
  setInterval(() => sync(), 4500)
  document.addEventListener('visibilitychange', () => sync())
  if ('serviceWorker' in navigator)
    navigator.serviceWorker.addEventListener('message', async (e) => {
      if (e.data === 'notices' && db.me && modal.open) {
        toast('Nova obavijest je dostupna pod zvoncem.')
        return
      }
      if (e.data === 'notices' && db.me && !modal.open) {
        await sync(true)
        showBell()
      }
    })
} catch (e) {
  $('#app').innerHTML = empty('Učitavanje nije uspjelo. <a href="/">Pokušaj ponovno</a>')
  console.error(e)
}
