import { entries, incoming } from './public/register.js'
import { readFileSync, existsSync } from 'node:fs'
import { chromium } from 'playwright-core'
import writeExcelFile from 'write-excel-file/node'
import { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ImageRun } from 'docx'
import { zipSync, unzipSync, strFromU8, strToU8 } from 'fflate'
import { paper, title, design, offerMark } from './public/paper.js'
import { ledger, euros, lineAmounts, posted, signed, negative, taxes, kinds } from './public/money.js'
import { esc as e } from './public/ui.js'
import { Issue } from './model.js'
import { prepare } from './fin-integration.js'

const css = readFileSync('public/paper.css', 'utf8')
const spl = readFileSync('public/spl.png')
function image(d, get) {
  const data = d.company.logo ? get(d.company.logo) : spl
  return { data, type: data[0] === 255 ? 'jpg' : 'png' }
}
function page(d, get) {
  const { data, type } = image(d, get)
  return `<div style="--user:${d.company.color}">${paper(d, 'data:image/' + (type === 'jpg' ? 'jpeg' : 'png') + ';base64,' + data.toString('base64'))}</div>`
}
const html = (d, get) =>
  `<!doctype html><html lang="hr"><head><meta charset="utf-8"><title>${e(title(d))}</title><style>${css}@media screen{body{margin:0 auto;background:#eee;max-width:210mm}}.paper.custom{--brand:var(--user)}</style></head><body>${page(d, get)}</body></html>`
