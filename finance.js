import { nameKey, bills, incoming } from './public/register.js'
import { randomUUID as uid, createHash } from 'node:crypto'
import { add, activeLeave, today } from './public/calendar.js'
import { kpdFor } from './public/kpd.js'
import {
  kinds,
  taxes,
  terms,
  negative,
  ordinary,
  sum,
  must,
  units,
  asMoney,
  asText,
  rounded,
  totals,
  ledger,
  numbering,
  nextDate,
} from './public/money.js'
import { Issue, change } from './model.js'

const text = (v, n = 180, mandatory = false) => {
  const s = typeof v === 'string' ? v.trim() : ''
  must(
    (!mandatory || s) && s.length <= n && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s),
    'Provjeri obvezna polja i duljinu teksta.',
  )
  return s
}
const req = (v, n) => text(v, n, true)
const find = (list, id) => {
  const x = list.find((x) => x.id === id)
  must(x, 'Zapis više nije dostupan.')
  return x
}
const one = (v, a) => {
  must(a.includes(v), 'Odaberi jednu od ponuđenih vrijednosti.')
  return v
}
const date = (v) => {
  must(
    typeof v === 'string' &&
      /^(19|20)\d\d-\d\d-\d\d$/.test(v) &&
      Number.isFinite(Date.parse(v)) &&
      add(v, 0) === v,
    'Provjeri datum.',
  )
  return v
}
const tax = (v) => one(String(v), Object.keys(taxes))
const amount = (v) => asMoney(v || 0)
const number = (v, max = 1000000) => units(v, 0, max)
const mail = (v) => {
  const s = text(v)
  must(!s || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s), 'Provjeri e-poštu.')
  return s
}
const oib = (v) => {
  const s = text(v, 11)
  if (!s) return ''
  let r = 10
  for (const c of s.slice(0, 10)) r = (((r + Number(c)) % 10 || 10) * 2) % 11
  must(/^\d{11}$/.test(s) && (11 - r) % 10 === Number(s[10]), 'OIB nije ispravan.')
  return s
}
const iban = (v) => {
  const s = text(v, 50).replace(/\s/g, '').toUpperCase()
  if (!s) return ''
  must(
    /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(s) &&
      (!s.startsWith('HR') || /^HR\d{19}$/.test(s)) &&
      BigInt((s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55))) % 97n ===
        1n,
    'Provjeri IBAN.',
  )
  return s
}
function classification(v, day) {
  let c = text(v, 8)
  if (/^\d{6}$/.test(c)) c = c.match(/../g).join('.')
  must(!c || Object.hasOwn(kpdFor(day), c), 'Oznaka nije u ugrađenom popisu KPD 2025.')
  return c
}
const hash = (v) => createHash('sha256').update(JSON.stringify(v)).digest('hex')
export const initial = () => ({
  revision: 0,
  settings: {
    name: 'SPL Projects d.o.o.',
    address: '',
    email: '',
    oib: '',
    iban: '',
    currency: 'EUR',
    regime: '25',
    office: '1',
    device: '1',
    first: 1,
    term: 15,
    template: 'SPL',
    offerTemplate: 'SPL',
    color: '#b91827',
    footer: 'Hvala na povjerenju.',
    note: '',
    emailText: 'Poštovani,\n\nu prilogu je dokument {broj} u iznosu {iznos}.\n\nSrdačan pozdrav',
    reminder:
      'Poštovani,\n\nprema našoj evidenciji za račun {broj} preostalo je {dug}. Rok plaćanja bio je {rok}. Molimo provjeru.\n\nSrdačan pozdrav',
    logo: '',
  },
  entries: [],
  grants: [],
  partners: [],
  catalog: [],
  docs: [],
  payments: [],
  orders: [],
  costs: [],
  projects: [],
  works: [],
  rules: [],
  attachments: [],
  imports: [],
  messages: [],
})
export function access(db, f, actor) {
  const role = actor === 'admin' ? 'admin' : db.people.find((p) => p.id === actor)?.role
  if (role === 'director') return 'director'
  if (!['lead', 'admin'].includes(role)) return ''
  return f.grants.find((x) => x.id === actor)?.access || ''
}
const full = (a) => a === 'director' || a === 'write'
const editor = (f, db, user) => {
  const a = access(db, f, user)
  if (!full(a)) throw new Issue('Nemaš ovlast za promjenu financija.', 403)
  return a
}
function party(r) {
  return {
    name: req(r.name),
    oib: oib(r.oib),
    address: text(r.address, 350),
    email: mail(r.email),
    mb: text(r.mb, 40),
    phone: text(r.phone, 50),
    contact: text(r.contact),
    city: text(r.city),
    zip: text(r.zip, 16),
  }
}
function settings(r, last) {
  const office = req(r.office, 20).toUpperCase(),
    device = req(r.device, 10),
    first = number(r.first, 99999999)
  must(
    /^[A-Z0-9]+$/.test(office) && /^[1-9]\d*$/.test(device) && first >= 1,
    'Provjeri oznaku prostora, uređaj i prvi broj.',
  )
  const color = req(r.color)
  must(/^#[a-fA-F0-9]{6}$/.test(color), 'Provjeri boju.')
  return {
    ...party(r),
    iban: iban(r.iban),
    office,
    device,
    first,
    color,
    currency: one(r.currency, ['EUR']),
    regime: tax(r.regime),
    term: number(r.term, 365),
    template: one(r.template, ['SPL', 'Klasik', 'Vlastiti']),
    offerTemplate: one(r.offerTemplate || r.template, ['SPL', 'Klasik', 'Vlastiti']),
    logo: last.logo,
    footer: text(r.footer, 600),
    note: text(r.note, 1500),
    emailText: text(r.emailText, 3000),
    reminder: text(r.reminder, 3000),
  }
}
function upsert(list, id, val) {
  const record = { ...val, id: id || uid() }
  if (id) {
    const old = find(list, id)
    list[list.indexOf(old)] = record
  } else list.unshift(record)
  return record
}
function line(r, day) {
  const x = {
    name: req(r.name, 400),
    qty: asText(units(r.qty, 3), 3),
    unit: req(r.unit, 20),
    price: asText(units(r.price, 4), 4),
    tax: tax(r.tax),
    kpd: classification(r.kpd, day),
    discount: asText(amount(r.discount)),
    mode: one(r.mode || 'pct', ['eur', 'pct']),
    source: text(r.source, 150),
    code: text(r.code, 50),
  }
  return x
}
export function supply(f, db) {
  return db.requests
    .filter((r) => r.group === 'material')
    .map((r) => {
      const link = f.orders.find((o) => o.id === r.id)
      return {
        id: r.id,
        site: r.site,
        day: r.day,
        status: r.status,
        author: [...db.people, ...(db.former || [])].find((x) => x.id === r.author)?.name || 'Administrator',
        rows: r.rows.map((v, i) => ({ ...v, article: link?.items[i] || '' })),
        supplier: link?.supplier || '',
        due: link?.due || '',
        cost: f.costs.find((c) => c.order === r.id)?.id || '',
      }
    })
}
function siteData(db, now = today()) {
  const leave = db.requests.filter(activeLeave)
  const entries = [...db.shifts, ...(db.pastWork || [])].filter(
    (r) =>
      r.day <= now &&
      r.worked > 0 &&
      !leave.some((l) => l.author === r.person && l.from <= r.day && l.to >= r.day),
  )
  return db.sites.map((s) => ({
    id: s.id,
    name: s.name,
    closed: s.closed,
    minutes: sum(
      entries.filter((x) => x.site === s.id),
      (x) => x.worked,
    ),
    entries: entries.filter((x) => x.site === s.id),
  }))
}
export function sources(f, db, site, except = '') {
  const project = f.projects.find((x) => x.id === site)
  const rows = []
  const used = new Set(
    f.docs
      .filter(
        (d) =>
          d.id !== except &&
          !d.discarded &&
          d.kind === 'invoice' &&
          !f.docs.some((v) => v.kind === 'void' && v.number && v.ref === d.id),
      )
      .flatMap((d) => d.rows.map((r) => r.source).filter(Boolean)),
  )
  const push = (source, name, qty, unit, price, code = '', classification = '', rate = f.settings.regime) => {
    const row = {
      source,
      name,
      qty,
      unit,
      price,
      code,
      kpd: classification,
      tax: rate,
      discount: '0',
      mode: 'pct',
    }
    rows.push({ ...row, fingerprint: hash(row), used: used.has(source) })
  }
  for (const w of f.works)
    if (w.site === site && w.approved && w.completed)
      push('work:' + w.id, (w.vtr ? 'VTR · ' : '') + w.name, '1', 'kom', asText(w.amount), '', w.kpd)
  for (const x of siteData(db).find((s) => s.id === site)?.entries || []) {
    const price = project?.rate || 0
    push(
      'labor:' + x.person + ':' + x.day,
      'Rad · ' + x.day + ' · ' + find([...db.people, ...(db.former || [])], x.person).name,
      asText(Math.round((x.worked * 1000) / 60), 3),
      'h',
      asText(price),
      '',
      project?.kpd || '',
    )
  }
  for (const r of supply(f, db))
    if (r.site === site && ['Odobreno', 'Isporučeno'].includes(r.status))
      r.rows.forEach((v, i) => {
        const item = f.catalog.find((x) => x.id === v.article)
        push(
          'material:' + r.id + ':' + (v.sourcePosition ?? i),
          v.name,
          asText(units(v.amount, 3), 3),
          v.unit,
          item?.price || '0',
          item?.code,
          item?.kpd,
          item?.tax,
        )
      })
  return rows
}
function bind(f, db, doc, existing, issuing = false) {
  const rows = doc.rows.filter((x) => x.source)
  if (!rows.length) return
  must(
    doc.site && doc.kind === 'invoice' && new Set(rows.map((x) => x.source)).size === rows.length,
    'Izvor je ponovljen ili nije na računu.',
  )
  const choices = sources(f, db, doc.site, doc.id)
  for (const r of rows) {
    const src = choices.find((x) => x.source === r.source)
    must(src && !src.used, 'Stavka je već u obračunu ili više nije dostupna.')
    const saved = existing?.rows.find((x) => x.source === r.source)
    must(
      !issuing || src.fingerprint === saved?.fingerprint,
      'Podloga je izmijenjena. Ponovno provjeri stavke prije zaključivanja.',
    )
    must(
      units(src.qty, 3) === units(r.qty, 3) && src.unit === r.unit,
      'Količina i jedinica moraju odgovarati izvoru.',
    )
    r.fingerprint = src.fingerprint
  }
}
function draft(f, db, r, now, user) {
  const prev = r.id ? find(f.docs, r.id) : null
  must(!prev?.number && !prev?.discarded, 'Zaključeni dokument ne može se uređivati.')
  const kind = one(r.kind, Object.keys(kinds))
  const ref = r.ref ? find(f.docs, r.ref) : null
  const adjustment = negative({ kind }) || kind === 'debit'
  const converted = kind === 'invoice' && ref
  must(!ref || ref.number, 'Prvo zaključi izvorni dokument.')
  if (adjustment)
    must(ref && ordinary(ref) && !ledger(f, ref).reversed, 'Za ispravak odaberi važeći račun ili zaduženje.')
  else if (ref) must(converted && ['offer', 'proforma'].includes(ref.kind), 'Pogrešna vrsta izvora.')
  if (converted)
    must(
      !f.docs.some(
        (d) =>
          d.id !== r.id && !d.discarded && d.ref === ref.id && d.kind === 'invoice' && !ledger(f, d).reversed,
      ),
      'Za taj dokument već postoji račun ili nacrt.',
    )
  if (prev) must(prev.kind === kind && prev.ref === (ref?.id || ''), 'Vrsta i veza dokumenta su zaključane.')
  const partner = ref?.partner || find(f.partners, r.partnerId)
  const site = ref ? ref.site : r.site ? find(db.sites, r.site).id : ''
  must(Array.isArray(r.rows) && r.rows.length > 0 && r.rows.length <= 200, 'Upiši od 1 do 200 stavki.')
  const rows =
    kind === 'void'
      ? ref.rows.map((x) => ({ ...x, source: '', fingerprint: '' }))
      : r.rows.map((x) => line(x, r.date))
  const doc = {
    id: r.id || uid(),
    kind,
    sample: !!db.sample,
    refNumber: ref?.number || '',
    partnerId: partner.id,
    partner: { ...partner },
    ref: ref?.id || '',
    site,
    siteName: site ? find(db.sites, site).name : '',
    date: date(r.date),
    due: date(r.due),
    delivery: date(r.delivery),
    time: req(r.time, 5),
    operator: req(r.operator),
    method: one(r.method, terms),
    model: text(r.model, 8),
    reference: text(r.reference, 80),
    conditions: kind === 'offer' ? text(r.conditions, 600) : '',
    note: text(r.note, 2000),
    emailText: text(r.emailText, 3000),
    basis: text(r.basis, 450),
    rows,
    totals: totals(rows),
    company: { ...f.settings },
    author: prev?.author || user,
    archived: false,
    rule: prev?.rule || '',
    period: prev?.period || '',
  }
  must(doc.due >= doc.date && /^([01]\d|2[0-3]):[0-5]\d$/.test(doc.time), 'Provjeri vrijeme i dospijeće.')
  must(!doc.model || /^HR\d\d$/.test(doc.model), 'Model se upisuje u obliku HR00.')
  bind(f, db, doc, prev)
  if (prev) f.docs[f.docs.indexOf(prev)] = doc
  else f.docs.unshift(doc)
  return doc
}
function issue(f, db, d, now, actor) {
  must(
    !d.number && !d.discarded && d.date <= now,
    'Dokument je već zaključen, uklonjen ili ima budući datum.',
  )
  must(d.totals.gross > 0, 'Ukupan iznos mora biti pozitivan.')
  must(hash(d.company) === hash(f.settings), 'Promijenjene su postavke. Ponovno spremi dokument.')
  must(
    d.rows.every((r) => ['25', '13', '5'].includes(r.tax)) || d.basis,
    'Za poseban porezni tretman upiši pravnu osnovu.',
  )
  must(d.company.regime !== 'O' || d.rows.every((r) => r.tax === 'O'), 'Provjeri porezni režim izdavatelja.')
  bind(f, db, d, d, true)
  if (d.ref) {
    const base = find(f.docs, d.ref),
      state = ledger(f, base)
    must(!state.reversed, 'Izvor je već storniran.')
    if (negative(d)) {
      must(
        d.kind !== 'void' || state.total === base.totals.gross,
        'Nakon djelomičnog odobrenja koristi odobrenje za razliku.',
      )
      const earlier = f.docs.filter((x) => x.ref === base.id && x.number && negative(x))
      for (const band of d.totals.bands) {
        const old = earlier.flatMap((x) => x.totals.bands).filter((b) => b.tax === band.tax)
        const cap = base.totals.bands.find((b) => b.tax === band.tax)
        must(
          cap && ['net', 'vat'].every((k) => band[k] + sum(old, (x) => x[k]) <= cap[k]),
          'Ispravak premašuje preostali iznos po poreznoj skupini.',
        )
      }
    }
    if (d.kind === 'invoice') base.state = 'converted'
    if (d.kind === 'void' && base.kind === 'invoice' && base.ref) find(f.docs, base.ref).state = 'accepted'
  }
  Object.assign(d, numbering(f, d), { issued: new Date().toISOString(), issuer: actor })
  must(!f.docs.some((x) => x.id !== d.id && x.year === d.year && x.number === d.number), 'Broj već postoji.')
  return d
}
export function financeView(f, db, user, now) {
  const rights = access(db, f, user)
  if (!rights) throw new Issue('Financije nisu dostupne.', 403)
  const sites = siteData(db, now).map(({ entries, ...s }) => s)
  const rules = f.rules.map((r) => ({ ...r, next: nextDate(r, r.count) }))
  return {
    ...f,
    entries: (f.entries || []).filter((r) => !r.removed),
    cancelledPayments: [],
    rights,
    sites,
    orders: supply(f, db),
    rules,
    today: now,
    operator: db.people.find((x) => x.id === user)?.name || 'Administrator',
    grants: rights === 'director' ? f.grants : [],
    eligible:
      rights === 'director'
        ? [
            { id: 'admin', name: 'Administrator' },
            ...db.people.filter((p) => p.role === 'lead').map(({ id, name }) => ({ id, name })),
          ]
        : [],
  }
}

// Brisanje iz evidencije ne oslobađa broj i ne dira zaštićeni izvornik u fin_issued.
function removeDocuments(f, docs) {
  const ids = new Set(docs.map((x) => x.id))
  for (const d of docs) {
    if (!d.series || !d.seq) continue
    const high = (f.lastNumbers ??= {})
    high[d.series] = Math.max(high[d.series] || 0, d.seq)
  }
  f.docs = f.docs.filter((x) => !ids.has(x.id))
  f.messages = f.messages.filter((x) => !ids.has(x.doc))
  f.attachments = f.attachments.filter((x) => !ids.has(x.target))
  f.rules = f.rules.filter((x) => !ids.has(x.doc))
}
function cancelPayments(f, payments, now, user) {
  const ids = new Set(payments.map((p) => p.id))
  ;(f.cancelledPayments ??= []).push(...payments.map((p) => ({ ...p, cancelled: now, by: user })))
  f.payments = f.payments.filter((p) => !ids.has(p.id))
}

export function transact(f, db, user, r, now, file = null) {
  const rights = editor(f, db, user)
  if (f.revision !== r.version)
    throw new Issue('Financije su promijenjene. Osvježi prikaz i provjeri izmjene.', 409)
  const { action, id } = r
  const director = () => {
    if (rights !== 'director') throw new Issue('Ovu radnju može potvrditi samo direktor.', 403)
  }
  const site = () => find(db.sites, r.site)
  const doc = () => find(f.docs, id)
  const attachment = (target, key) => {
    must(file && file.buf.length > 0 && file.buf.length <= 10 * 1024 * 1024, 'Najviše 10 MB po prilogu.')
    const meta = {
      id: file.meta.id,
      name: file.meta.name,
      type: file.meta.type,
      size: file.buf.length,
      target,
      key,
    }
    f.attachments.unshift(meta)
    return meta
  }
  let result
  switch (action) {
    case 'grant': {
      director()
      must(id === 'admin' || find(db.people, id).role === 'lead', 'Radnik nema pristup financijama.')
      const access = one(r.access, ['', 'read', 'write'])
      f.grants = f.grants.filter((x) => x.id !== id)
      if (access) f.grants.push({ id, access })
      result = { id, access }
      break
    }
    case 'settings':
      director()
      f.settings = settings(r, f.settings)
      result = { id: 'settings' }
      break
    case 'logo': {
      director()
      if (r.clear) f.settings.logo = ''
      else {
        must(
          file && ['image/png', 'image/jpeg'].includes(file.meta.type) && file.buf.length <= 150000,
          'Logo mora biti PNG ili JPG do 150 kB.',
        )
        f.settings.logo = attachment('logo', 'settings').id
      }
      result = { id: 'logo' }
      break
    }
    case 'partner': {
      const p = { ...party(r), role: one(r.role, ['Klijent', 'Dobavljač', 'Oboje']) }
      must(
        !p.oib || !f.partners.some((x) => x.id !== id && x.oib === p.oib),
        'OIB već postoji. Za dvostruku ulogu odaberi Oboje.',
      )
      result = upsert(f.partners, id, p)
      break
    }
    case 'item': {
      const code = req(r.code, 50).toUpperCase()
      must(!f.catalog.some((x) => x.id !== id && x.code === code), 'Šifra već postoji.')
      result = upsert(f.catalog, id, {
        code,
        name: req(r.name),
        description: text(r.description, 300),
        unit: req(r.unit, 20),
        buy: asText(units(r.buy || 0, 4), 4),
        price: asText(units(r.price, 4), 4),
        tax: tax(r.tax),
        kpd: classification(r.kpd, now),
        type: one(r.type, ['Materijal', 'Usluga']),
      })
      break
    }
    case 'offer': {
      director()
      must(r.kind === 'offer' && !r.ref, 'Možeš spremiti samo ponudu.')
      // Jedan klik i jedna transakcija. Neuspjeh ne ostavlja ni broj ni privremeni zapis.
      const working = { ...f, docs: [...f.docs] }
      const offer = draft(working, db, r, now, user)
      result = issue(working, db, offer, now, user)
      f.docs = working.docs
      break
    }
    case 'draft':
      result = draft(f, db, r, now, user)
      break
    case 'issue':
      director()
      result = issue(f, db, doc(), now, user)
      break
    case 'decision': {
      director()
      const d = doc()
      must(d.number && ['offer', 'proforma'].includes(d.kind) && d.state !== 'converted', 'Nevažeća odluka.')
      d.state = one(r.state, ['accepted', 'declined'])
      result = d
      break
    }
    case 'removeOffers': {
      const ids = r.ids
      must(
        Array.isArray(ids) && ids.length && ids.length <= 500 && new Set(ids).size === ids.length,
        'Provjeri odabrane ponude.',
      )
      const docs = ids.map((key) => find(f.docs, key))
      must(
        docs.every((d) => d.kind === 'offer' && !d.discarded),
        'Odaberi samo dostupne ponude.',
      )
      removeDocuments(f, docs)
      result = {
        id: ids.join(','),
        number: docs
          .map((d) => d.number)
          .filter(Boolean)
          .join(', '),
        docs,
      }
      break
    }
    case 'removePartner': {
      result = find(f.partners, id)
      f.partners = f.partners.filter((p) => p.id !== id)
      for (const order of f.orders) if (order.supplier === id) order.supplier = ''
      break
    }
    case 'removeItem': {
      result = find(f.catalog, id)
      f.catalog = f.catalog.filter((p) => p.id !== id)
      for (const order of f.orders) order.items = order.items.map((x) => (x === id ? '' : x))
      break
    }
    case 'removeMail': {
      result = find(f.messages, id)
      f.messages = f.messages.filter((p) => p.id !== id)
      break
    }
    case 'removeAttachment': {
      result = find(f.attachments, id)
      must(result.target !== 'logo', 'Logotip promijeni kroz Postavke.')
      f.attachments = f.attachments.filter((p) => p.id !== id)
      break
    }
    case 'discard': {
      const d = doc()
      must(!d.number && !d.discarded, 'Zaključeni dokument ostaje sačuvan.')
      f.attachments = f.attachments.filter((a) => a.target !== id)
      d.discarded = true
      d.archived = true
      result = d
      break
    }
    case 'archive': {
      must(Array.isArray(r.ids) && r.ids.length > 0 && typeof r.archived === 'boolean', 'Označi dokumente.')
      for (const key of r.ids) {
        const d = find(f.docs, key)
        must(!d.discarded, 'Dokument je uklonjen.')
        d.archived = r.archived
      }
      result = { id: r.ids.join(','), archived: r.archived }
      break
    }
    case 'email': {
      const d = doc()
      must(d.number, 'Poruka se priprema nakon zaključivanja.')
      const recipient = mail(r.email)
      must(recipient, 'Upiši e-poštu primatelja.')
      result = upsert(f.messages, null, {
        doc: id,
        email: recipient,
        subject: req(r.subject),
        body: req(r.body, 4000),
        at: now,
        approved: false,
      })
      break
    }
    case 'approveMail': {
      director()
      result = find(f.messages, id)
      must(!result.approved, 'Već odobreno.')
      result.approved = true
      result.approver = user
      break
    }
    case 'order': {
      const supplier = find(f.partners, r.supplier)
      let order
      if (!id) {
        must(Array.isArray(r.items) && r.items.length > 0 && r.items.length <= 50, 'Dodaj od 1 do 50 stavki.')
        const rows = r.items.map((it) => {
          const a = find(f.catalog, it.article)
          return { name: a.name, unit: a.unit, amount: it.qty }
        })
        change(db, user, { action: 'order', site: site().id, rows }, now)
        order = db.requests[0]
      } else order = find(db.requests, id)
      must(
        order.group === 'material' &&
          order.status !== 'Odbijeno' &&
          !f.costs.some((x) => x.order === order.id),
        'Provjeri status ili povezani ulazni račun.',
      )
      must(Array.isArray(r.items) && r.items.length === order.rows.length, 'Provjeri stavke narudžbe.')
      const items = r.items.map((it, i) => {
        if (!it.article) return ''
        const a = find(f.catalog, it.article)
        must(a.unit === order.rows[i].unit, 'Mjerna jedinica mora biti ista kao u narudžbi.')
        return a.id
      })
      const link = { id: order.id, supplier: supplier.id, due: date(r.due), items }
      f.orders = f.orders.filter((x) => x.id !== order.id)
      f.orders.push(link)
      result = link
      break
    }
    case 'orderState': {
      const order = find(db.requests, id)
      must(order.group === 'material', 'Pogrešna vrsta narudžbe.')
      const status = one(r.status, ['Odobreno', 'Odbijeno', 'Isporučeno'])
      if (rights === 'director')
        change(db, user, { action: 'decision', id, status, revision: db.revision }, now)
      else director()
      result = order
      break
    }
    case 'cost': {
      const kind = one(r.kind, ['in', 'expense'])
      must(!r.order || kind === 'in', 'Uz narudžbu je potreban ulazni račun.')
      const supplier = r.supplier ? find(f.partners, r.supplier) : null
      const no = text(r.no, 80)
      if (kind === 'in') must(supplier && no, 'Odaberi dobavljača i broj ulaznog računa.')
      const order = r.order ? find(supply(f, db), r.order) : null
      if (order)
        must(
          order.supplier === supplier?.id &&
            order.site === r.site &&
            ['Odobreno', 'Isporučeno'].includes(order.status) &&
            !order.cost,
          'Narudžba nije odobrena, već ima račun ili ne odgovara gradilištu i dobavljaču.',
        )
      const net = asMoney(r.net),
        vat = amount(r.vat),
        issued = date(r.date),
        due = date(r.due)
      must(
        net > 0 && net + vat <= 99999999999 && issued <= now && due >= issued,
        'Provjeri datum troška, rok i osnovicu.',
      )
      must(
        !no ||
          !f.costs.some(
            (x) =>
              x.supplier === supplier?.id &&
              x.no.toLowerCase() === no.toLowerCase() &&
              x.date.slice(0, 4) === issued.slice(0, 4),
          ),
        'Taj ulazni račun već postoji.',
      )
      result = upsert(f.costs, null, {
        kind,
        no,
        supplier: supplier?.id || '',
        partner: supplier ? { ...supplier } : null,
        site: r.site ? site().id : '',
        order: order?.id || '',
        date: issued,
        due,
        name: req(r.name),
        category: one(r.category, ['Materijal', 'Usluge', 'Prijevoz', 'Ostalo']),
        net,
        vat,
        gross: net + vat,
      })
      break
    }
    case 'attach': {
      const key = one(r.key, ['order', 'cost', 'doc'])
      find(key === 'order' ? supply(f, db) : key === 'cost' ? f.costs : f.docs, id)
      result = attachment(id, key)
      break
    }
    case 'record': {
      const current = id ? find(f.entries || [], id) : null
      must(!current?.removed, 'Zapis je uklonjen.')
      const direction = one(r.direction, ['in', 'out'])
      const name = req(r.name).replace(/\s+/g, ' ')
      const issued = date(r.date),
        due = date(r.due),
        gross = asMoney(r.amount)
      must(gross > 0 && issued <= now && due >= issued, 'Provjeri iznos, datum računa i rok plaćanja.')
      const payments = current ? f.payments.filter((p) => p.target === current.id) : []
      must(
        !payments.length ||
          (direction === current.direction &&
            payments.every((p) => p.date >= issued) &&
            sum(payments, (p) => p.amount) <= gross),
        'Prvo ispravi postojeće uplate.',
      )
      const paidOn = r.paidOn ? date(r.paidOn) : ''
      must(
        !paidOn || (!current && paidOn >= issued && paidOn <= now),
        'Plaćanje mora biti između datuma računa i današnjeg dana.',
      )
      const duplicate = bills(f).some(
        (d) =>
          d.id !== id &&
          incoming(d) === (direction === 'in') &&
          nameKey(d.partner?.name || d.name) === nameKey(name) &&
          d.date === issued &&
          (d.gross ?? d.totals?.gross) === gross,
      )
      must(
        !duplicate || r.confirmDuplicate === true,
        'Isti partner, iznos i datum već postoje. Potvrdi samo ako su to različiti računi.',
      )
      const matches = f.partners.filter((p) => nameKey(p.name) === nameKey(name))
      const role = direction === 'in' ? 'Dobavljač' : 'Klijent'
      // Zadrži povijesni naziv i vezu ako su kasnije promijenjeni podaci partnera.
      const unchanged =
        current && current.partnerId === r.partnerId && nameKey(name) === nameKey(current.name)
      let p = unchanged
        ? current.partner
        : r.partnerId
          ? find(matches, r.partnerId)
          : matches.length === 1
            ? matches[0]
            : null
      must(p || !matches.length, 'Postoji više partnera s tim nazivom. Odaberi odgovarajući OIB iz popisa.')
      if (!p) p = upsert(f.partners, null, { ...party({ name }), role })
      const record = {
        kind: 'record',
        direction,
        name: p.name,
        partner: { ...p },
        partnerId: p.id,
        gross,
        date: issued,
        due,
        author: current?.author || user,
      }
      result = upsert((f.entries ??= []), id, record)
      if (paidOn)
        upsert(f.payments, null, {
          target: result.id,
          date: paidOn,
          amount: gross,
          method: 'Nije navedeno',
          note: '',
        })
      break
    }
    case 'removeRecord': {
      const record = find(bills(f), id)
      const payments = f.payments.filter((p) => p.target === id)
      must(!payments.length || r.withPayments === 'yes', 'Potvrdi poništavanje svih povezanih uplata.')
      if (record.kind !== 'record') director()
      cancelPayments(f, payments, now, user)
      if (record.kind === 'record') {
        record.removed = now
        record.removedBy = user
      } else if (ordinary(record)) {
        const corrections = f.docs.filter((x) => x.ref === id && negative(x))
        removeDocuments(f, [record, ...corrections])
      } else {
        f.costs = f.costs.filter((x) => x.id !== id)
        f.attachments = f.attachments.filter((a) => a.target !== id)
      }
      result = { ...record, payments }
      break
    }
    case 'cancelPayment': {
      const p = find(f.payments, id)
      const target = find(bills(f), p.target)
      if (target.kind !== 'record') director()
      cancelPayments(f, [p], now, user)
      result = p
      break
    }
    case 'pay': {
      const d = find(bills(f), r.target)

      const { left } = ledger(f, d),
        amount = asMoney(r.amount)
      must(amount > 0 && amount <= Math.abs(left), 'Iznos prelazi preostali saldo ili je nula.')
      const when = date(r.date)
      must(when >= d.date && when <= now, 'Datum uplate mora biti od datuma dokumenta do danas.')
      result = upsert(f.payments, null, {
        target: d.id,
        date: when,
        amount: left < 0 ? -amount : amount,
        note: text(r.note, 300),
        method: one(r.method || 'Nije navedeno', [...terms, 'Nije navedeno']),
      })
      break
    }
    case 'project': {
      const s = site()
      const p = {
        id: s.id,
        contract: amount(r.contract),
        cost: amount(r.cost),
        rate: amount(r.rate),
        kpd: classification(r.kpd, now),
        partner: r.partner ? find(f.partners, r.partner).id : '',
      }
      f.projects = f.projects.filter((x) => x.id !== s.id)
      f.projects.push(p)
      result = p
      break
    }
    case 'work': {
      const siteId = site().id
      const w = {
        site: siteId,
        name: req(r.name),
        vtr: !!r.vtr,
        amount: asMoney(r.amount),
        completed: !!r.completed,
        approved: false,
        kpd: classification(r.kpd, now),
      }
      must(w.amount > 0, 'Upiši vrijednost rada.')
      result = upsert(f.works, null, w)
      break
    }
    case 'workState': {
      director()
      result = find(f.works, id)
      if (r.state === 'approved') {
        must(!result.approved, 'Već odobreno.')
        result.approved = true
      } else {
        must(r.state === 'done' && result.approved && !result.completed, 'Provjeri status rada.')
        result.completed = true
      }
      break
    }
    case 'rule': {
      const d = doc()
      must(
        d.kind === 'invoice' && d.number && !d.rows.some((x) => x.source) && !ledger(f, d).reversed,
        'Odaberi zaključeni račun bez jednokratnih izvora.',
      )
      const start = date(r.start),
        end = date(r.end)
      must(
        !f.rules.some((x) => x.doc === d.id && x.start <= end && x.end >= start),
        'Već postoji raspored za to razdoblje.',
      )
      must(end >= start, 'Kraj rasporeda prethodi početku.')
      result = upsert(f.rules, null, {
        doc: d.id,
        start,
        end,
        freq: one(r.freq, ['week', 'month', 'quarter', 'year']),
        count: 0,
        paused: false,
      })
      break
    }
    case 'pause':
      result = find(f.rules, id)
      result.paused = !result.paused
      break
    case 'generate': {
      const rule = find(f.rules, id),
        due = nextDate(rule, rule.count),
        base = find(f.docs, rule.doc)
      must(
        !rule.paused && due <= now && due <= rule.end && !ledger(f, base).reversed,
        'Termin nije dostupan.',
      )
      must(!f.docs.some((d) => d.rule === id && d.period === due), 'Razdoblje već obračunato.')
      result = draft(
        f,
        db,
        {
          ...base,
          id: '',
          ref: '',
          date: now,
          delivery: due,
          due: add(now, f.settings.term),
          reference: '',
          note: [base.note, 'Razdoblje ' + due].filter(Boolean).join('\n'),
        },
        now,
        user,
      )
      result.rule = id
      result.period = due
      rule.count++
      break
    }
    case 'inspect': {
      director()
      must(
        /^[0-9a-f]{64}$/.test(r.sha) && !f.imports.some((x) => x.sha === r.sha),
        'Datoteka je već provjerena ili sažetak nije ispravan.',
      )
      result = upsert(f.imports, null, {
        name: req(r.name, 220),
        size: number(r.size, 100000000),
        sha: r.sha,
        type: one(r.type, ['ZIP', 'PDF', 'OLE', 'Tekst', 'Drugo']),
        day: now,
      })
      break
    }
    default:
      throw new Issue('Nepoznata financijska radnja.')
  }
  f.revision++
  return { id: result?.id || '', number: result?.number || '', digest: hash(result) }
}
export { hash }
