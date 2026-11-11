import { commercialRepository, invoiceBalance } from './commercial.repository';
import i18n from '../../app/i18n';
import type { CommercialDocument, CommercialState, Payment, CreditNote } from './commercial.types';
import { totalsFor } from './commercial.math';
function escape(value: unknown) {
  return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));
}
export function documentHtml(d: CommercialDocument, language: string, title?: string) {
  const t = i18n.getFixedT(language, 'commercial'), e = escape;

  const money = (c: number) => new Intl.NumberFormat(language, { style: 'currency', currency: 'CAD' }).format(c / 100);

  const totals = totalsFor(d), g = d.seller;

  const state = commercialRepository.read();

  const balance = d.kind === 'invoice' && state.documents.some(v => v.id === d.id) && !title ? invoiceBalance(state, d.id) : undefined;

  const address = g.addressDetails;

  return `<!doctype html><html lang="${e(language)}"><head><meta charset="utf-8"><title>${e(d.number)}</title><style>
  @page{size:letter;margin:18mm}body{font:11pt Arial,sans-serif;color:#172536;margin:20px}header{display:flex;justify-content:space-between;gap:20px}img{max-width:130px;max-height:80px}h1{font-size:20pt}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{padding:8px;border-bottom:1px solid #ccc;text-align:left;overflow-wrap:anywhere}td.num,th.num{text-align:right;white-space:nowrap}thead{display:table-header-group}tr{break-inside:avoid}p{white-space:pre-wrap;overflow-wrap:anywhere}.totals{margin-left:auto;max-width:320px;break-inside:avoid}footer{font-size:9pt;border-top:1px solid #ccc;margin-top:25px}@media print{body{margin:0}.tools{display:none}tfoot{display:table-footer-group}}
  </style></head><body><div class="tools"><button onclick="window.print()">${e(t('printPdf'))}</button><p>${e(t('pdfHint'))}</p></div><header><div>${/^data:image\/(png|jpeg|webp);base64,[a-zA-Z0-9+/=]+$/.test(g.logo) ? `<img alt="${e(g.tradeName)}" src="${g.logo}">` : ''}<h2>${e(g.tradeName)}</h2><p>${e(g.legalName)}\n${e(address?.formatted || [g.street, g.city, g.province, g.postalCode, g.country].filter(Boolean).join(', '))}\n${e(g.phone)}\n${e(g.email)}</p></div><div><h1>${e(title ?? t(d.kind))}</h1><p>${e(d.number)}\n${e(t('date'))}: ${e(d.date)}\n${e(t('dueDate'))}: ${e(d.dueDate)}\n${e(t('revision'))}: ${d.revision}\n${e(t(`statuses.${d.status}`))}</p></div></header>
  <h3>${e(d.customer.firstName)} ${e(d.customer.lastName)}</h3><p>${e(d.customer.address?.formatted)}\n${e(d.customer.phone)} · ${e(d.customer.email)}</p><p>${e(d.vehicle.year)} ${e(d.vehicle.make)} ${e(d.vehicle.model)} · ${e(d.vehicle.vin)} · ${e(d.vehicle.licensePlate)}\n${e(t('mileage'))}: ${e(d.mileage)}</p>
  <p>${e(d.problem)}\n${e(d.proposedWork)}\n${e(d.performedWork)}</p>
  <table><thead><tr><th>${e(t('description'))}</th><th class="num">${e(t('quantity'))}</th><th>${e(t('unit'))}</th><th class="num">${e(t('unitPriceCents'))}</th><th class="num">${e(t('discountCents'))}</th><th>${e(t('taxes'))}</th><th class="num">${e(t('total'))}</th></tr></thead><tbody>${d.lines.map((l, i) => `<tr><td>${e(l.description)}</td><td class="num">${e(l.quantity)}</td><td>${e(l.unit)}</td><td class="num">${e(money(l.unitPriceCents))}</td><td class="num">${e(money(l.discountCents))}</td><td>${e([l.gst ? t('gst') : '', l.qst ? t('qst') : ''].filter(Boolean).join(' / '))}</td><td class="num">${e(money(totals.lines[i].netCents))}</td></tr>`).join('')}</tbody></table>
  <div class="totals"><p>${e(t('subtotal'))}: ${e(money(totals.subtotalCents))}</p><p>${e(t('gst'))} (${e(d.taxes.gst.ratePercent)} %): ${e(money(totals.gstCents))}</p><p>${e(t('qst'))} (${e(d.taxes.qst.ratePercent)} %): ${e(money(totals.qstCents))}</p><h3>${e(t('total'))}: ${e(money(totals.totalCents))}</h3>${balance ? `<p>${e(t('payments'))}: ${e(money(balance.paidCents))}</p><p>${e(t('creditNote'))}: ${e(money(balance.creditCents))}</p><p>${e(t('balance'))}: ${e(money(balance.balanceCents))}</p>` : ''}</div><p>${e(d.terms)}</p>${d.creditTotals ? `<p>${e(t('creditRoundingHint'))}</p>` : ''}${d.approvals.map(a => `<p>${e(t('approver'))}: ${e(a.name)} · ${e(a.timestamp)} · ${e(t(`approvalMethods.${a.method}`))} · ${e(t('revision'))} ${a.revision}</p>`).join('')}<footer>${d.taxes.gst.registered ? `${e(t('gst'))}: ${e(g.gstNumber)} · ` : ''}${d.taxes.qst.registered ? `${e(t('qst'))}: ${e(g.qstNumber)}` : ''} · CAD</footer></body></html>`;
}
function openPrint(html: string) {
  const popup = window.open('', '_blank');

  if (!popup) throw new Error('popupBlocked');

  popup.opener = null;

  popup.document.open();

  popup.document.write(html);

  popup.document.close();
}
export function printCommercialDocument(d: CommercialDocument, language: string) {
  openPrint(documentHtml(d, language));
}
export function creditNoteDocument(c: CreditNote, invoice: CommercialDocument): CommercialDocument {
  return { ...invoice, number: c.number, date: c.date, lines: c.lines, creditTotals: c.totals, problem: `${invoice.number}\n${c.reason}`, internalNotes: '', approvals: [] };
}
export function printCreditNote(c: CreditNote, invoice: CommercialDocument, language: string) {
  const t = i18n.getFixedT(language, 'commercial');

  openPrint(documentHtml(creditNoteDocument(c, invoice), language, t('creditNote')));
}
export function printPaymentReceipt(p: Payment, s: CommercialState, language: string) {
  const d = s.documents.find(d => d.id === p.invoiceId);

  if (!d) throw new Error('missing');

  const t = i18n.getFixedT(language, 'commercial');

  const html = documentHtml({ ...d, frozenTotals: undefined, number: `${d.number} · ${p.id}`, date: p.date, problem: `${t('invoice')}: ${d.number}\n${t('method')}: ${t(`methods.${p.method}`)}\n${t('reference')}: ${p.reference}`, lines: [{ id: p.id, type: 'fee', description: t('receipt'), quantity: 1, unit: '', unitPriceCents: p.amountCents, discountCents: 0, gst: false, qst: false, taxReason: '', productId: '', serviceId: '', costCents: 0 }], approvals: [] }, language, t('receipt'));

  openPrint(html);
}

export function paymentReceiptDocument(p: Payment, s: CommercialState, language: string): CommercialDocument {
  const d = s.documents.find(d => d.id === p.invoiceId);

  if (!d) throw new Error('missing');

  const t = i18n.getFixedT(language, 'commercial');

  return { ...d, frozenTotals: undefined, number: `${d.number}-${p.id}`, date: p.date, problem: `${t('invoice')}: ${d.number}\n${t('method')}: ${t(`methods.${p.method}`)}\n${t('reference')}: ${p.reference}`, lines: [{ id: p.id, type: 'fee', description: t('receipt'), quantity: 1, unit: '', unitPriceCents: p.amountCents, discountCents: 0, gst: false, qst: false, taxReason: '', productId: '', serviceId: '', costCents: 0 }], approvals: [] };
}
