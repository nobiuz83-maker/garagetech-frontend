import i18n from '../../app/i18n';
import type { CommercialDocument } from './commercial.types';
import { totalsFor } from './commercial.math';
import { commercialRepository, invoiceBalance } from './commercial.repository';
// Lazy-loaded: PDF dependencies are not included in the initial application bundle.
export async function buildDocumentPdf(document: CommercialDocument, language: string, title?: string) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);

  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });

  const t = i18n.getFixedT(language, 'commercial');

  const text = (value: unknown) => String(value ?? '').replace(/[\u00a0\u202f]/g, ' ');

  const money = (c: number) => text(new Intl.NumberFormat(language, { style: 'currency', currency: 'CAD' }).format(c / 100));

  const d = document, g = d.seller, totals = totalsFor(d), width = pdf.internal.pageSize.getWidth();

  const margin = { left: 16, right: 16, top: 26, bottom: 20 };

  const header = () => {
    pdf.setFontSize(10);

    pdf.setTextColor(35, 56, 77);

    pdf.text(text(g.tradeName), 16, 14);

    pdf.text(text(d.number), width - 16, 14, { align: 'right' });
  };

  const options = { margin, styles: { font: 'helvetica', fontSize: 9, cellPadding: 2, overflow: 'linebreak' as const }, didDrawPage: header };

  pdf.setProperties({ title: `${title ?? t(d.kind)} ${d.number}`, author: g.tradeName });

  let logoY = 26;

  if (/^data:image\/(png|jpeg|webp);base64,/.test(g.logo)) {
    const info = pdf.getImageProperties(g.logo);

    const h = Math.min(20, 40 * info.height / info.width);

    pdf.addImage(g.logo, '', 16, 26, h * info.width / info.height, h);

    logoY += h + 3;
  }

  const preamble = [title ?? t(d.kind), g.legalName, g.addressDetails?.formatted || [g.street, g.city, g.province, g.postalCode, g.country].filter(Boolean).join(', '), [g.phone, g.email, g.website].filter(Boolean).join(' · '), `${t('date')}: ${d.date} · ${t('dueDate')}: ${d.dueDate} · ${t('revision')}: ${d.revision}`, t(`statuses.${d.status}`), `${d.customer.firstName} ${d.customer.lastName}`, d.customer.address?.formatted ?? '', [d.customer.phone, d.customer.email].filter(Boolean).join(' · '), `${d.vehicle.year} ${d.vehicle.make} ${d.vehicle.model} · ${d.vehicle.vin} · ${d.vehicle.licensePlate}`, `${t('mileage')}: ${d.mileage ?? ''}`, d.problem, d.proposedWork, d.performedWork].filter(Boolean);

  autoTable(pdf, { ...options, startY: logoY, theme: 'plain', body: preamble.map(v => [text(v)]) });

  const lastY = () => (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;

  autoTable(pdf, { ...options, startY: lastY() + 5, head: [['description', 'quantity', 'unit', 'unitPriceCents', 'discountCents', 'taxes', 'total'].map(k => t(k))], body: d.lines.map((l, i) => [text(l.description), text(l.quantity), text(l.unit), money(l.unitPriceCents), money(l.discountCents), [l.gst ? t('gst') : '', l.qst ? t('qst') : ''].filter(Boolean).join(' / '), money(totals.lines[i].netCents)]), columnStyles: { 1: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 6: { halign: 'right' } }, headStyles: { fillColor: [35, 56, 77] }, showHead: 'everyPage' });

  const summary = [[t('subtotal'), money(totals.subtotalCents)], [`${t('gst')} (${d.taxes.gst.ratePercent} %)`, money(totals.gstCents)], [`${t('qst')} (${d.taxes.qst.ratePercent} %)`, money(totals.qstCents)], [t('total'), money(totals.totalCents)]];

  const state = commercialRepository.read();

  if (d.kind === 'invoice' && state.documents.some(v => v.id === d.id) && !title) {
    const balance = invoiceBalance(state, d.id);

    summary.push([t('payments'), money(balance.paidCents)], [t('creditNote'), money(balance.creditCents)], [t('balance'), money(balance.balanceCents)]);
  }

  autoTable(pdf, { ...options, startY: lastY() + 5, theme: 'plain', body: summary.map(row => row.map(text)), columnStyles: { 1: { halign: 'right' } } });

  const footer = [d.terms, d.creditTotals ? t('creditRoundingHint') : '', ...d.approvals.map(a => `${t('approver')}: ${a.name} · ${a.timestamp} · ${t(`approvalMethods.${a.method}`)} · ${t('revision')} ${a.revision}`), d.taxes.gst.registered ? `${t('gst')}: ${g.gstNumber}` : '', d.taxes.qst.registered ? `${t('qst')}: ${g.qstNumber}` : ''].filter(Boolean);

  autoTable(pdf, { ...options, startY: lastY() + 4, theme: 'plain', body: footer.map(v => [text(v)]) });

  const pages = pdf.getNumberOfPages();

  for (let page = 1;page <= pages;page++) {
    pdf.setPage(page);

    pdf.setFontSize(8);

    pdf.setTextColor(90);

    pdf.text(`${text(d.number)} · CAD`, 16, 267);

    pdf.text(`${page} / ${pages}`, width - 16, 267, { align: 'right' });
  }

  return pdf;
}
export async function downloadDocumentPdf(d: CommercialDocument, language: string, title?: string) {
  const pdf = await buildDocumentPdf(d, language, title);

  pdf.save(`${d.number.replace(/[^a-zA-Z0-9-]/g, '_')}-${language}.pdf`);
}
