import { financeHttp, financeRole, revokeFinance, syncRemovedMaterial } from './fin-store.js'
import http from 'node:http'
import { render } from './database.js'
import { readFileSync, existsSync } from 'node:fs'
import { randomUUID } from 'node:crypto'
import { extname } from 'node:path'
import { change, view, Issue } from './model.js'
import { today } from './public/calendar.js'
import {
  loadState,
  health,
  persist,
  session,
  authenticate,
  signIn,
  logout,
  password,
  revoke,
  disable,
  subscribe,
  subscribed,
  publicKey,
  publish,
  previewAs,
  transaction,
  putFile,
  getFile,
  removeFile,
  accountList,
  nickname,
  nicknameList,
  setNickname,
  forgetNickname,
  verifyCurrent,
} from './storage.js'

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain',
  '.zip': 'application/zip',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
}
// Podrži instalirane primjerke portala i preglednike koji traže ikone na korijenskoj adresi.
const iconAliases = new Map([
  ['/app.webmanifest', 'icons/manifest.webmanifest'],
  ['/icon192.png', 'icons/icon-192.png'],
  ['/icon512.png', 'icons/icon-512.png'],
  ['/favicon.ico', 'icons/favicon.ico'],
  ['/apple-touch-icon.png', 'icons/apple-touch-icon.png'],
])
const source = 'spl-portal.zip'
const requireAuth = (s) => {
  if (!s || s.temporary) throw new Issue('Prijavi se za nastavak.', 401)
}
const allow = (ok) => {
  if (!ok) throw new Issue('Nemaš dozvolu za ovu radnju.', 403)
}
async function body(req, limit) {
  const chunks = []
  let size = 0
  for await (const part of req) {
    size += part.length
    if (size > limit) throw new Issue('Datoteka je prevelika.', 413)
    chunks.push(part)
  }
  return Buffer.concat(chunks)
}
function validateFile(req, buf) {
  const kind = req.headers['x-kind']
  const site = req.headers['x-site']
  let name = ''
  try {
    name = decodeURIComponent(req.headers['x-filename'] || '').trim()
  } catch {}
  if (!name || name.length > 200 || /[\\/\\\x00-\x1f]/.test(name) || !['photo', 'document'].includes(kind))
    throw new Issue('Provjeri naziv datoteke.')
  const ext = extname(name).toLowerCase()
  const head = buf.subarray(0, 12).toString('hex')
  const jpg = head.startsWith('ffd8ff')
  const png = head.startsWith('89504e470d0a1a0a')
  const webp = head.startsWith('52494646') && head.endsWith('57454250')
  const image = jpg ? 'image/jpeg' : png ? 'image/png' : webp ? 'image/webp' : null
  const pdf = head.startsWith('255044462d')
  const zip = head.startsWith('504b0304')
  const formats = {
    '.pdf': pdf,
    '.dwg': head.startsWith('41433130'),
    '.dxf': /^\s*0\s+SECTION/i.test(buf.subarray(0, 100).toString()),
    '.xlsx': zip,
    '.docx': zip,
    '.zip': zip,
    '.png': png,
    '.jpg': jpg,
    '.jpeg': jpg,
    '.webp': webp,
  }
  if (!formats[ext] || (!image && kind === 'photo'))
    throw new Issue('Nepodržana vrsta datoteke ili pogrešna ekstenzija.')
  return {
    id: randomUUID(),
    name,
    site,
    kind,
    size: buf.length,
    type: image || (pdf ? 'application/pdf' : 'application/octet-stream'),
  }
}
function canDownload(db, s) {
  return Boolean(
    s &&
      !s.temporary &&
      s.owner === s.uid &&
      (s.uid === 'admin' || (db.sample && db.people.some((p) => p.id === s.uid && p.role === 'director'))),
  )
}
async function payload(db, s) {
  if (!s) return { login: true }
  if (s.temporary) return { temporary: true, temporaryId: s.uid }
  const out = view(db, s.uid)
  return {
    ...out,
    nickname: s.owner === s.uid ? await nickname(s.uid) : '',
    ...(out.director ? { loginNames: await nicknameList() } : {}),
    financeAccess: await financeRole(db, s),
    today: today(),
    publicKey,
    subscribed: await subscribed(s),
    download: canDownload(db, s) && existsSync('public/' + source),
    profiles: db.sample && s.owner === 'admin' ? db.people : [],
    accounts: out.director ? await accountList() : [],
    preview: db.sample && s.owner === 'admin',
    acting: s.owner !== s.uid,
  }
}
async function api(req, res, s, data, blob, notify) {
  const db = await loadState()
  if (!data) return payload(db, s)
  if (data.action === 'logout') {
    await logout(req, res, s)
    return { login: true }
  }
  if (data.action === 'login') {
    const uid = await authenticate(db, data.username, data.password)
    await logout(req, res, s)
    return payload(db, await signIn(req, res, uid))
  }
  if (data.action === 'password') {
    if (!s || s.uid !== data.actor) throw new Issue('Prijavi se ponovno.', 401)
    allow(s.uid === s.owner)
    if (!s.temporary) await verifyCurrent(s.uid, data.current)
    await password(s.uid, data.password)
    return payload(db, await signIn(req, res, s.uid))
  }
  requireAuth(s)
  if (s.uid !== data.actor) throw new Issue('Račun se promijenio. Osvježi prikaz.', 409)
  const { action, id } = data
  if (action === 'preview') await previewAs(db, s, id)
  else if (action === 'subscribe') await subscribe(s, data.sub)
  else if (action === 'access') {
    const user = db.people.find((p) => p.id === id)
    const { director } = view(db, s.uid)
    allow(director && user && id !== s.uid && (s.uid === 'admin' || user.role !== 'director'))
    if (db.revision !== data.revision) throw new Issue('Podaci su promijenjeni. Osvježi prikaz.', 409)
    if (data.disable) {
      await disable(id)
      await revokeFinance(id, db, s)
    } else {
      if (data.nickname !== undefined) await setNickname(id, data.nickname)
      if (!(await nickname(id))) throw new Issue('Prvo upiši nadimak zaposlenika.')
      await password(id, data.password, true)
    }
    db.revision++
    await persist(db)
  } else {
    const before = action === 'person' ? db.people.find((p) => p.id === id)?.role : null
    const material =
      action === 'removeRequest' && db.requests.some((r) => r.id === id && r.group === 'material')
    const events = change(db, s.uid, data, today(), blob?.meta)
    if (material) await syncRemovedMaterial(db, s, id, data.rowIndex)
    if (blob) await putFile(blob.meta.id, blob.buf)
    if (action === 'removeFile') await removeFile(id)
    if (action === 'person') {
      // Promjena podataka i dodjela jedinstvenog nadimka prolaze ili padaju zajedno.
      const target = id || db.people.at(-1).id
      const old = await nickname(target)
      if (!old || data.nickname !== undefined) {
        await setNickname(target, data.nickname)
        if (old && old !== (await nickname(target)) && target !== s.uid) await revoke(target)
      }
    }
    if (action === 'retire') {
      await disable(id)
      await forgetNickname(id)
      await revokeFinance(id, db, s)
    }
    if (before && before !== data.role) {
      await revoke(id)
      await revokeFinance(id, db, s)
    }
    await persist(db)
    for (const event of events) notify.add(event.to)
  }
  return payload(db, s)
}

