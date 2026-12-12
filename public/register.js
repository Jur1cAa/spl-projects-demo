import { ordinary, ledger, signed, sum, status } from './money.js'

export const nameKey = (s) =>
  String(s || '')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('hr-HR')
export const incoming = (d) =>
  d.kind === 'record' ? d.direction === 'in' : ['in', 'expense'].includes(d.kind)
export const entries = (f) => (f.entries || []).filter((d) => !d.removed)
export const bills = (f) => [...entries(f), ...f.docs.filter((d) => d.number && ordinary(d)), ...f.costs]
export const partyName = (d) => d.partner?.name || d.name
export function register(f) {
  const byId = new Map()
  for (const p of f.payments) {
    if (!byId.has(p.target)) byId.set(p.target, [])
    byId.get(p.target).push(p)
  }
  return bills(f).map((d) => {
    const payments = (byId.get(d.id) || []).sort((a, b) => b.date.localeCompare(a.date))
    const balance = ledger(f, d, payments)
    return {
      d,
      ...balance,
      payments,
      name: partyName(d),
      paidOn: balance.left === 0 ? payments[0]?.date : '',
      direction: incoming(d) ? 'in' : 'out',
      state: status(f, d, f.today, balance),
    }
  })
}
// Iznosi dokumenata pripadaju mjesecu izdavanja, a novčani tok mjesecu plaćanja.
export function monthStats(f, month, items = register(f)) {
  const records = entries(f).filter((r) => r.date.startsWith(month))
  const byDir = (direction) =>
    sum(
      records.filter((r) => r.direction === direction),
      (r) => r.gross,
    )
  const issued =
    byDir('out') +
    sum(
      f.docs.filter((d) => d.date.startsWith(month)),
      (d) => signed(d),
    )
  const received =
    byDir('in') +
    sum(
      f.costs.filter((d) => d.date.startsWith(month)),
      (d) => d.gross,
    )
  const flow = (direction) =>
    sum(
      items.filter((x) => x.direction === direction),
      (x) =>
        sum(
          x.payments.filter((p) => p.date.startsWith(month)),
          (p) => p.amount,
        ),
    )
  const paidIn = flow('out'),
    paidOut = flow('in')
  return { issued, received, paidIn, paidOut, balance: paidIn - paidOut }
}
