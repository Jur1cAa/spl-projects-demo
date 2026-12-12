// Ovaj postupak pokreće vlastiti lokalni ogledni portal, nikad priloženi URL ili bazu.
import { chromium } from 'playwright-core'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createServer } from 'node:net'
import { strict as assert } from 'node:assert'
const dir = mkdtempSync(join(tmpdir(), 'spl-qa-'))
console.log('Rezultati', dir)
const testPort = createServer().listen(0, '127.0.0.1')
await once(testPort, 'listening')
const port = testPort.address().port
testPort.close()
const child = spawn(process.execPath, ['demo-finance.js'], {
  env: { ...process.env, PORT: String(port) },
  stdio: ['ignore', 'pipe', 'inherit'],
})
const browser = await chromium.launch({ executablePath: process.env.SPL_CHROMIUM || '/usr/bin/chromium' })
const page = await browser.newPage({ viewport: { width: 1360, height: 960 }, locale: 'hr-HR' })
const url = 'http://127.0.0.1:' + port
const errors = []
page.on('pageerror', (err) => {
  errors.push(err.message)
  console.error(err.message)
})
page.on('response', (resp) => {
  if (resp.status() >= 400) console.log(resp.status(), resp.url())
})
page.setDefaultTimeout(4500)
const $ = (s) => page.locator(s).first()
const form = 'dialog[open] form '
const btn = (a, id) => '[data-f="' + a + '"]' + (id ? '[data-id="' + id + '"]' : '') + ':visible'
const click = async (a, id) => {
  await $(btn(a, id)).click()
  await idle()
}
const idle = async () => {
  await page.waitForSelector('#fin:not([aria-busy])', { timeout: 35000 })
  const msg = await $('dialog[open] .ferror:not(:empty)').count()
  if (msg) throw Error(await $('dialog[open] .ferror').innerText())
}
const tab = (key) => click('tab', key)
const dialogClick = async (a, id) => {
  await $('dialog[open] ' + btn(a, id)).click()
  await idle()
}
const field = (name) => $(form + '[name="' + name + '"]')
const fill = async (params) => {
  for (const [k, v] of Object.entries(params)) await field(k).fill(v)
}
const send = async (params) => {
  await fill(params || {})
  await $(form + 'button[type=submit]').click()
  await idle()
}
const select = (n, v) => field(n).selectOption(v)
const close = () => dialogClick('close')
const download = async (key, task) => {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30000 }), task()])
  const ext = download.suggestedFilename().split('.').pop()
  await download.saveAs(join(dir, key + '.' + ext))
  assert.ok(readFileSync(join(dir, key + '.' + ext)).length > 100)
}
const shot = async (n) => page.screenshot({ path: join(dir, n + '.png') })
const size = (width, height = 870) => page.setViewportSize({ width, height })
const checkWidth = async () => {
  const bad = await page.evaluate(() =>
    [document.documentElement, ...document.querySelectorAll('#fin dialog[open], #fin .fmain, #fin .fbody')]
      .filter((e) => e.scrollWidth - e.clientWidth > 2)
      .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
  )
  assert.deepEqual(bad, [])
}
const issue = async () => {
  assert.doesNotMatch(await $('dialog[open]').innerText(), /nacrt/i)
  assert.match(await $('.paper h2').innerText(), /Ponuda P-/)
  assert.ok(
    await $('dialog[open] .test-mark')
      .innerText()
      .then((x) => x.startsWith('TESTNA PONUDA')),
  )
}
try {
  await new Promise((ok, no) => {
    const timer = setTimeout(() => no(Error('Ogledna baza se nije otvorila.')), 9000)
    child.once('exit', () => no(Error('Greška pri pokretanju')))
    child.stdout.on('data', (x) => {
      if (x.toString().includes('SPL Projects • Portal')) {
        clearTimeout(timer)
        ok()
      }
    })
  })
  await page.goto(url)
  await page.fill('input[name=username]', 'petra.maric@spl.example')
  await page.fill('input[name=password]', 'Primjer2026!')
  await page.click('button[type=submit]')

  await page.click('[data-val=staff]')
  await page.click('[data-do=staffTab][data-val=report]')
  const staff = await (await page.context().request.get(url + '/api')).json()
  const day = staff.today
  const prev = new Date(Date.parse(day.slice(0, 7) + '-01T12:00Z') - 86400000).toISOString().slice(0, 10)
  const count = staff.people.length
  assert.equal(await page.locator('[data-person-hours]').count(), count)
  const minutes = staff.shifts
    .filter((s) => s.day.slice(0, 7) === day.slice(0, 7))
    .reduce((acc, r) => acc + (r.worked || 0), 0)
  await $('[data-person-hours] summary').click()
  await shot('sati')
  for (const w of [320, 390, 765, 980, 1360]) {
    await size(w)
    await checkWidth()
    if (w === 390) await shot('sati-mobitel')
  }
  await $('[data-hours-filter=person]').selectOption('p0')
  assert.equal(await page.locator('[data-person-hours][open]').count(), 1)
  await $('[data-hours-filter=month]').fill(prev.slice(0, 7))
  assert.equal(await $('[data-hours-filter=to]').inputValue(), prev)
  await $('[data-hours-filter=from]').fill(prev)
  await $('[data-hours-filter=to]').fill(day)
  await $('[data-hours-filter=month]').fill(day.slice(0, 7))
  await $('[data-hours-filter=person]').selectOption('')
  await download('sati', () => page.click('[data-do=hoursExport]'))
  assert.ok(
    readFileSync(join(dir, 'sati.csv'), 'utf8')
      .trim()
      .endsWith('"' + minutes + '"'),
  )
  await page.evaluate(() => {
    window.print = () => {
      window.printStarted = true
    }
  })
  await page.click('[data-do=hoursPrint]')
  assert.equal(await page.locator('[data-person-hours][open]').count(), count)
  assert.ok(await page.evaluate(() => window.printStarted))
  await page.pdf({ path: join(dir, 'sati.pdf'), format: 'A4', printBackground: true })
  console.log('Izvještaj sati, filtri, ukupni zbroj u minutama, CSV i ispis')

  await page.click('[data-val=finance]')
  await $('.ftabs').waitFor()
  await page.evaluate(() => document.fonts.ready)
  await shot('pregled')
  for (const w of [320, 390, 765, 980, 1360]) {
    await size(w)
    for (const key of ['docs', 'partners', 'catalog', 'records', 'settings', 'home']) {
      if (w < 961) await $('[data-section]').selectOption(key)
      else await tab(key)
      await checkWidth()
    }
    if (w === 390) await shot('mobitel')
  }
  console.log('6 odjeljaka na 5 širina')

  await click('allOpen')
  await click('clear')
  const old = await (await page.context().request.get(url + '/fin')).json()
  for (const prior of [old.docs.find((x) => x.kind === 'invoice' && x.number), old.costs[0]]) {
    await click('recordView', prior.id)
    await dialogClick(prior.kind === 'invoice' ? 'open' : 'costView', prior.id)
    await close()
  }
  await tab('home')
  const current = async () => await (await page.context().request.get(url + '/fin')).json()
  const example = 'Čelik i struja d.o.o.'
  await click('record', 'out')
  await fill({ name: example, amount: '319,41', date: prev, due: day })
  await send()
  const created = (await current()).entries[0]
  assert.equal(created.gross, 31941)
  assert.equal(created.direction, 'out')
  assert.equal(await $('input[name=month]').inputValue(), prev.slice(0, 7))
  await click('settle', created.id)
  await send({ amount: '19,40', date: prev })
  assert.match(await $('dialog[open]').innerText(), /300,01/)
  await dialogClick('settle')
  assert.match(await field('amount').inputValue(), /300[.,]01/)
  await send({ date: day })
  assert.match(await $('dialog[open]').innerText(), /Plaćeno/i)
  await dialogClick('cancelPayment')
  await send()
  await dialogClick('settle')
  await send()
  await close()
  await click('shiftMonth', '1')
  assert.equal(await $('input[name=month]').inputValue(), day.slice(0, 7))
  assert.match(await $('.fmain').innerText(), /Čelik i struja/)
  await size(375, 805)
  await click('record', 'in')
  await fill({ name: 'celik' })
  await shot('pretraga')
  await dialogClick('suggestParty', created.partnerId)
  assert.equal(await field('name').inputValue(), example)
  await fill({ amount: '113,22' })
  await $('[data-already]').check()
  await checkWidth()
  await shot('unos')
  await send()
  const result = await current()
  const inc = result.entries[0]
  assert.equal(inc.direction, 'in')
  assert.equal(inc.partnerId, created.partnerId)
  assert.equal(result.payments.find((p) => p.target === inc.id).date, day)
  await checkWidth()
  await shot('evidencija-mobitel')
  await size(1360)
  await click('recordView', inc.id)
  await dialogClick('record')
  await send({ amount: '118,22' })
  await click('settle', inc.id)
  assert.match(await field('amount').inputValue(), /^5([.,]00)?$/)
  await send()
  await close()
  await click('record', 'in')
  await fill({ name: example, amount: '118,22' })
  await $(form + 'button[type=submit]').click()
  await $('[data-duplicate]:visible').waitFor()
  await field('confirmDuplicate').check()
  await send()
  await click('recordView', (await current()).entries[0].id)
  await dialogClick('removeRecord')
  await send()
  await click('allMonths')
  await $('[data-filter][name=keyword]').fill('celik')
  assert.equal(await page.locator('.rline').count(), 2)
  await $('[data-filter][name=direction]').selectOption('out')
  assert.equal(await page.locator('.rline').count(), 1)
  await click('clear')
  await click('allMonths')
  await shot('evidencija')
  console.log('Izlazni i ulazni računi, promjena mjeseca, pretraga, uplate, ispravak, duplikat i uklanjanje')

  await tab('partners')
  await click('partner')
  await send({ name: 'Primjer Čavle d.o.o.', city: 'Čavle', email: 'kupac@test.example' })
  await tab('catalog')
  await click('item')
  await send({ code: 'TEST', name: 'Instalacija svjetiljki', unit: 'h', price: '12,50', kpd: '432100' })
  await tab('docs')
  await click('new', 'offer')
  await select('partnerId', { index: 1 })
  await fill({ conditions: '30 % predujma, ostatak po završetku radova' })
  await fill({ q: 'svjetilj' })
  await dialogClick('pick')
  await fill({ qty: '10', discount: '10' })
  assert.doesNotMatch(await $('dialog[open]').innerText(), /nacrt/i)
  await shot('izrada-ponude')
  assert.match(await $('.flive-sum').innerText(), /140,63/)
  await send()
  await issue()
  await dialogClick('accept')

  assert.equal(await page.locator('[data-f=convert]').count(), 0)
  assert.match(await $('.fviewer').innerText(), /ostatak po završetku radova/)
  await $('dialog[open] summary:text-is("Prilozi")').click()
  await dialogClick('upload')
  await field('file').setInputFiles('public/icon192.png')
  await send()
  assert.equal(await page.locator('dialog[open] .fin-file').count(), 1)
  assert.match(await $('.fviewer').innerText(), /140,63/)
  await shot('ponuda')

  await page.pdf({ path: join(dir, 'ispis.pdf'), preferCSSPageSize: true, printBackground: true })
  for (const ext of ['pdf', 'html', 'xlsx', 'docx']) {
    await download('ponuda', async () => {
      await $('dialog[open] [data-id$="|' + ext + '"]').click()
      await idle()
    })
  }
  await dialogClick('mail')
  await send()
  await dialogClick('approveMail')
  await download('posta', () => dialogClick('export'))
  await close()
  console.log('Partner, cjenik, ponuda, zaključivanje i prilog, izvoz i odobrenje poruke')
  await $('[data-filter][name=keyword]').fill('Čavle')
  assert.equal(await page.locator('[data-check]').count(), 1)
  await $('[data-all]').check()
  await $('[name=batch]').selectOption('HTML')
  await download('skupno', () => click('batch'))
  await $('[name=batch]').selectOption('Arhiviraj')
  await click('batch')
  await click('archive', 'yes')
  assert.equal(await page.locator('[data-check]').count(), 1)
  await tab('settings')
  assert.doesNotMatch(await $('.fmain').innerText(), /Izvoz i arhiva|Raniji zapisi|Provjera INV24 arhive/)
  await click('settings')
  await $('dialog[open] summary:text-is("Izgled i tekstovi")').click()
  await select('offerTemplate', 'Vlastiti')
  await send({ color: '#344478' })
  await click('upload')
  await field('file').setInputFiles('public/icon192.png')
  await send()
  await click('grant', 'p1')
  await select('access', 'read')
  await send()
  console.log('Postavke i arhiva ponuda')
  await size(375, 805)
  await $('[data-section]').selectOption('home')
  await click('new', 'offer')
  await select('partnerId', { index: 1 })
  await checkWidth()
  await fill({ name: 'Ispitivanje', price: '250' })
  await send()
  await checkWidth()
  await issue()
  await shot('mobilna-ponuda')
  await dialogClick('copy')
  await checkWidth()
  await send()
  await issue()
  await close()
  // Isti HTTP put kao kroz portal. Klijentima se ne vjeruje oko identiteta ni ovlasti.
  const request = page.context().request
  const fresh = async () => await (await request.get(url + '/fin')).json()
  const api = async (client, action, data = {}) => {
    const user = await (await client.get(url + '/api')).json()
    const r = await client.post(url + '/api', {
      data: { action, actor: user.me?.id || user.temporaryId, revision: user.revision, ...data },
    })
    assert.equal(r.status(), 200)
    return await r.json()
  }
  const pageFor = async (username, pass) => {
    const pg = await browser.newPage()
    const client = pg.context().request
    const noAuth = await client.get(url + '/fin')
    assert.equal(noAuth.status(), 401)
    const login = await api(client, 'login', { username, password: pass })
    assert.ok(login.temporary)
    assert.equal((await client.get(url + '/fin')).status(), 401)
    await api(client, 'password', { password: 'TestnaPromjena1!' })
    await pg.goto(url)
    await pg.locator('nav').waitFor()
    return pg
  }
  const admin = await pageFor('admin', 'admin')
  const password = 'PocetnaTestna1!'
  for (const id of ['p0', 'p1']) await api(request, 'access', { id, password })
  const worker = await pageFor('marko.horvat@spl.example', password)
  const lead = await pageFor('ivan.kovac@spl.example', password)
  const head = await fresh()
  const docId = head.docs.find((x) => x.kind === 'invoice' && x.number).id
  const fid = head.attachments[0].id
  const noAccess = async (pg) => {
    const client = pg.context().request
    assert.ok(!JSON.stringify(await (await client.get(url + '/api')).json()).includes('Primjer Čavle'))
    for (const path of ['/fin', '/fin/sources/s0', '/fin/file/' + fid]) {
      assert.equal((await client.get(url + path)).status(), 403)
    }
    for (const path of ['/fin', '/fin/export', '/fin/upload']) {
      const res = await client.post(url + path, {
        data: { action: 'export', actor: 'p2', ids: [docId], format: 'html' },
      })
      assert.equal(res.status(), 403)
    }
  }
  for (const pg of [worker, admin]) {
    assert.equal(await pg.locator('[data-val=finance]').count(), 0)
    await noAccess(pg)
  }
  for (const pg of [worker, lead]) assert.equal(await pg.locator('[data-val=staff]').count(), 0)
  await lead.click('[data-val=finance]')
  await lead.locator('.ftabs').waitFor()
  assert.equal(await lead.locator('[data-f=new]').count(), 0)
  const reader = lead.context().request
  assert.equal((await reader.get(url + '/fin/file/' + fid)).status(), 200)
  assert.equal(
    (
      await reader.post(url + '/fin', {
        data: { actor: 'p1', action: 'pay', target: docId, version: head.revision },
      })
    ).status(),
    403,
  )
  const mod = (data) => request.post(url + '/fin', { data: { actor: 'p2', version: head.revision, ...data } })
  assert.equal((await mod({ action: 'grant', id: 'p0', access: 'read' })).status(), 400)
  assert.equal((await mod({ action: 'grant', id: 'p1', access: '' })).status(), 200)
  await noAccess(lead)
  const now = await fresh()
  const template = now.docs.find((x) => !x.number && !x.discarded && x.kind === 'offer')
  // Stari nacrt s prethodnim logotipom zahtijeva ponovni pregled.
  assert.equal((await mod({ action: 'issue', id: template.id, version: now.revision })).status(), 400)
  for (const request of [
    { action: 'draft', kind: 'invoice' },
    { action: 'issue', id: docId },
    { action: 'cost' },
    { action: 'generate' },
  ])
    assert.equal((await mod({ ...request, version: now.revision })).status(), 403)
  const renewed = await mod({ ...template, action: 'draft', version: now.revision })
  assert.equal(renewed.status(), 200)
  const latest = await renewed.json()
  const requestIssue = () => mod({ action: 'issue', id: template.id, version: latest.revision })
  const responses = await Promise.all([requestIssue(), requestIssue()])
  assert.deepEqual(responses.map((r) => r.status()).sort(), [200, 409])
  const after = await fresh()
  assert.equal(
    after.docs.filter((x) => x.kind === 'offer' && x.number).length,
    now.docs.filter((x) => x.kind === 'offer' && x.number).length + 1,
  )
  const before = await (await request.get(url + '/api')).json()
  await api(request, 'access', { id: 'p1', password })
  await page.reload()
  await page.click('[data-val=finance]')
  await click('new', 'offer')
  await fill({ name: 'Nespremljen redak', price: '12,01' })
  await api(request, 'access', { id: 'p1', password })
  await page.waitForTimeout(5400)
  assert.equal(await field('name').inputValue(), 'Nespremljen redak')
  await close()
  assert.ok((await (await request.get(url + '/api')).json()).revision > before.revision)
  console.log('HTTP provjere uloga, opoziva, istodobnog izdavanja i očuvanja obrasca nakon sinkronizacije')

  assert.deepEqual(errors, [])
  console.log('Mobilni unos i kopiranje. Sve prošlo.')
} catch (err) {
  console.error(
    await $('body')
      .innerText()
      .then((s) => s.slice(-540)),
  )
  await shot('greska')
  throw err
} finally {
  child.kill()
  await browser.close()
}