async function pdf(body, d) {
  const executablePath = [process.env.SPL_CHROMIUM, '/usr/bin/chromium', '/usr/bin/google-chrome'].find(
    (x) => x && existsSync(x),
  )
  if (!executablePath)
    throw new Issue('Instaliraj Chromium i postavi SPL_CHROMIUM. Dostupan je i ispis u PDF.')
  const browser = await chromium.launch({ executablePath, headless: true })
  try {
    const p = await browser.newPage({ javaScriptEnabled: false, offline: true })
    await p.setContent(body, { waitUntil: 'load' })
    return await p.pdf({
      format: 'A4',
      printBackground: true,
      preferCSSPageSize: true,
      displayHeaderFooter: true,
      headerTemplate: '<div></div>',
      footerTemplate:
        '<div style="width:100%;text-align:center;font-size:8px;color:#777">SPL · ' +
        (d.kind === 'offer' ? offerMark(d) : 'TEST · NIJE ZA PLAĆANJE') +
        ' &nbsp; <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    })
  } finally {
    await browser.close()
  }
}
const warning = 'TESTNI DOKUMENT · NIJE FISKALIZIRANO · NIJE ZA PLAĆANJE'
function fields(d) {
  const c = d.company,
    p = d.partner
  return [
    title(d),
    d.kind === 'offer' ? offerMark(d) : warning,
    c.name + ' · ' + [c.address, c.zip, c.city].filter(Boolean).join(' '),
    [c.oib && 'OIB ' + c.oib, c.mb && 'MB ' + c.mb, c.email, c.phone].filter(Boolean).join(' · '),
    'Primatelj · ' + p.name + ' · ' + [p.address, p.zip, p.city].filter(Boolean).join(' '),
    [p.oib && 'OIB ' + p.oib, p.mb && 'MB ' + p.mb, p.contact, p.email, p.phone].filter(Boolean).join(' · '),
    d.kind === 'offer'
      ? 'Datum ponude ' + d.date + ' · Vrijedi do ' + d.due
      : 'Izdavanje ' + d.date + ' ' + d.time + ' · isporuka ' + d.delivery + ' · dospijeće ' + d.due,
    d.conditions && 'Uvjeti plaćanja · ' + d.conditions,
    [d.method, (d.model + ' ' + d.reference).trim(), c.iban && 'IBAN ' + c.iban].filter(Boolean).join(' · '),
    (d.kind === 'offer' ? 'Ponudu izradio/la ' : 'Operater ') + d.operator,
    d.siteName,
    d.refNumber && 'Izvor ' + d.refNumber,
  ].filter(Boolean)
}
const lines = (d) => [
  ['Opis', 'KPD', 'Količina', 'MJ', 'Cijena EUR', 'Popust', 'PDV', 'Osnovica EUR'],
  ...d.rows.map((r) => [
    r.name,
    r.kpd,
    unitsN(r.qty),
    r.unit,
    unitsN(r.price),
    r.discount + (r.mode === 'eur' ? ' €' : ' %'),
    taxes[r.tax],
    ((negative(d) ? -1 : 1) * lineAmounts(r).net) / 100,
  ]),
]
const unitsN = (v) => Number(String(v).replace(',', '.'))
function summary(d) {
  const t = d.totals,
    n = (negative(d) ? -1 : 1) / 100
  return [
    ['Prije popusta', t.before * n],
    ['Popust', t.cut * n],
    ['Osnovica', t.net * n],
    ...t.bands.map((b) => ['PDV ' + taxes[b.tax] + ' na ' + euros(b.net * n * 100), b.vat * n]),
    ['Ukupno EUR', t.gross * n],
  ]
}
const color = (d) =>
  design(d) === 'Vlastiti' ? d.company.color.slice(1) : design(d) === 'Klasik' ? '233D56' : 'BC1724'
async function word(d, get) {
  const { data, type } = image(d, get)
  const para = (v, bold = false) =>
    new Paragraph({
      spacing: { after: 100 },
      children: [
        new TextRun({ text: String(v), size: bold ? 24 : 19, bold, color: bold ? color(d) : '212534' }),
      ],
    })
  const table = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: lines(d).map(
      (row, i) =>
        new TableRow({
          tableHeader: !i,
          cantSplit: true,
          children: row.map((v) => new TableCell({ children: [para(v)] })),
        }),
    ),
  })
  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            children: [new ImageRun({ data, type, transformation: { width: 110, height: 52 } })],
          }),
          ...fields(d).map((v, i) => para(v, i < 2)),
          table,
          ...summary(d).map(([k, v]) => para(k + '   ' + euros(Math.round(v * 100)), true)),
          ...[d.basis, d.note, d.company.footer].filter(Boolean).map((x) => para(x)),
        ],
      },
    ],
  })
  return await Packer.toBuffer(doc)
}
// Biblioteka ne upisuje imenovani zadani stil. Dodaje se samo vlastitom izlazu.
async function workbookFile(sheets) {
  const files = unzipSync(new Uint8Array(await writeExcelFile(sheets).toBuffer()))
  const key = 'xl/styles.xml'
  const xml = strFromU8(files[key])
  if (!xml.includes('<cellStyles')) {
    files[key] = strToU8(
      xml
        .replace(
          '<cellXfs',
          '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs',
        )
        .replace(
          '</cellXfs>',
          '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
        ),
    )
  }
  return zipSync(files)
}
const book = () => []
function addSheet(w, sheet, rows, head = 1, accent = 'B71926') {
  const headers = rows[head - 1]
  const columns = headers.map((_, i) => ({ width: i ? 22 : 40 }))
  const data = rows.map((row, index) => {
    const cells = row.map((value) => ({
      value: value ?? '',
      type: typeof value === 'number' ? Number : String,
      wrap: true,
      ...(index + 1 === head ? { color: '#FFFFFF', backgroundColor: '#' + accent, fontWeight: 'bold' } : {}),
    }))
    if (cells.length === 1) {
      cells[0].columnSpan = columns.length
      while (cells.length < columns.length) cells.push(null)
    }
    return cells
  })
  w.push({ sheet, columns, data, stickyRowsCount: head === 1 ? 1 : 0, orientation: 'landscape' })
}
async function sheet(d) {
  const b = book(),
    head = fields(d).map((v) => [v]),
    tail = [d.basis, d.note, d.company.footer].filter(Boolean)
  addSheet(
    b,
    'Dokument',
    [...head, ...lines(d), [], ...summary(d), ...tail.map((v) => [v])],
    head.length + 1,
    color(d),
  )
  return workbookFile(b)
}
async function accountant(f, db, month) {
  const w = book()
  const all = [...f.docs, ...f.costs, ...entries(f)],
    forMonth = (d) => d.date.startsWith(month)
  const docs = f.docs.filter((x) => posted(x) && forMonth(x))
  const number = (id) =>
    all.find((x) => x.id === id)?.number ||
    all.find((x) => x.id === id)?.no ||
    entries(f).find((d) => d.id === id)?.name ||
    id
  const site = (id) => db.sites.find((s) => s.id === id)?.name || ''
  addSheet(w, 'Ručna evidencija', [
    [
      'Partner',
      'Vrsta',
      'Datum računa',
      'Rok',
      'Ukupno EUR',
      'Podmireno EUR',
      'Otvoreno EUR',
      'Plaćeno u cijelosti',
      'Veza',
    ],
    ...entries(f)
      .filter(forMonth)
      .map((d) => {
        const a = ledger(f, d)
        return [
          d.name,
          incoming(d) ? 'Ulazni' : 'Izlazni',
          d.date,
          d.due,
          d.gross / 100,
          a.paid / 100,
          a.left / 100,
          a.left
            ? ''
            : f.payments
                .filter((p) => p.target === d.id)
                .map((p) => p.date)
                .sort()
                .at(-1),
          d.id,
        ]
      }),
  ])
  addSheet(w, 'Izlazni TEST', [
    [
      'Broj',
      'Vrsta',
      'Datum',
      'Dospijeće',
      'Partner',
      'OIB',
      'Gradilište',
      'Osnovica EUR',
      'PDV EUR',
      'Ukupno EUR',
      'Izvor',
      'Veza',
    ],
    ...docs.map((d) => [
      d.number,
      kinds[d.kind],
      d.date,
      d.due,
      d.partner.name,
      d.partner.oib,
      d.siteName,
      signed(d, 'net') / 100,
      signed(d, 'vat') / 100,
      signed(d) / 100,
      d.refNumber || '',
      d.id,
    ]),
  ])
  addSheet(w, 'PDV po skupini', [
    ['Broj', 'Datum', 'Tretman', 'Osnovica EUR', 'PDV EUR', 'Osnova'],
    ...docs.flatMap((d) =>
      d.totals.bands.map((b) => [
        d.number,
        d.date,
        taxes[b.tax],
        ((negative(d) ? -1 : 1) * b.net) / 100,
        ((negative(d) ? -1 : 1) * b.vat) / 100,
        d.basis,
      ]),
    ),
  ])
  addSheet(w, 'Ulazni i troškovi', [
    [
      'Broj',
      'Opis',
      'Dobavljač',
      'OIB',
      'Gradilište',
      'Datum',
      'Rok',
      'Osnovica EUR',
      'PDV EUR',
      'Ukupno EUR',
      'Veza',
    ],
    ...f.costs
      .filter(forMonth)
      .map((x) => [
        x.no,
        x.name,
        x.partner?.name,
        x.partner?.oib,
        site(x.site),
        x.date,
        x.due,
        x.net / 100,
        x.vat / 100,
        x.gross / 100,
        x.id,
      ]),
  ])
  addSheet(w, 'Uplate', [
    ['Datum', 'Dokument', 'Tok', 'Iznos EUR', 'Način', 'Bilješka', 'Veza'],
    ...f.payments
      .filter(forMonth)
      .map((p) => [
        p.date,
        number(p.target),
        all.some((d) => d.id === p.target && incoming(d)) ? 'Izlaz' : 'Ulaz',
        p.amount / 100,
        p.method,
        p.note,
        p.target,
      ]),
  ])
  addSheet(w, 'Stavke', [
    [
      'Dokument',
      'Datum',
      'Opis',
      'Šifra',
      'KPD',
      'Količina',
      'MJ',
      'Cijena EUR',
      'Popust EUR',
      'Stopa',
      'Osnovica EUR',
    ],
    ...docs.flatMap((d) =>
      d.rows.map((r) => [
        d.number,
        d.date,
        r.name,
        r.code,
        r.kpd,
        unitsN(r.qty),
        r.unit,
        unitsN(r.price),
        lineAmounts(r).cut / 100,
        taxes[r.tax],
        ((negative(d) ? -1 : 1) * lineAmounts(r).net) / 100,
      ]),
    ),
  ])
  return workbookFile(w)
}
const mime = {
  html: 'text/html',
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  zip: 'application/zip',
  eml: 'message/rfc822',
}
const output = (name, ext, v) => ({ name: name + '.' + ext, type: mime[ext], content: Buffer.from(v) })
export async function exportFile(f, db, r, get) {
  const { format, ids = [] } = r
  if (!Array.isArray(ids) || ids.length > 50 || ids.some((x) => typeof x !== 'string' || x.length > 64))
    throw new Issue('Odaberi najviše 50 dokumenata.')
  if (format === 'accountant') {
    if (r.month && !/^\d{4}-\d\d$/.test(r.month)) throw new Issue('Provjeri razdoblje.')
    return output(
      (db.sample ? 'SPL-TEST-' : 'SPL-') + (r.month || 'evidencija'),
      'xlsx',
      await accountant(f, db, r.month || ''),
    )
  }
  if (format === 'eml') {
    const m = f.messages.find((x) => x.id === ids[0] && x.approved)
    if (!m) throw new Issue('Potrebno je odobrenje direktora.')
    const doc = f.docs.find((d) => d.id === m.doc)
    const test = doc?.kind !== 'offer' || doc.sample !== false
    const base = (v) => Buffer.from(v).toString('base64')
    return output(
      'SPL-poruka',
      'eml',
      'X-Unsent: 1\r\nTo: ' +
        m.email +
        '\r\nSubject: =?UTF-8?B?' +
        base((test ? '[TEST] ' : '') + m.subject) +
        '?=\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n' +
        base((test ? (doc?.kind === 'offer' ? offerMark(doc) : warning) + '\n\n' : '') + m.body)
          .match(/.{1,76}/g)
          .join('\r\n'),
    )
  }
  if (!['pdf', 'html', 'xlsx', 'docx', 'prepare'].includes(format) || !ids.length)
    throw new Issue('Provjeri format izvoza.')
  const docs = ids.map((id) => f.docs.find((d) => d.id === id && !d.discarded))
  if (docs.some((x) => !x)) throw new Issue('Dokument nije pronađen.')
  const files = {}
  for (const d of docs) {
    const logo = d.company.logo ? await get(d.company.logo) : null
    const logoData = () => logo
    const n =
      (d.kind === 'offer' && d.sample === false ? '' : 'TEST-') +
      (d.number || (d.kind === 'offer' ? 'Ponuda' : 'Nacrt')).replaceAll('/', '-') +
      '-' +
      d.date +
      '-' +
      d.id.slice(0, 8)
    const v =
      format === 'html'
        ? html(d, logoData)
        : format === 'pdf'
          ? await pdf(html(d, logoData), d)
          : format === 'docx'
            ? await word(d, logoData)
            : format === 'xlsx'
              ? await sheet(d)
              : prepare(d, f)
    const obj = output(n, format === 'prepare' ? 'zip' : format, v)
    if (docs.length === 1) return obj
    files[obj.name] = obj.content
  }
  return output('SPL-dokumenti', 'zip', zipSync(files))
}
