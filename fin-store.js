import { sql, loadState, persist, transaction, session } from './storage.js'
import { Issue } from './model.js'
import { today } from './public/calendar.js'
import { access, initial, financeView, sources, transact, hash } from './finance.js'

export const loadFinance = () =>
  JSON.parse(sql('SELECT body FROM fin_data WHERE id=1').get()?.body || 'null') || initial()
const write = (f) => sql('INSERT OR REPLACE INTO fin_data(id,body) VALUES(1,?)').run(JSON.stringify(f))
export function financeRole(db, s) {
  if (!s || s.temporary || (!db.sample && s.owner !== s.uid)) return ''
  const role = db.people.find((x) => x.id === s.uid)?.role
  if (role === 'director') return 'director'
  if (role !== 'lead' && s.uid !== 'admin') return ''
  return access(db, loadFinance(), s.uid)
}
export function event(s, action, result, db) {
  const tail = sql('SELECT checksum FROM fin_log ORDER BY seq DESC LIMIT 1').get()?.checksum || ''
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
  sql(
    'INSERT INTO fin_log(stamp,owner,actor,name,action,target,number,digest,prev,checksum) VALUES(?,?,?,?,?,?,?,?,?,?)',
  ).run(...values, hash(values))
}
export function revokeFinance(id, db, s) {
  const f = loadFinance()
  if (!f.grants.some((g) => g.id === id)) return
  f.grants = f.grants.filter((g) => g.id !== id)
  f.revision++
  write(f)
  event(s, 'revoke', { id }, db)
}
export function openFinance(s) {
  const db = loadState(),
    f = loadFinance()
  if (!financeRole(db, s)) throw new Issue('Financije nisu dostupne.', 403)
  return { db, f }
}
export function payloadFinance(s, db, f) {
  const state = financeView(f, db, s.uid, today())
  state.events =
    state.rights === 'director' ? sql('SELECT * FROM fin_log ORDER BY seq DESC LIMIT 200').all() : []
  state.baseVersion = db.revision
  return state
}
export function saveFinance(s, r, file = null) {
  return transaction(() => {
    const { db, f } = openFinance(s)
    if (s.uid !== r.actor) throw new Issue('Promjena računa. Osvježi prikaz.', 409)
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
      sql('INSERT INTO fin_issued(year,number,doc,body) VALUES(?,?,?,?)').run(
        d.year,
        d.number,
        d.id,
        JSON.stringify(d),
      )
    }
    if (file) sql('INSERT INTO fin_blobs VALUES(?,?)').run(file.meta.id, file.buf)
    if (r.action === 'grant') db.revision++
    if (db.revision !== before) persist(db)
    write(f)
    event(s, r.action, result, db)
    return { ...payloadFinance(s, db, f), result }
  })
}
export function finBlob(id) {
  return Buffer.from(sql('SELECT content FROM fin_blobs WHERE id=?').get(id)?.content || [])
}
export async function financeHttp(req, res, path, s, { body, validateFile, send }) {
  const { db, f } = openFinance(s)
  const confirmSession = () => {
    const active = session(req)
    if (!active || active.key !== s.key || active.uid !== s.uid || active.temporary)
      throw new Issue('Prijavi se ponovno.', 401)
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
    if (!op) return send(payloadFinance(s, db, f))
    if (op === 'sources') return send(sources(f, db, id))
    if (op === 'file') {
      const meta = f.attachments.find((x) => x.id === id)
      if (!meta) throw new Issue('Nema datoteke.', 404)
      event(s, 'download', { id }, db)
      return filename(meta.name, meta.type, finBlob(id), meta.target === 'logo')
    }
  }
  if (req.method !== 'POST' || ['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']))
    throw new Issue('Privatna financijska evidencija.', 403)
  if (op === 'upload') {
    const buf = await body(req, 10 * 1024 * 1024)
    confirmSession()
    const meta = validateFile({ headers: { ...req.headers, 'x-kind': 'document' } }, buf)
    const data = {
      actor: req.headers['x-actor'],
      version: Number(req.headers['x-version']),
      key: req.headers['x-key'],
      id: req.headers['x-target'],
      action: req.headers['x-key'] === 'logo' ? 'logo' : 'attach',
    }
    return send(saveFinance(s, data, { buf, meta }))
  }
  if (req.headers['content-type'] !== 'application/json') throw new Issue('Pogrešan tip zahtjeva.')
  let data
  const raw = await body(req, 650000)
  confirmSession()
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
    return send(saveFinance(s, data))
  }
  if (op === 'export') {
    if (data.format === 'accountant') throw new Issue('Ta opcija više nije dostupna.', 403)
    if (data.format === 'prepare') throw new Issue('eRačuni se izdaju u vanjskom sustavu.', 403)
    const snapshot = openFinance(s)
    const { exportFile } = await import('./fin-export.js')
    const result = await exportFile(snapshot.f, snapshot.db, data, finBlob)
    confirmSession()
    openFinance(s)
    event(
      s,
      'export-' + data.format,
      { id: (data.ids || []).join(',') || 'sve', digest: hash(result.name) },
      db,
    )
    return filename(result.name, result.type, result.content)
  }
  throw new Issue('Nepoznata financijska radnja.', 404)
}
