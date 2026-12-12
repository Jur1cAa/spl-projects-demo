import { kinds, taxes, negative, euros, lineAmounts } from './money.js'
import { esc as e, fmt } from './ui.js'

export const design = (d) => (d.kind === 'offer' && d.company.offerTemplate) || d.company.template
export const title = (d) => kinds[d.kind] + (d.number ? ' ' + d.number : d.kind === 'offer' ? '' : ' · Nacrt')
export const offerMark = (d) =>
  !d.number
    ? 'PONUDA NIJE RAČUN'
    : d.sample === false
      ? 'PONUDA NIJE RAČUN'
      : 'TESTNA PONUDA · PONUDA NIJE RAČUN'
export function paper(d, logo) {
  const c = d.company,
    p = d.partner,
    t = d.totals
  const offer = d.kind === 'offer'
  const sign = negative(d) ? -1 : 1
  const price = (n) => euros(sign * n)
  const unitPrice = (v) =>
    Number(String(v).replace(',', '.')).toLocaleString('hr-HR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    })
  const line = (l, x) => (x ? `<div><span>${e(l)}</span> <b>${e(x)}</b></div>` : '')
  const contact = (x) =>
    `<b>${e(x.name)}</b><div>${e(x.address)}</div><div>${e([x.zip, x.city].filter(Boolean).join(' '))}</div>${line('OIB', x.oib)}${line('MB', x.mb)}${line('Kontakt', x.contact)}<div>${e(x.email)}</div><div>${e(x.phone)}</div>`
  return `<div class="page-frame"><article class="paper ${design(d) === 'Klasik' ? 'classic' : design(d) === 'Vlastiti' ? 'custom' : ''}">
 <div class="paper-brand"><img src="${e(logo || (c.logo ? '/fin/file/' + c.logo : '/spl.png'))}" alt=""><div><strong>${e(c.name)}</strong><div>${e([c.address, c.zip, c.city].filter(Boolean).join(' '))}</div>${line('OIB', c.oib)}${line('MB', c.mb)}${line('Kontakt', [c.email, c.phone].filter(Boolean).join(' · '))}</div></div>
 ${offer && d.preview ? '' : '<div class="test-mark">' + (offer ? offerMark(d) : (d.number ? 'TESTNI DOKUMENT' : 'NACRT') + ' · NIJE FISKALIZIRANO · NIJE ZA PLAĆANJE') + '</div>'}
 <h2>${e(title(d))}</h2>
 ${d.refNumber ? line('Izvorni dokument', d.refNumber) : ''}
 <div class="paper-info"><section><em>PRIMATELJ</em>${contact(p)}</section><section>
 ${line(offer ? 'Datum ponude' : 'Izdavanje', fmt(d.date) + (offer ? '' : ' · ' + d.time))}${offer ? '' : line('Isporuka', fmt(d.delivery))}${line(d.kind === 'offer' ? 'Vrijedi do' : 'Dospijeće', fmt(d.due))}${line('Plaćanje', d.method)}${offer && !d.reference ? '' : line('Model i poziv', [d.model, d.reference].filter(Boolean).join(' '))}
 </section></div>
 ${line('Gradilište', d.siteName)}
 <table><thead><tr><th>Opis</th><th>Količina</th><th>Cijena €</th><th>Popust</th><th>PDV</th><th>Osnovica €</th></tr></thead>
 <tbody>${d.rows.map((r) => `<tr><td>${e(r.name)}<small>${e([r.code, r.kpd && 'KPD ' + r.kpd].filter(Boolean).join(' · '))}</small></td><td>${e(r.qty)} ${e(r.unit)}</td><td>${e(unitPrice(r.price))}</td><td>${e(r.discount || '0')}${r.mode === 'eur' ? ' €' : ' %'}</td><td>${e(isNaN(+r.tax) ? r.tax : r.tax + ' %')}</td><td>${((sign * lineAmounts(r).net) / 100).toFixed(2).replace('.', ',')}</td></tr>`).join('')}</tbody></table>
 <div class="paper-totals">${line('Prije popusta', price(t.before))}${line('Popust', price(t.cut))}${line('Osnovica', price(t.net))}
 ${t.bands.map((b) => line('PDV · ' + taxes[b.tax] + ' na ' + price(b.net), price(b.vat))).join('')}
 <div class="paper-sum"><b>Ukupno</b><b>${price(t.gross)}</b></div></div>
 <section class="paper-notes">${line('Uvjeti plaćanja', d.conditions)}${line('IBAN', c.iban)}${line(offer ? 'Ponudu izradio/la' : 'Operater', d.operator)}
 ${d.basis ? `<p>${e(d.basis)}</p>` : ''}${d.note ? `<p>${e(d.note)}</p>` : ''}
 <div class="paper-footer">${e(c.footer)}</div></section>
 </article></div>`
}
