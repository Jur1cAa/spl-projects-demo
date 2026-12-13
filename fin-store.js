import { sql, loadState, persist, transaction, session } from './storage.js'
import { Issue } from './model.js'
import { today } from './public/calendar.js'
import { access, initial, financeView, sources, transact, hash } from './finance.js'

export const loadFinance = async () =>
  JSON.parse((await sql('SELECT body FROM spl_projects.fin_data WHERE id=1').get())?.body || 'null') ||
  initial()
const write = (f) =>
  sql(
    'INSERT INTO spl_projects.fin_data(id,body) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body',
  ).run(JSON.stringify(f))
// Za starije narudžbe uskladi poveznice u istoj transakciji, bez izmjene povezanih ulaznih računa.
export async function syncRemovedMaterial(db, s, id, position) {
  const f = await loadFinance()
  const order = f.orders.find((o) => o.id === id)
  const partial = db.requests.some((r) => r.id === id)
  const linked = f.attachments.filter((a) => a.key === 'order' && a.target === id)
  if (!order && !linked.length) return
  if (partial) {
    if (order) order.items.splice(Number(position), 1)
  } else {
    f.orders = f.orders.filter((r) => r.id !== id)
    f.attachments = f.attachments.filter((a) => !linked.includes(a))
    for (const a of linked) await sql('DELETE FROM spl_projects.fin_blobs WHERE id=?').run(a.id)
  }
  f.revision++
  await write(f)
  await event(s, 'removeMaterial', { id, digest: hash([id, position ?? 'all']) }, db)
}
export async function financeRole(db, s, current) {
  if (!s || s.temporary || (!db.sample && s.owner !== s.uid)) return ''
  const role = db.people.find((x) => x.id === s.uid)?.role
  if (role === 'director') return 'director'
  if (role !== 'lead' && s.uid !== 'admin') return ''
  return access(db, current || (await loadFinance()), s.uid)
}
export async function event(s, action, result, db) {
  const tail =
    (await sql('SELECT checksum FROM spl_projects.fin_log ORDER BY seq DESC LIMIT 1').get())?.checksum || ''
  const values = [
    new Date().toISOString(),
    s.owner,
    s.uid,
    db.people.find((x) => x.id === s.uid)?.name || 'Administrator',
    action,
    result.id,
    result.number || '',
    result.digest || '',
    tail,
  ]
  await sql(
    'INSERT INTO spl_projects.fin_log(stamp,owner,actor,name,action,target,number,digest,prev,checksum) VALUES(?,?,?,?,?,?,?,?,?,?)',
  ).run(...values, hash(values))
}
export async function revokeFinance(id, db, s) {
  const f = await loadFinance()
  if (!f.grants.some((g) => g.id === id)) return
  f.grants = f.grants.filter((g) => g.id !== id)
  f.revision++
  await write(f)
  await event(s, 'revoke', { id }, db)
}
export async function openFinance(s) {
  const db = await loadState(),
    f = await loadFinance()
  if (!(await financeRole(db, s, f))) throw new Issue('Financije nisu dostupne.', 403)
  return { db, f }
}
export async function payloadFinance(s, db, f) {
  const state = financeView(f, db, s.uid, today())
  state.events =
    state.rights === 'director'
      ? await sql('SELECT * FROM spl_projects.fin_log ORDER BY seq DESC LIMIT 200').all()
      : []
  state.baseVersion = db.revision
  return state
}
export async function saveFinance(s, r, file = null, confirmSession = null) {
  return transaction(async () => {
    if (confirmSession) await confirmSession()
    const { db, f } = await openFinance(s)
    if (s.uid !== r.actor) throw new Issue('Promjena računa. Osvježi prikaz.', 409)
    const priorFiles = f.attachments.map((x) => x.id)
    const before = db.revision
    let result
    try {
      result = transact(f, db, s.uid, r, today(), file)
    } catch (e) {
      if (e instanceof Issue) throw e
      throw new Issue(e instanceof TypeError ? 'Provjeri sva polja.' : e.message)
    }
    if (['issue', 'offer'].includes(r.action)) {
      const d = f.docs.find((x) => x.id === result.id)
      await sql('INSERT INTO spl_projects.fin_issued(year,number,doc,body) VALUES(?,?,?,?)').run(
        d.year,
        d.number,
        d.id,
        JSON.stringify(d),
      )
    }
    const keptFiles = new Set(f.attachments.map((x) => x.id))
    for (const key of priorFiles)
      if (!keptFiles.has(key)) await sql('DELETE FROM spl_projects.fin_blobs WHERE id=?').run(key)
    if (file) await sql('INSERT INTO spl_projects.fin_blobs VALUES(?,?)').run(file.meta.id, file.buf)
    if (r.action === 'grant') db.revision++
    if (db.revision !== before) await persist(db)
    await write(f)
    await event(s, r.action, result, db)
    return { ...(await payloadFinance(s, db, f)), result }
  })
}
export async function finBlob(id) {
  const found = await sql('SELECT content FROM spl_projects.fin_blobs WHERE id=?').get(id)
  if (!found) throw new Issue('Nema datoteke.', 404)
  return Buffer.from(found.content)
}
export async function financeHttp(req, res, path, s, { body, validateFile, send }) {
  const confirmSession = async () => {
    const active = await session(req)
    if (!active || active.key !== s.key || active.uid !== s.uid || active.temporary)
      throw new Issue('Prijavi se ponovno.', 401)
  }
  const { db, f } = await transaction(async () => {
    await confirmSession()
    return openFinance(s)
  }, false)
  async function logAccess(action, result) {
    await transaction(async () => {
      await confirmSession()
      const current = await openFinance(s)
      await event(s, action, result, current.db)
    })
  }
  const parts = path.split('/'),
    op = parts[2],
    id = parts[3]
  const filename = (name, type, content, inline = false) => {
    res.writeHead(200, {
      'Content-Type': type,
      'Content-Disposition':
        (inline ? 'inline' : 'attachment') +
        "; filename*=UTF-8''" +
        encodeURIComponent(name).replace(/'/g, '%27'),
      'Content-Length': content.length,
      'Content-Security-Policy': "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox",
    })
    res.end(content)
  }
  if (req.method === 'GET') {
    if (!op) return send(await payloadFinance(s, db, f))
    if (op === 'sources') return send(sources(f, db, id))
    if (op === 'file') {
      const meta = f.attachments.find((x) => x.id === id)
      if (!meta) throw new Issue('Nema datoteke.', 404)
      await logAccess('download', { id })
      return filename(meta.name, meta.type, await finBlob(id), meta.target === 'logo')
    }
  }
  if (req.method !== 'POST' || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']))
    throw new Issue('Privatna financijska evidencija.', 403)
  if (op === 'upload') {
    const buf = await body(req, 10 * 1024 * 1024)
    const meta = validateFile({ headers: { ...req.headers, 'x-kind': 'document' } }, buf)
    const data = {
      actor: req.headers['x-actor'],
      version: Number(req.headers['x-version']),
      key: req.headers['x-key'],
      id: req.headers['x-target'],
      action: req.headers['x-key'] === 'logo' ? 'logo' : 'attach',
    }
    return send(await saveFinance(s, data, { buf, meta }, confirmSession))
  }
  if (req.headers['content-type'] !== 'application/json') throw new Issue('Pogrešan tip zahtjeva.')
  let data
  const raw = await body(req, 650000)
  try {
    data = JSON.parse(raw)
  } catch {
    throw new Issue('Neispravan zahtjev.')
  }
  if (!data || typeof data.action !== 'string') throw new Issue('Neispravan zahtjev.')
  if (data.actor !== s.uid) throw new Issue('Provjeri korisnika.', 403)
  if (!op) {
    // Prethodni dokumenti ostaju u arhivi. Portal izrađuje samo ponude.
    const action = data.action
    if (
      ![
        'record',
        'cancelPayment',
        'removeRecord',
        'removeOffers',
        'removePartner',
        'removeItem',
        'removeMail',
        'removeAttachment',
        'pay',
        'grant',
        'settings',
        'partner',
        'item',
        'offer',
        'draft',
        'issue',
        'decision',
        'discard',
        'archive',
        'email',
        'approveMail',
        'logo',
      ].includes(action)
    )
      throw new Issue('Ova radnja nije dostupna u evidenciji.', 403)
    if (
      (['draft', 'offer'].includes(action) && (data.kind !== 'offer' || data.ref)) ||
      (['issue', 'decision', 'discard'].includes(action) &&
        !f.docs.some((d) => d.id === data.id && d.kind === 'offer'))
    )
      throw new Issue('U portalu je moguće izraditi samo ponudu.', 403)
    return send(await saveFinance(s, data, null, confirmSession))
  }
  if (op === 'export') {
    if (data.format === 'accountant') throw new Issue('Ta opcija više nije dostupna.', 403)
    if (data.format === 'prepare') throw new Issue('eRačuni se izdaju u vanjskom sustavu.', 403)
    const { exportFile } = await import('./fin-export.js')
    const result = await exportFile(f, db, data, finBlob)
    await logAccess('export-' + data.format, {
      id: (data.ids || []).join(',') || 'sve',
      digest: hash(result.name),
    })
    return filename(result.name, result.type, result.content)
  }
  throw new Issue('Nepoznata financijska radnja.', 404)
}
