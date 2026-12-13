// Uvijek nova, isključivo lokalna baza. SPL_DATA nikada se ne nasljeđuje.
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { today, add } from './public/calendar.js'
import { asText, terms } from './public/money.js'
// Testovi i ogledni podaci nikad ne otvaraju produkcijsku bazu.
for (const key of ['DATABASE_URL', 'RENDER', 'RENDER_SERVICE_ID', 'SPL_PUSH_CONTACT', 'SPL_INITIAL_PASSWORD'])
  delete process.env[key]
process.env.NODE_ENV = 'test'
process.env.SPL_DATA = mkdtempSync(join(tmpdir(), 'spl-fin-demo-'))
process.env.HOST = '127.0.0.1'
process.env.PORT ||= '3051'
process.argv.push('--sample')
const { password, setNickname } = await import('./storage.js')
const { saveFinance, loadFinance } = await import('./fin-store.js')
const now = today()
const session = { uid: 'p2', owner: 'p2' }
const act = async (action, data) =>
  (await saveFinance(session, { ...data, actor: 'p2', version: (await loadFinance()).revision, action }))
    .result.id
const method = terms[0]
await setNickname('p2', 'petra.maric')
await password('p2', 'Primjer2026!')
const client = async (name, email, role = 'Klijent') =>
  await act('partner', {
    name,
    role,
    email: email + '@firma.example',
    city: 'Zagreb',
    address: 'Ulica primjera 12',
    zip: '10000',
  })
const clients = [
  await client('Volt Gradnja d.o.o.', 'volt'),
  await client('Sjever Test d.o.o.', 'sjever'),
  await client('Studio Iskra d.o.o.', 'iskra'),
]
const supplier = await client('Mreža Primjer d.o.o.', 'mreza', 'Dobavljač')
const sku = await act('item', {
  code: 'M-012',
  type: 'Materijal',
  name: 'Utičnica sa zaštitom',
  unit: 'kom',
  buy: '5,60',
  price: '9,90',
  tax: '25',
  kpd: '27.33.13',
})
await act('item', {
  code: 'M-011',
  type: 'Materijal',
  name: 'Zidni prekidač',
  unit: 'kom',
  buy: '4,62',
  price: '7,20',
  tax: '25',
  kpd: '27.33.11',
})
await act('item', {
  code: 'U-101',
  type: 'Usluga',
  name: 'Elektroinstalacijski radovi',
  unit: 'h',
  buy: '15',
  price: '36',
  tax: '25',
  kpd: '43.21.00',
})
let template
for (const [i, price] of [7650, 11200, 9300, 14600, 10800, 5800, 2450, 1800].entries()) {
  const index = i % 3,
    site = 's' + index
  if (i < 3) {
    await act('project', {
      site,
      partner: clients[index],
      contract: [85000, 65000, 95000][i],
      cost: '14,50',
      rate: '36',
      kpd: '43.21.00',
    })
    const id = await act('work', {
      site,
      name: 'Razvod i spajanje instalacija',
      amount: [32500, 34200, 28600][i],
      kpd: '43.21.00',
      completed: true,
    })
    await act('workState', { id, state: 'approved' })
  }
  const date = add(now, [-154, -123, -93, -62, -35, -16, -7, 0][i])
  const due = i === 6 ? add(now, 4) : add(date, 14)
  const id = await act('draft', {
    kind: 'invoice',
    partnerId: clients[index],
    site,
    date,
    delivery: date,
    time: '11:30',
    method,
    due,
    operator: 'Petra Marić',
    model: 'HR00',
    reference: '2026-' + (i + 1),
    emailText: (await loadFinance()).settings.emailText,
    rows: [
      {
        name: 'Izvedba električnih instalacija · faza ' + (i + 1),
        qty: '1',
        unit: 'kom',
        price,
        tax: '25',
        kpd: '43.21.00',
      },
    ],
  })
  await act('issue', { id })
  template = id
  if (i < 6 || i === 7)
    await act('pay', {
      target: id,
      date: i === 5 ? now : date,
      amount: i === 5 ? '2000' : asText(price * 125),
      method,
    })
  const cost = await act('cost', {
    name: 'Materijal za instalacije',
    kind: 'in',
    supplier,
    site,
    no: 'PR-' + (i + 1),
    category: 'Materijal',
    net: Math.floor(price * (i % 2 ? 0.46 : 0.32)),
    vat: asText(Math.floor(price * (i % 2 ? 0.46 : 0.32)) * 25),
    date,
    due,
  })
  if (i < 7)
    await act('pay', { target: cost, date, amount: asText((await loadFinance()).costs[0].gross), method })
}
await act('work', {
  site: 's0',
  name: 'Dodatna rasvjeta na ulazu',
  vtr: true,
  completed: true,
  kpd: '43.21.00',
  amount: 975,
})
await act('order', { site: 's0', supplier, due: add(now, 3), items: [{ article: sku, qty: '30' }] })
await act('rule', { id: template, start: now, end: add(now, 365), freq: 'month' })
await act('draft', {
  kind: 'offer',
  site: 's0',
  partnerId: clients[0],
  date: now,
  delivery: now,
  time: '12:00',
  method,
  due: add(now, 15),
  operator: 'Petra Marić',
  rows: [
    {
      name: 'Elektroinstalacijski radovi',
      qty: '48',
      unit: 'h',
      price: '36',
      tax: '25',
      kpd: '43.21.00',
      discount: '5',
    },
  ],
})
console.log('Ogledni podaci · ' + process.env.SPL_DATA)
console.log('Lokalni pregled · http://127.0.0.1:' + process.env.PORT + '/')
await import('./server.js')
