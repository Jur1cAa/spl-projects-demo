import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'

for (const k of ['DATABASE_URL', 'RENDER', 'RENDER_SERVICE_ID', 'SPL_PUSH_CONTACT']) delete process.env[k]
Object.assign(process.env, {
  NODE_ENV: 'test',
  HOST: '127.0.0.1',
  PORT: '0',
  SPL_DATA: mkdtempSync(join(tmpdir(), 'spl-ikone-')),
  SPL_INITIAL_PASSWORD: randomBytes(20).toString('hex'),
})
const { server } = await import('./server.js')
if (!server.listening) await once(server, 'listening')
after(() => server.close())
const resource = async (path, type) => {
  const request = await fetch('http://127.0.0.1:' + server.address().port + path)
  assert.equal(request.status, 200, path)
  assert.equal(request.headers.get('content-type').split(';')[0], type)
  return Buffer.from(await request.arrayBuffer())
}
async function png(path, size) {
  const data = await resource(path, 'image/png')
  assert.equal(data.subarray(0, 8).toString('hex'), '89504e470d0a1a0a')
  assert.equal(data.readUInt32BE(16), size)
  assert.equal(data.readUInt32BE(20), size)
  return data
}

test('Ikone portala i instalirane aplikacije rade i prije prijave, uz isti identitet aplikacije', async () => {
  const html = (await resource('/', 'text/html')).toString()
  const manifest = '/icons/manifest.webmanifest'
  const data = await resource(manifest, 'application/manifest+json')
  const app = JSON.parse(data)
  assert.equal(app.theme_color, '#111111')
  assert.equal(app.id, '/')
  assert.equal(app.start_url, '/')
  assert.equal(app.scope, '/')
  assert.equal(app.display, 'standalone')
  assert(html.includes('href="' + manifest + '"'))
  assert(html.includes('name="theme-color" content="' + app.theme_color + '"'))
  for (const [file, size] of [
    ['icon-32.png', 32],
    ['apple-touch-icon.png', 180],
  ]) {
    assert(html.includes('href="/icons/' + file + '"'))
    await png('/icons/' + file, size)
  }
  assert(html.includes('href="/icons/favicon.ico"'))
  const ico = await resource('/icons/favicon.ico', 'image/x-icon')
  assert.equal(ico.readUInt16LE(2), 1)
  assert.equal(ico.readUInt16LE(4), 3)
  assert.deepEqual(ico, await resource('/favicon.ico', 'image/x-icon'))
  assert.deepEqual(data, await resource('/app.webmanifest', 'application/manifest+json'))
  for (const size of [192, 512]) {
    const regular = app.icons.find(
      (i) => i.sizes === size + 'x' + size && (!i.purpose || i.purpose === 'any'),
    )
    assert.deepEqual(await png(regular.src, size), await png('/icon' + size + '.png', size))
  }
  const adaptive = app.icons.find((i) => i.purpose === 'maskable' && i.sizes === '512x512')
  await png(adaptive.src, 512)
})

test('Push koristi novu ikonu i zasebnu oznaku za statusnu traku bez stvarnog slanja', async () => {
  const worker = (await resource('/sw.js', 'text/javascript')).toString()
  const handlers = {}
  let notice
  const self = {
    addEventListener(type, cb) {
      handlers[type] = cb
    },
    registration: {
      showNotification: async (_, data) => {
        notice = data
      },
    },
  }
  runInNewContext(worker, { self })
  handlers.push({ waitUntil() {} })
  assert.equal(notice.icon, '/icons/icon-192.png')
  await png(notice.icon, 192)
  await png(notice.badge, 96)
})
