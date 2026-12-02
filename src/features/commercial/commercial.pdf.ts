import i18n from '../../app/i18n';
import { theme } from '../../app/theme';
import type { CommercialDocument } from './commercial.types';
import type { ServerInvoiceDetail, ServerInvoicePreview } from './billing.repository';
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

  const logoData = await imageAsDataUrl(g.logo);
  if (logoData) {
    const info = pdf.getImageProperties(logoData);

    const h = Math.min(20, 40 * info.height / info.width);

    pdf.addImage(logoData, '', 16, 26, h * info.width / info.height, h);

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

async function imageAsDataUrl(imageSource: string): Promise<string | null> {
  if (/^data:image\/(png|jpeg|webp);base64,/.test(imageSource)) return imageSource;
  if (!imageSource.startsWith('/api/v1/company-logo/')) return null;
  const response = await fetch(imageSource, { credentials: 'include' });
  if (!response.ok) return null;
  const imageBlob = await response.blob();
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(imageBlob);
  });
}
export async function downloadDocumentPdf(d: CommercialDocument, language: string, title?: string) {
  const pdf = await buildDocumentPdf(d, language, title);

  pdf.save(`${d.number.replace(/[^a-zA-Z0-9-]/g, '_')}-${language}.pdf`);
}

export async function buildServerInvoicePdf(invoice: ServerInvoiceDetail | ServerInvoicePreview, language: string) {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import('jspdf'), import('jspdf-autotable')]);
  const pdf = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const t = i18n.getFixedT(language, 'commercial');
  const money = (amountCents: number) => new Intl.NumberFormat(language, { style: 'currency', currency: 'CAD' }).format(amountCents / 100).replace(/[\u00a0\u202f]/g, ' ');
  const snapshot = invoice.snapshot.document;
  const isDraft = 'previewHash' in invoice;
  const invoiceNumber = isDraft ? null : invoice.number;
  const details = snapshot.details;
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const margin = 15;
  const contentWidth = pageWidth - 2 * margin;
  const primaryColor = theme.palette.primary.main;
  const dark: [number, number, number] = [44, 44, 44];
  const pale: [number, number, number] = [246, 246, 246];
  const line: [number, number, number] = [190, 190, 190];
  const clean = (value: string | null | undefined) => (value ?? '').trim();
  const present = (value: string | null | undefined): value is string => clean(value).length > 0;
  const quantity = (value: number) => new Intl.NumberFormat(language, { maximumFractionDigits: 3 }).format(value);
  const lastTableY = () => (pdf as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const sellerLogo = details?.sellerLogo ? await imageAsDataUrl(details.sellerLogo) : null;

  pdf.setProperties({ title: isDraft ? t('pdf.draftTitle') : `${t('invoice')} ${invoiceNumber}`, author: snapshot.sellerName });

  // The issued snapshot is the source for every item; current prices and settings must not alter an issued invoice.
  const drawHeader = () => {
    pdf.setDrawColor(...line);
    pdf.setLineWidth(0.25);
    pdf.rect(margin, 12, 26, 22);
    if (sellerLogo) {
      try {
        const image = pdf.getImageProperties(sellerLogo);
        const height = Math.min(19, 23 * image.height / image.width);
        pdf.addImage(sellerLogo, '', margin + (26 - height * image.width / image.height) / 2, 13, height * image.width / image.height, height);
      } catch { pdf.text('VC', margin + 13, 25, { align: 'center' }); }
    } else {
      pdf.text('VC', margin + 13, 25, { align: 'center' });
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(17);
    pdf.setTextColor(...dark);
    pdf.setFontSize(13);
    pdf.text(snapshot.sellerName, margin + 31, 18, { maxWidth: 105 });
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    const sellerContact = [details?.sellerLegalName, details?.sellerAddress,
      [details?.sellerPhone, details?.sellerSecondaryPhone].filter(present).join(' · '), details?.sellerEmail, details?.sellerWebsite]
      .filter(present);
    sellerContact.forEach((contact, index) => pdf.text(clean(contact), margin + 31, 23 + index * 3.7, { maxWidth: 105 }));
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.text(isDraft ? t('pdf.draftTitle') : t('pdf.invoiceNumber'), pageWidth - margin, 17, { align: 'right' });
    pdf.setTextColor(primaryColor);
    pdf.setFontSize(15);
    pdf.text(isDraft ? t('pdf.notIssued') : `${details?.invoicePrefix ?? ''}${invoiceNumber}`, pageWidth - margin, 24, { align: 'right' });
    pdf.setTextColor(...dark);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(8);
    if (!isDraft) pdf.text(`${t('date')}: ${invoice.issuedAt}`, pageWidth - margin, 30, { align: 'right' });
    pdf.setDrawColor(...line);
    pdf.line(margin, 38, pageWidth - margin, 38);
  };

  const customerLines = [snapshot.customerName, details?.customerAddress, details?.customerPhone, details?.customerEmail].filter(present);
  const vehicleLines = [snapshot.vehicleDescription,
    present(details?.vehiclePlate) ? `${t('pdf.plate')}: ${details.vehiclePlate}` : null,
    present(details?.vehicleVin) ? `VIN: ${details.vehicleVin}` : null].filter(present);
  autoTable(pdf, {
    startY: 43, margin: { left: margin, right: margin }, tableWidth: contentWidth,
    theme: 'grid', head: [[t('pdf.customer'), t('pdf.vehicle')]],
    body: [[{ content: customerLines.join('\n') }, { content: vehicleLines.join('\n') }]],
    styles: { font: 'helvetica', fontSize: 8.5, textColor: dark, lineColor: line, lineWidth: 0.25, cellPadding: 3, overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: dark, textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: contentWidth / 2 }, 1: { cellWidth: contentWidth / 2 } },
  });

  const businessDetails = [
    present(details?.gstNumber) ? `${t('gst')}: ${details.gstNumber}` : null,
    present(details?.qstNumber) ? `${t('qst')}: ${details.qstNumber}` : null,
    `${t('pdf.workReference')}: ${snapshot.intervention.id}`,
    snapshot.intervention.laborRateCents > 0 ? `${t('pdf.hourlyRate')}: ${money(snapshot.intervention.laborRateCents)}` : null,
  ].filter(present);
  autoTable(pdf, {
    startY: lastTableY() + 4, margin: { left: margin, right: margin }, tableWidth: contentWidth,
    theme: 'plain', body: [[businessDetails.join('    |    ')]],
    styles: { font: 'helvetica', fontSize: 7.5, textColor: dark, cellPadding: 1.5, overflow: 'linebreak' },
  });

  const laborHours = Number(snapshot.intervention.laborHours);
  const partsTotalCents = (snapshot.parts ?? []).reduce((totalCents, part) => totalCents + part.totalCents, 0);
  const laborTotalCents = invoice.subtotalCents - partsTotalCents;
  const workRows = [
    [quantity(laborHours), '', snapshot.intervention.description, money(snapshot.intervention.laborRateCents), t('lineKinds.labor'), money(laborTotalCents)],
    ...(snapshot.parts ?? []).map(part => [quantity(part.quantityUnits / 1000), part.sku,
      language.startsWith('fr') ? part.nameFr : part.nameEn || part.nameFr,
      money(part.unitPriceCents), t('lineKinds.part'), money(part.totalCents)]),
  ];
  autoTable(pdf, {
    startY: lastTableY() + 5, margin: { left: margin, right: margin, top: 43, bottom: 20 },
    tableWidth: contentWidth, theme: 'grid', showHead: 'everyPage',
    rowPageBreak: 'avoid',
    head: [[t('pdf.quantityShort'), t('pdf.reference'), t('description'), t('pdf.unitPriceShort'), t('pdf.type'), t('pdf.amount')]],
    body: workRows,
    styles: { font: 'helvetica', fontSize: 8, textColor: dark, lineColor: line, lineWidth: 0.2, cellPadding: 2.4, overflow: 'linebreak' },
    headStyles: { fillColor: dark, textColor: [255, 255, 255], fontStyle: 'bold' },
    columnStyles: { 0: { cellWidth: 14, halign: 'right' }, 1: { cellWidth: 26 },
      2: { cellWidth: 66 }, 3: { cellWidth: 29, halign: 'right' }, 4: { cellWidth: 24 },
      5: { cellWidth: contentWidth - 159, halign: 'right' } },
  });

  const totalsRows = [
    [t('subtotal'), money(invoice.subtotalCents)], [t('gst'), money(invoice.gstCents)],
    [t('qst'), money(invoice.qstCents)], [t('total'), money(invoice.totalCents)],
    [t('pdf.amountPaid'), money(isDraft ? 0 : invoice.paidCents)], [t('pdf.balanceRemaining'), money(isDraft ? invoice.totalCents : invoice.balanceCents)],
  ];
  autoTable(pdf, {
    startY: lastTableY() + 5, margin: { left: pageWidth - margin - 80, right: margin, top: 43, bottom: 20 },
    tableWidth: 80, theme: 'grid', body: totalsRows,
    styles: { font: 'helvetica', fontSize: 8.5, textColor: dark, lineColor: line, lineWidth: 0.2, cellPadding: 2 },
    columnStyles: { 0: { cellWidth: 43 }, 1: { cellWidth: 37, halign: 'right' } },
    didParseCell: (data) => {
      if (data.section === 'body' && (data.row.index === 3 || data.row.index === 5)) {
        data.cell.styles.fontStyle = 'bold';
        data.cell.styles.textColor = primaryColor;
        if (data.row.index === 3) data.cell.styles.fillColor = pale;
      }
    },
  });

  const terms = [
    present(details?.paymentTerms) ? `${t('pdf.paymentTerms')}: ${details.paymentTerms}` : null,
    !isDraft && details?.paymentDueDays != null ? `${t('dueDate')}: ${new Date(new Date(invoice.issuedAt).getTime() + details.paymentDueDays * 86400000).toLocaleDateString(language)}` : null,
    details?.commercialNotes, details?.warrantyTerms, details?.thankYouMessage,
  ].filter(present).map(value => [value]);
  autoTable(pdf, {
    startY: lastTableY() + 7, margin: { left: margin, right: margin, top: 43, bottom: 20 },
    tableWidth: contentWidth, theme: 'plain', body: [
      ...terms, [`${t('date')}: ____________________       ${t('pdf.customerSignature')}: ______________________________`],
    ],
    styles: { font: 'helvetica', fontSize: 8, textColor: dark, cellPadding: 2, overflow: 'linebreak' },
  });

  const pageCount = pdf.getNumberOfPages();
  for (let pageNumber = 1; pageNumber <= pageCount; pageNumber++) {
    pdf.setPage(pageNumber);
    drawHeader();
    pdf.setDrawColor(...line);
    pdf.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14);
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(7);
    pdf.setTextColor(...dark);
    pdf.text(isDraft ? t('pdf.draftTitle') : `${t('pdf.invoiceNumber')} ${invoiceNumber}`, margin, pageHeight - 9);
    pdf.text(`${pageNumber} / ${pageCount}`, pageWidth - margin, pageHeight - 9, { align: 'right' });
  }
  return pdf;
}

export async function downloadServerInvoicePdf(invoice: ServerInvoiceDetail, language: string): Promise<void> {
  const pdf = await buildServerInvoicePdf(invoice, language);
  pdf.save(`invoice-${invoice.number}-${language}.pdf`);
}
