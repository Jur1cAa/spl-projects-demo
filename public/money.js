import { add } from './calendar.js'
export const kinds = {
  offer: 'Ponuda',
  proforma: 'Predračun',
  invoice: 'Račun',
  credit: 'Knjižno odobrenje',
  debit: 'Knjižno zaduženje',
  void: 'Storno',
}
export const taxes = {
  25: '25 %',
  13: '13 %',
  5: '5 %',
  0: '0 %',
  AE: 'Prijenos porezne obveze',
  E: 'Oslobođeno',
  O: 'Izvan sustava PDV-a',
}
export const terms = ['Transakcijski račun', 'Kartica', 'Gotovina', 'Ostalo']
export const ordinary = (d) => ['invoice', 'debit'].includes(d.kind)
export const negative = (d) => ['credit', 'void'].includes(d.kind)
export const posted = (d) => !!d.number && (ordinary(d) || negative(d))
export const signed = (d, key = 'gross') => (posted(d) ? (negative(d) ? -1 : 1) * d.totals[key] : 0)
export const sum = (list, fn) => list.reduce((s, x) => s + fn(x), 0)
export const euros = (n) =>
  new Intl.NumberFormat('hr-HR', { style: 'currency', currency: 'EUR' }).format(n / 100)
export const asText = (n, k = 2) =>
  (n / 10 ** k)
    .toFixed(k)
    .replace(/([.]\d*?)0+$/, '$1')
    .replace(/\.$/, '')
    .replace('.', ',')
export const must = (condition, message) => {
  if (!condition) throw new Error(message)
}
export function units(value, scale = 2, max = 99999999999) {
  const text = String(value ?? '')
    .trim()
    .replace(',', '.')
  const [a, b = ''] = text.split('.')
  must(
    /^\d{1,12}(\.\d+)?$/.test(text) && b.length <= scale,
    'Provjeri iznos i broj decimalnih mjesta (do ' + scale + ').',
  )
  const n = Number(a + b.padEnd(scale, '0'))
  must(Number.isSafeInteger(n) && n <= max, 'Iznos je izvan dozvoljenog raspona.')
  return n
}
export function rounded(a, b, base) {
  const n = Number((BigInt(a) * BigInt(b) + BigInt(base) / 2n) / BigInt(base))
  must(Number.isSafeInteger(n) && n <= 99999999999, 'Prevelik iznos.')
  return n
}
export const asMoney = (n) => units(n, 2)
export function lineAmounts(r) {
  const q = units(r.qty, 3),
    p = units(r.price, 4)
  must(q > 0, 'Količina mora biti veća od nule.')
  const before = rounded(p, q, 100000)
  const cut =
    r.mode === 'eur' ? asMoney(r.discount || 0) : rounded(before, units(r.discount || 0, 2, 10000), 10000)
  must(cut <= before, 'Popust je veći od iznosa stavke.')
  must(Object.hasOwn(taxes, r.tax), 'Odaberi porezni tretman.')
  return { before, cut, net: before - cut }
}
export function totals(rows) {
  const groups = new Map()
  let before = 0,
    cut = 0
  for (const r of rows) {
    const n = lineAmounts(r)
    before += n.before
    cut += n.cut
    groups.set(String(r.tax), (groups.get(String(r.tax)) || 0) + n.net)
  }
  const bands = [...groups].map(([tax, net]) => ({ tax, net, vat: rounded(net, +tax || 0, 100) }))
  const vat = sum(bands, (x) => x.vat)
  const net = before - cut
  must(net + vat <= 99999999999, 'Ukupan iznos je prevelik.')
  return { before, cut, net, bands, vat, gross: net + vat }
}
export function ledger(f, d, linkedPayments) {
  const bill = d.kind === 'record' || d.kind === 'in' || d.kind === 'expense'
  const adjustments = bill ? [] : f.docs.filter((x) => x.ref === d.id && x.number && negative(x))
  const reversed = adjustments.some((x) => x.kind === 'void')
  const total = (bill ? d.gross : d.totals.gross) - sum(adjustments, (x) => x.totals.gross)
  const paid = sum(linkedPayments ?? f.payments.filter((x) => x.target === d.id), (p) => p.amount)
  return { paid, total, left: total - paid, reversed }
}
export function status(f, d, now, balance) {
  if (d.kind !== 'record' && d.kind !== 'in' && d.kind !== 'expense') {
    if (!d.number) return d.kind === 'offer' ? 'Za potvrdu' : 'Nacrt'
    if (!ordinary(d))
      return (
        { accepted: 'Prihvaćeno', declined: 'Odbijeno', converted: 'Pretvoreno' }[d.state] || 'Zaključeno'
      )
  }
  const { paid, left, reversed } = balance ?? ledger(f, d)
  if (left < 0) return 'Za povrat'
  return reversed
    ? 'Stornirano'
    : !left
      ? 'Plaćeno'
      : now > d.due
        ? 'Kasni'
        : paid
          ? 'Djelomično'
          : 'Neplaćeno'
}
export function nextDate(rule, n) {
  if (rule.freq === 'week') return add(rule.start, n * 7)
  const t = new Date(rule.start + 'T12:00:00Z')
  const day = t.getUTCDate()
  t.setUTCDate(1)
  t.setUTCMonth(t.getUTCMonth() + n * { month: 1, quarter: 3, year: 12 }[rule.freq])
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate()
  t.setUTCDate(Math.min(last, day))
  return t.toISOString().slice(0, 10)
}
export function numbering(f, d) {
  const cfg = f.settings
  const key = d.kind === 'offer' ? 'P' : d.kind === 'proforma' ? 'PR' : ''
  const yr = d.date.slice(0, 4)
  const series = [key, yr, cfg.office, cfg.device].join('|')
  const n = Math.max(
    key ? 1 : cfg.first,
    1 +
      Math.max(f.lastNumbers?.[series] || 0, ...f.docs.filter((x) => x.series === series).map((x) => x.seq)),
  )
  return {
    series,
    seq: n,
    number: (key ? key + '-' : '') + n + '/' + cfg.office + '/' + cfg.device,
    year: yr,
  }
}
export function projectStats(f, s) {
  const docs = f.docs.filter((x) => x.site === s.id && posted(x))
  const cost = f.costs.filter((x) => x.site === s.id)
  const works = f.works.filter((x) => x.site === s.id && x.approved)
  const material = sum(
    cost.filter((x) => x.category === 'Materijal'),
    (x) => x.net,
  )
  const other = sum(cost, (x) => x.net) - material
  const p = f.projects.find((x) => x.id === s.id) || {}
  const labor = rounded(s.minutes, p.cost || 0, 60)
  const done = sum(
    works.filter((x) => x.completed),
    (x) => x.amount,
  )
  const extra = sum(
    works.filter((x) => x.vtr),
    (x) => x.amount,
  )
  const income = sum(docs, (d) => signed(d, 'net'))
  const collected = sum(docs.filter(ordinary), (d) => ledger(f, d).paid)
  return {
    contract: p.contract || 0,
    extra,
    material,
    other,
    labor,
    done,
    income,
    collected,
    margin: done - labor - material - other,
  }
}
