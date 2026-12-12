// Lokalna priprema za integratora. Nema veze s posrednikom ni Poreznom upravom.
import { zipSync, strToU8 } from 'fflate'
import { Issue } from './model.js'
import { posted, negative, lineAmounts } from './public/money.js'
import { esc } from './public/ui.js'
import { kpdFor } from './public/kpd.js'
const mj = {
  kom: 'H87',
  h: 'HUR',
  sat: 'HUR',
  m: 'MTR',
  'm²': 'MTK',
  'm³': 'MTQ',
  kg: 'KGM',
  l: 'LTR',
  t: 'TNE',
  par: 'PR',
  set: 'SET',
  dan: 'DAY',
}
const euro = (c) => (c / 100).toFixed(2)
const tag = (name, value, props = '') => `<cbc:${name}${props}>${esc(value)}</cbc:${name}>`
const cash = (name, c) => tag(name, euro(c), ' currencyID="EUR"')
const group = (key, data) => `<cac:${key}>${data}</cac:${key}>`
const scheme = group('TaxScheme', tag('ID', 'VAT'))
const cls = (r) => ({ E: 'E', AE: 'AE', O: 'O', 0: 'Z' })[r.tax] || 'S'
const category = (type, r, basis) =>
  group(
    type,
    tag('ID', cls(r)) +
      (r.tax === 'O' ? '' : tag('Percent', Number(r.tax) || 0)) +
      (type === 'TaxCategory' && isNaN(Number(r.tax)) ? tag('TaxExemptionReason', basis) : '') +
      scheme,
  )
function party(x, role) {
  return group(
    'Accounting' + role + 'Party',
    group(
      'Party',
      tag('EndpointID', x.oib, ' schemeID="9934"') +
        group(
          'PostalAddress',
          tag('StreetName', x.address) +
            tag('CityName', x.city) +
            tag('PostalZone', x.zip) +
            group('Country', tag('IdentificationCode', 'HR')),
        ) +
        group('PartyLegalEntity', tag('RegistrationName', x.name) + tag('CompanyID', x.oib)),
    ),
  )
}
export function prepare(d, f) {
  if (!posted(d)) throw new Issue('Priprema vrijedi za zaključeni račun ili ispravak.')
  const type = negative(d) ? 'CreditNote' : 'Invoice'
  const issues = [
    'Testna priprema. Zabranjeno slanje. Nema službene validacije, potpisa, fiskalizacije ni potvrde primitka.',
    'Provjeriti proces, porezni tretman, adrese primatelja u AMS-u, hrvatska proširenja i ovlaštenja operatera s integratorom.',
  ]
  const kpd = kpdFor(d.date)
  for (const p of [d.company, d.partner])
    if (!p.oib || !p.address || !p.city || !p.zip)
      issues.push(p.name + ' · nedostaje OIB ili potpuna adresa.')
  if (!d.company.iban) issues.push('Nedostaje IBAN.')
  const rows = d.rows
    .map((r, i) => {
      if (!Object.hasOwn(kpd, r.kpd)) issues.push('Stavka ' + (i + 1) + ' · nedostaje KPD.')
      if (!Object.hasOwn(mj, r.unit)) issues.push('Provjeri oznaku mjerne jedinice ' + r.unit)
      const { net, cut } = lineAmounts(r)
      return group(
        type + 'Line',
        tag('ID', i + 1) +
          tag(
            type === 'Invoice' ? 'InvoicedQuantity' : 'CreditedQuantity',
            r.qty.replace(',', '.'),
            ' unitCode="' + (Object.hasOwn(mj, r.unit) ? mj[r.unit] : '') + '"',
          ) +
          cash('LineExtensionAmount', net) +
          (cut
            ? group(
                'AllowanceCharge',
                tag('ChargeIndicator', 'false') +
                  tag('AllowanceChargeReason', 'Popust') +
                  cash('Amount', cut),
              )
            : '') +
          group(
            'Item',
            tag('Name', r.name) +
              group('CommodityClassification', tag('ItemClassificationCode', r.kpd, ' listID="CG"')) +
              category('ClassifiedTaxCategory', r, d.basis),
          ) +
          group('Price', tag('PriceAmount', r.price.replace(',', '.'), ' currencyID="EUR"')),
      )
    })
    .join('')
  const t = d.totals
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<!-- TEST. Samo za razvoj povezivanja. Ne slati. -->
<${type} xmlns="urn:oasis:names:specification:ubl:schema:xsd:${type}-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">
${tag('CustomizationID', 'urn:cen.eu:en16931:2017#compliant#urn:mfin.gov.hr:cius-2025:1.0#conformant#urn:mfin.gov.hr:ext-2025:1.0')}
${tag('ID', 'TEST-' + d.number) + tag('IssueDate', d.date) + tag('IssueTime', d.time + ':00') + (type === 'Invoice' ? tag('DueDate', d.due) : '') + tag(type + 'TypeCode', negative(d) ? '381' : d.kind === 'debit' ? '383' : '380') + tag('Note', 'TEST · NIJE ZA SLANJE. ' + d.note) + tag('DocumentCurrencyCode', 'EUR')}
${d.refNumber ? group('BillingReference', group('InvoiceDocumentReference', tag('ID', 'TEST-' + d.refNumber))) : ''}
${party(d.company, 'Supplier') + party(d.partner, 'Customer')}
${group('Delivery', tag('ActualDeliveryDate', d.delivery))}
${group('PaymentMeans', tag('PaymentMeansCode', { 'Transakcijski račun': '30', Kartica: '48', Gotovina: '10', Ostalo: 'ZZZ' }[d.method]) + tag('PaymentID', d.model + ' ' + d.reference) + (d.company.iban ? group('PayeeFinancialAccount', tag('ID', d.company.iban)) : ''))}
${group('TaxTotal', cash('TaxAmount', t.vat) + t.bands.map((b) => group('TaxSubtotal', cash('TaxableAmount', b.net) + cash('TaxAmount', b.vat) + category('TaxCategory', b, d.basis))).join(''))}
${group('LegalMonetaryTotal', cash('LineExtensionAmount', t.net) + cash('TaxExclusiveAmount', t.net) + cash('TaxInclusiveAmount', t.gross) + cash('PayableAmount', t.gross))}
${rows}
</${type}>`
  const json = (x) => strToU8(JSON.stringify(x, null, 2))
  return zipSync({
    'NE-SLATI.txt': strToU8(issues.join('\n')),
    'radni-ubl.xml': strToU8(xml),
    'provjera.json': json({
      status: 'TEST_ONLY',
      canTransmit: false,
      checks: issues,
      operator: d.operator,
      number: d.number,
      regime: d.company.regime,
      basis: d.basis,
      items: d.rows,
      totalsInCents: t,
    }),
    'naplata-za-provjeru.json': json(
      f.payments
        .filter((x) => x.target === d.id)
        .map((x) => ({ ...x, document: d.number, amountEUR: euro(x.amount), reported: false })),
    ),
  })
}
