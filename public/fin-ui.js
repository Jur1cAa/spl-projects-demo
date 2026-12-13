import { esc as e, icon } from './ui.js'
import { add, units } from './calendar.js'
import { pages, b, blank, find, search, docList, partners, catalog, settingsView } from './fin-views.js'
import { overview, records, recordForm, recordDetails, settle, confirmRemove } from './records.js'
import { row, docForm, showDoc, updatePaper, modalContent, collect } from './fin-forms.js'

const normalizeName = (v) =>
  String(v || '')
    .trim()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/đ/gi, 'd')
    .replace(/\s+/gu, ' ')
    .toLowerCase()
const views = { home: overview, records, docs: docList, partners, catalog, settings: settingsView }
const json = (data) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(data),
})
export function mountFinance(root, db, old, toast) {
  const actor = db.me.id
  const identity = actor + '|' + db.financeAccess
  if (old?.dataset.identity === identity) {
    const dialog = old.querySelector('dialog'),
      open = dialog?.open
    if (open) dialog.close()
    root.replaceWith(old)
    if (open) dialog.showModal()
    return
  }
  root.dataset.identity = identity
  root.innerHTML = `<section class="fmain">${blank('Učitavanje financija…')}</section><dialog aria-labelledby="fheading"></dialog><datalist id="finKpd"></datalist><datalist id="finUnits">${[...units, 'h', 'dan', 'paušal'].map((x) => '<option>' + x + '</option>').join('')}</datalist>`
  const $ = (s) => root.querySelector(s),
    stage = $('.fmain'),
    dialog = $('dialog')
  let f,
    locked = false,
    pendingOffer = null,
    kpdList
  const u = {
    tab: 'home',
    month: db.today.slice(0, 7),
    query: {},
    checked: [],
    archive: false,
    due: 'late',
    all: false,
  }
  const render = () => {
    const tabs = Object.entries(pages)
    stage.innerHTML = `<div class="ftitle"><h1>Financije</h1><span>${f.rights === 'read' ? 'Samo pregled · ' : ''}${db.sample ? 'Ogledni podaci · ' : ''}Evidencija bez slanja</span></div>
  <div class="ftabs">${tabs.map(([k, [t, ico]]) => b('tab', t, k, k === u.tab ? 'active' : '', ico)).join('')}</div>
  <label class="ftab-select">Odjeljak<select data-section>${tabs.map(([k, [t]]) => `<option value="${k}" ${k === u.tab ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
  ${views[u.tab](f, u)}`
    $('.ftabs .active').setAttribute('aria-current', 'page')
  }
  async function request(path = '', options, download = false) {
    const res = await fetch('/fin' + path, options)
    if (res.status === 401 || (res.status === 403 && path === '' && !options)) location.reload()
    if (!res.ok)
      throw Object.assign(Error((await res.json()).error || 'Neuspješan zahtjev.'), { status: res.status })
    return download ? res : res.json()
  }
  async function refresh() {
    const before = f
    const data = await request()
    if (before !== f) return
    if (
      !dialog.open &&
      (!f || data.revision !== f.revision || data.baseVersion !== f.baseVersion || data.today !== f.today)
    ) {
      f = data
      render()
    }
  }
  const error = (err) => {
    if (!f) {
      stage.innerHTML = blank(err.message) + b('reload', 'Pokušaj ponovno')
      return
    }
    if (!dialog.open) {
      toast(err.message)
      return
    }
    const msg = dialog.querySelector('.ferror')
    if (dialog.querySelector('[data-duplicate]') && err.message.startsWith('Isti partner'))
      dialog.querySelector('[data-duplicate]').hidden = false
    msg.innerHTML =
      e(err.message) + (err.status === 409 ? b('reload', 'Osvježi prikaz i zatvori obrazac') : '')
    msg.scrollIntoView({ block: 'nearest' })
  }
  refresh().catch(error)
  const poll = setInterval(() => {
    if (!root.isConnected) return clearInterval(poll)
    if (!locked && !document.hidden && !dialog.open && !root.querySelector('input:focus,select:focus'))
      refresh().catch(error)
  }, 12000)
  async function suggest(input) {
    kpdList ??= (await import('./kpd.js')).kpdFor
    const query = input.value.trim()
    $('#finKpd').innerHTML = Object.entries(kpdList(input.form.elements.date?.value || f.today))
      .filter(([k, v]) => search(query, k + ' ' + k.replaceAll('.', '') + ' ' + v))
      .slice(0, 50)
      .map(([k, v]) => `<option value="${e(k)}">${e(v)}</option>`)
      .join('')
  }
  function show([title, body, size = '']) {
    dialog.className = size
    dialog.innerHTML = `<div class="fhead fbar"><h2 id="fheading">${e(title)}</h2><button class="square" type="button" aria-label="Zatvori" data-f="close">${icon('X')}</button></div><div class="fbody">${body}${body.includes('class="ferror"') ? '' : '<div role="alert" class="ferror"></div>'}</div>`
    if (f.rights === 'read' && $('fieldset[disabled]')) $('button[type=submit]').remove()
    if (!dialog.open) dialog.showModal()
    else dialog.querySelector('.square').focus({ preventScroll: true })
    dialog.scrollTop = 0
    updatePaper(dialog, f)
  }
  const detail = (act, id) => show(modalContent(f, u, act, id))
  const open = (id) => {
    show(showDoc(f, id))
    $('.paper.custom')?.style.setProperty('--brand', find(f.docs, id).company.color)
  }
  function editor(params) {
    pendingOffer = null
    if (!f.partners.length)
      return show([
        'Dodaj klijenta',
        blank('Za prvi dokument upiši podatke klijenta.') +
          b('firstPartner', 'Dodaj klijenta', 'offer', 'primary'),
      ])
    show(docForm(f, params))
  }
  function tab(key) {
    if (key !== 'records') u.all = false
    u.tab = key
    u.query = {}
    u.checked = []
    render()
  }
  async function save(action, data, upload) {
    f = await request(
      upload ? '/upload' : '',
      upload || json({ ...data, version: f.revision, action, actor }),
    )
    dialog.close()
    const id = f.result.id
    if (action === 'record') {
      u.tab = 'records'
      u.month = data.date.slice(0, 7)
      u.all = false
      u.query = {}
      u.checked = []
    }
    render()
    toast(action.startsWith('remove') ? 'Obrisano' : 'Spremljeno')
    if (['draft', 'offer', 'issue', 'decision'].includes(action)) open(id)
    if (['email', 'approveMail'].includes(action)) detail('mailView', id)
    if (['pay', 'cancelPayment'].includes(action)) show(recordDetails(f, data.target))
    if (action === 'partner' && data.returnTo)
      editor({
        kind: 'offer',
        partner: id,
        base: pendingOffer || {},
        resume: !!pendingOffer,
        edit: !!pendingOffer?.id,
      })
    if (upload) {
      const [key, target] = data.id.split('|')
      if (key === 'doc') open(target)
      else if (key !== 'logo') detail(key + 'View', target)
    }
  }
  async function download(format, ids, month) {
    const res = await request('/export', json({ actor, action: 'export', format, ids, month }), true)
    const url = URL.createObjectURL(await res.blob()),
      link = document.createElement('a')
    link.href = url
    link.download = decodeURIComponent(res.headers.get('Content-Disposition').split("''")[1])
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 60000)
  }
  function addRow(item) {
    const list = $('.fitems')
    const first = list.firstElementChild
    if (
      item &&
      list.children.length === 1 &&
      !first.querySelector('[name=name]').value &&
      !first.querySelector('[name=price]').value
    )
      first.remove()
    list.insertAdjacentHTML('beforeend', row(item || { tax: f.settings.regime }))
    list.lastElementChild.querySelector(item ? '[name=qty]' : '[name=name]').focus()
    updatePaper(dialog, f)
  }
  async function click(el) {
    const { f: act, id = '' } = el.dataset
    const d = find(f?.docs || [], id)
    const [key, mode] = id.split('|')
    switch (act) {
      case 'reload':
        dialog.close()
        return refresh()
      case 'tab':
        return tab(id)
      case 'clear':
        u.query = {}
        return render()
      case 'archive':
        u.archive = !!id
        return tab('docs')
      case 'record':
        show(recordForm(f, u, id))
        return $('[data-partner-search]').focus()
      case 'recordView':
        return show(recordDetails(f, id))
      case 'settle':
        return show(settle(f, id))
      case 'removeRecord':
      case 'cancelPayment':
        return show(confirmRemove(f, act, id))
      case 'suggestParty': {
        const p = find(f.partners, id),
          field = $('[data-partner-search]')
        field.value = p.name
        field.form.elements.partnerId.value = p.id
        $('#rresults').innerHTML = ''
        field.form.elements.amount.focus()
        return
      }
      case 'allOpen':
        u.all = true
        u.tab = 'records'
        u.query = { balance: 'open' }
        return render()
      case 'allMonths':
        u.all = !u.all
        return render()
      case 'shiftMonth': {
        const m = new Date(u.month + '-01T12:00Z')
        m.setUTCMonth(m.getUTCMonth() + Number(id))
        const next = m.toISOString().slice(0, 7)
        if (next >= '1900-01' && next <= '2099-12') u.month = next
        return render()
      }
      case 'due':
        u.due = id
        return render()
      case 'close':
        if (pendingOffer && dialog.querySelector('form[data-fin=partner]'))
          return editor({ base: pendingOffer, edit: !!pendingOffer.id, resume: true })
        return dialog.close()
      case 'batch': {
        if (!u.checked.length) throw Error('Označi dokumente.')
        const op = $('[name=batch]').value
        if (op === 'Obriši ponude') return detail('removeOffers', '')
        return ['PDF', 'HTML', 'DOCX', 'XLSX'].includes(op)
          ? download(op.toLowerCase(), u.checked)
          : save('archive', { ids: u.checked, archived: !u.archive })
      }
      case 'open':
        return open(id)
      case 'new':
        return editor({ kind: id })
      case 'firstPartner':
        pendingOffer = dialog.querySelector('form[data-fin=draft]')
          ? collect(dialog.querySelector('form[data-fin=draft]'))
          : null
        detail('partner', '')
        $('form[data-fin]').dataset.returnTo = id
        return
      case 'partyOffer':
        return editor({ partner: id })
      case 'editDoc':
        return editor({ kind: d.kind, base: d, edit: true, ref: d.ref })
      case 'copy':
        return editor({ kind: d.kind, base: d })
      case 'row':
        return addRow()
      case 'pick': {
        $('.fmatches').innerHTML = ''
        $('[data-search]').value = ''
        const item = find(f.catalog, id)
        return addRow({
          ...item,
          name: [item.name, item.description].filter(Boolean).join(' · ').slice(0, 400),
        })
      }
      case 'drop':
        el.closest('.fitem').remove()
        return updatePaper(dialog, f)
      case 'accept':
      case 'decline':
        return save('decision', { id, state: act === 'accept' ? 'accepted' : 'declined' })
      case 'approveMail':
        return save(act, { id })
      case 'archiveOne':
        return save('archive', { ids: [id], archived: !d.archived })
      case 'clearLogo':
        return save('logo', { clear: true })
      case 'export':
        return download(mode, [key])
      case 'print':
        return window.print()
      default:
        return detail(act, id)
    }
  }
  async function submit(form) {
    const data = collect(form)
    const { fin: action, returnTo } = form.dataset
    if (returnTo) data.returnTo = returnTo
    if (action === 'removeOffers') data.ids = JSON.parse(data.ids)
    if (action === 'record') data.confirmDuplicate = data.confirmDuplicate === 'on'
    if (action === 'cancelPayment') data.target = find(f.payments, data.id).target
    if (action === 'upload') {
      const [key, target] = data.id.split('|')
      return save(action, data, {
        method: 'POST',
        headers: {
          'X-Key': key,
          'X-Target': target,
          'X-Version': String(f.revision),
          'X-Actor': actor,
          'X-Filename': encodeURIComponent(data.file.name),
        },
        body: data.file,
      })
    }
    return save(action === 'draft' && f.rights === 'director' ? 'offer' : action, data)
  }
  async function run(task) {
    if (locked) return
    locked = true
    root.setAttribute('aria-busy', 'true')
    try {
      await task()
    } catch (err) {
      error(err)
    } finally {
      locked = false
      root.removeAttribute('aria-busy')
    }
  }
  root.addEventListener('click', (ev) => {
    ev.stopPropagation()
    const button = ev.target.closest('[data-f]')
    if (button) run(() => click(button))
  })
  root.addEventListener('submit', (ev) => {
    ev.preventDefault()
    ev.stopPropagation()
    run(() => submit(ev.target))
  })
  root.addEventListener('keydown', (ev) => {
    if (!ev.target.matches('[data-partner-search],#rresults button')) return
    const list = [...root.querySelectorAll('#rresults button')]
    const keyboardIndex = list.indexOf(ev.target)
    if (ev.key === 'Escape' && list.length) {
      ev.preventDefault()
      $('#rresults').innerHTML = ''
      $('[data-partner-search]').focus()
    }
    if (ev.key === 'ArrowDown' && list.length) {
      ev.preventDefault()
      list[(keyboardIndex + 1) % list.length].focus()
    }
    if (ev.key === 'ArrowUp' && list.length) {
      ev.preventDefault()
      ;(list[keyboardIndex - 1] || $('[data-partner-search]')).focus()
    }
  })
  root.addEventListener('focusin', (ev) => {
    if (ev.target.name === 'kpd') suggest(ev.target).catch(error)
  })
  root.addEventListener('input', (ev) => {
    ev.stopPropagation()
    const el = ev.target,
      v = el.value
    if (el.matches('input[type=search][data-filter]')) {
      const pos = el.selectionStart
      u.query[el.name] = v
      render()
      const field = $('[data-filter][type=search]')
      field.focus({ preventScroll: true })
      field.setSelectionRange(pos, pos)
    }
    if (el.closest('form[data-fin=record]')) {
      const form = el.form
      if (el.name === 'date' && el.validity.valid) {
        form.elements.due.min = v
        form.elements.due.value = add(v, f.settings.term)
        if (form.elements.paidOn) form.elements.paidOn.min = v
      }
      if (el.matches('[data-partner-search]')) {
        form.elements.partnerId.value = ''
        const query = normalizeName(v)
        const list = f.partners
          .filter((p) => normalizeName(p.name + ' ' + p.oib).includes(query))
          .sort(
            (a, b) =>
              Number(normalizeName(b.name).startsWith(query)) -
              Number(normalizeName(a.name).startsWith(query)),
          )
          .slice(0, 7)
        $('#rresults').innerHTML = query
          ? list.map((p) => b('suggestParty', p.name + (p.oib ? ' · OIB ' + p.oib : ''), p.id)).join('')
          : ''
      }
      if (el.name !== 'confirmDuplicate') {
        form.querySelector('[data-duplicate]').hidden = true
        form.elements.confirmDuplicate.checked = false
        form.querySelector('.ferror').textContent = ''
      }
    }
    if (el.matches('[data-search]')) {
      const list = f.catalog.filter((x) => search(v, Object.values(x).join(' '))).slice(0, 8)
      $('.fmatches').innerHTML = v
        ? list
            .map((x) => b('pick', x.code + ' · ' + x.name + ' · ' + x.price + ' € / ' + x.unit, x.id))
            .join('') || blank('Nema stavaka.')
        : ''
    }
    if (el.name === 'kpd') suggest(el).catch(error)
    if (el.closest('form[data-fin=draft]')) {
      if (el.name === 'date' && v && el.validity.valid) {
        el.form.elements.due.value = add(v, f.settings.term)
        el.form.elements.delivery.value = v
      }
      updatePaper(dialog, f)
    }
  })
  root.addEventListener('change', (ev) => {
    ev.stopPropagation()
    const el = ev.target
    if (el.matches('[data-section]')) return tab(el.value)
    if (el.matches('[data-filter]') && el.type !== 'search' && el.validity.valid) {
      if (el.name === 'month') {
        u.all = false
        u.month = el.value
      } else u.query[el.name] = el.value
      return render()
    }
    if (el.matches('[data-check],[data-all]')) {
      const all = [...root.querySelectorAll('[data-check]')]
      if (el.matches('[data-all]')) all.forEach((a) => (a.checked = el.checked))
      u.checked = all.filter((a) => a.checked).map((a) => a.dataset.check)
      $('[data-all]').checked = all.length === u.checked.length
    }
    if (el.matches('[data-already]')) {
      el.form.elements.paidOn.disabled = !el.checked
      el.form.querySelector('[data-paid]').hidden = !el.checked
    }
  })
}