export const server = http
  .createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; base-uri 'none'; form-action 'self'; object-src 'none'; frame-ancestors 'self'",
    )
    const send = (data, status = 200) => {
      res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(data))
    }
    try {
      const path = req.url.split('?')[0]
      if (path === '/fin' || path.startsWith('/fin/')) {
        const account = await session(req)
        requireAuth(account)
        return await financeHttp(req, res, path, account, { body, validateFile, send })
      }
      if (req.method === 'POST') {
        allow(!['cross-site', 'same-site'].includes(req.headers['sec-fetch-site']))
        let data, blob
        if (path === '/upload') {
          requireAuth(await session(req))
          const buf = await body(req, 20 * 1024 * 1024)
          blob = { buf, meta: validateFile(req, buf) }
          data = { action: 'upload', site: blob.meta.site, actor: req.headers['x-actor'] }
        } else if (path === '/api') {
          allow(req.headers['content-type'] === 'application/json')
          const raw = await body(req, 65536)
          try {
            data = JSON.parse(raw)
          } catch {
            throw new Issue('Neispravan zahtjev.')
          }
          if (!data || typeof data.action !== 'string') throw new Issue('Neispravan zahtjev.')
          if (data.action === 'testPush') {
            const s = await session(req)
            requireAuth(s)
            allow(s.uid === data.actor && s.owner === s.uid && (await subscribed(s)))
            if (!(await publish(s.uid, s.key)))
              throw new Issue('Push usluga nije potvrdila slanje. Provjeri dozvole i pretplatu.')
            return send({ ok: true })
          }
        } else throw new Issue('Nije pronađeno.', 404)
        const notify = new Set()
        const result = await transaction(async () => api(req, res, await session(req), data, blob, notify))
        for (const to of notify) publish(to).catch(() => console.warn('Neuspjela push obavijest.'))
        return send(result)
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') throw new Issue('Nepoznata metoda.', 405)
      // Često Renderovo ispitivanje rada procesa ne bi trebalo održavati Neon stalno budnim.
      if (path === '/livez') return send({ ok: true })
      if (path === '/healthz') {
        const ok = await health().catch(() => false)
        return send({ ok }, ok ? 200 : 503)
      }
      if (path === '/api')
        return send(
          await transaction(async () => {
            const current = await session(req)
            return current ? payload(await loadState(), current) : { login: true }
          }, false),
        )
      if (path === '/sync') {
        const s = await session(req)
        requireAuth(s)
        const db = await loadState()
        return send({
          revision: db.revision,
          uid: s.uid,
          today: today(),
          unread: view(db, s.uid).alerts.filter((a) => !a.read).length,
        })
      }
      if (path.startsWith('/file/')) {
        const s = await session(req)
        requireAuth(s)
        const file = view(await loadState(), s.uid).files.find((f) => f.id === path.slice(6))
        allow(file)
        const content = await getFile(file.id)
        if (!content) throw new Issue('Nije pronađeno.', 404)
        const disp = file.kind === 'photo' ? 'inline' : 'attachment'
        res.writeHead(200, {
          'Content-Type': file.type,
          'Content-Disposition':
            disp + "; filename*=UTF-8''" + encodeURIComponent(file.name).replace(/'/g, '%27'),
          'Content-Length': content.length,
          'Content-Security-Policy': "default-src 'none'; sandbox",
        })
        return res.end(content)
      }
      const asset = path === '/' ? 'index.html' : iconAliases.get(path) || path.slice(1)
      if (extname(asset) === '.zip') {
        const s = await session(req)
        allow(asset === source && canDownload(await loadState(), s))
        res.setHeader('Content-Disposition', 'attachment; filename="SPL-Projects-Update.zip"')
      }
      if (
        !/^(?:[a-zA-Z0-9-]+\.[a-z0-9]+|icons\/[a-zA-Z0-9-]+\.(?:ico|png|svg|webmanifest))$/.test(asset) ||
        !mime[extname(asset)] ||
        !existsSync('public/' + asset)
      )
        throw new Issue('Nije pronađeno.', 404)
      const file = readFileSync('public/' + asset)
      res.writeHead(200, { 'Content-Type': mime[extname(asset)], 'Content-Length': file.length })
      res.end(file)
    } catch (e) {
      res.removeHeader('Set-Cookie')
      if (!(e instanceof Issue)) {
        console.error('Pogreška pri obradi zahtjeva.', /^[A-Z0-9_]{2,36}$/.test(e?.code) ? e.code : '')
      }
      send({ error: e instanceof Issue ? e.message : 'Spremanje nije uspjelo.' }, e.status || 500)
    }
  })
  .listen(Number(process.env.PORT || 3000), process.env.HOST || (render ? '0.0.0.0' : '127.0.0.1'), () =>
    console.log('SPL Projects • Portal'),
  )
