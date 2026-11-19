// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { theme } from '../../app/theme';
import { buildServerInvoicePdf } from './commercial.pdf';
import type { ServerInvoiceDetail } from './billing.repository';

describe('Persisted invoice PDF', () => {
  it('keeps the stored business identity, logo and terms in a newly issued PDF', async () => {
    const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGNkYPjPwMDAxMDAwMDAAAALHwEDmIWXfgAAAABJRU5ErkJggg==';
    const invoice: ServerInvoiceDetail = {
      id: '65a1de94-eaf0-4cb1-9db0-93f9c8e66194', interventionId: '6222aa0e-3923-43ac-942d-d87eea76a2d6',
      number: 21, subtotalCents: 10000, gstCents: 0, qstCents: 0, totalCents: 10000,
      issuedAt: '2026-11-18 12:00:00', paidCents: 0, balanceCents: 10000, payments: [],
      snapshot: { schemaVersion: 3, gstRate: 0, qstRate: 0, document: {
        sellerName: 'ViCarTech at issue', customerName: 'Synthetic Customer', vehicleDescription: '2020 Test Car',
        intervention: { id: '6222aa0e-3923-43ac-942d-d87eea76a2d6', description: 'Synthetic service', laborHours: '1.0000', laborRateCents: 10000 },
        parts: [], details: { sellerLegalName: null, sellerAddress: '1 Test Street', sellerPhone: null,
          sellerEmail: null, gstNumber: null, qstNumber: null, customerAddress: null,
          customerPhone: null, customerEmail: null, vehicleVin: null, vehiclePlate: null,
          paymentTerms: 'Synthetic terms', sellerLogo: logo, invoicePrefix: 'VC-',
          warrantyTerms: 'Synthetic warranty', commercialNotes: 'Synthetic note', thankYouMessage: 'Thank you' },
      } },
    };
    const content = (await buildServerInvoicePdf(invoice, 'en-CA')).output();
    for (const expected of ['ViCarTech at issue', 'VC-', 'Synthetic terms', 'Synthetic warranty', 'Synthetic note', 'Thank you', '/Subtype /Image']) {
      expect(content).toContain(expected);
    }
  });
  it('renders the stored snapshot and stored totals without consulting current prices', async () => {
    const invoice: ServerInvoiceDetail = {
      id: '65a1de94-eaf0-4cb1-9db0-93f9c8e66194', interventionId: '6222aa0e-3923-43ac-942d-d87eea76a2d6',
      number: 7, subtotalCents: 10000, gstCents: 500, qstCents: 998, totalCents: 11498,
      issuedAt: '2026-11-17 12:00:00', paidCents: 0, balanceCents: 11498, payments: [],
      snapshot: { schemaVersion: 1, gstRate: 5000, qstRate: 9975, document: {
        sellerName: 'Historical Garage', customerName: 'Historical Customer', vehicleDescription: '2024 Honda Civic',
        intervention: { id: '6222aa0e-3923-43ac-942d-d87eea76a2d6', description: 'Historical inspection', laborHours: '1.0000', laborRateCents: 10000 },
      } },
    };
    const pdf = await buildServerInvoicePdf(invoice, 'en-CA');
    const content = pdf.output();
    expect(content.startsWith('%PDF-')).toBe(true);
    expect(content).toContain('Historical Garage');
    expect(content).toContain('Historical Customer');
    expect(content).toContain('Historical inspection');
    expect(content).toContain('114.98');
    const primaryRgb = theme.palette.primary.main.match(/[\da-f]{2}/gi)?.map(channel =>
      (Number.parseInt(channel, 16) / 255).toFixed(3)).join(' ');
    expect(content).toContain(`${primaryRgb} rg`);
  });

  it('includes historical contact details, tax numbers, payments and the stored balance', async () => {
    const invoice: ServerInvoiceDetail = {
      id: '65a1de94-eaf0-4cb1-9db0-93f9c8e66194', interventionId: '6222aa0e-3923-43ac-942d-d87eea76a2d6',
      number: 8, subtotalCents: 10000, gstCents: 500, qstCents: 998, totalCents: 11498,
      issuedAt: '2026-11-17 12:00:00', paidCents: 5000, balanceCents: 6498,
      payments: [{ id: '943379cf-c99d-49d9-876b-bc9d9566f117', amountCents: 5000, method: 'cash', paidAt: '2026-11-17' }],
      snapshot: { schemaVersion: 2, gstRate: 5000, qstRate: 9975, document: {
        sellerName: 'Historical Garage', customerName: 'Historical Customer', vehicleDescription: '2024 Honda Civic',
        intervention: { id: '6222aa0e-3923-43ac-942d-d87eea76a2d6', description: 'Historical inspection', laborHours: '1.0000', laborRateCents: 10000 },
        details: { sellerLegalName: 'Historical Legal Name', sellerAddress: '123 Test Street', sellerPhone: '555-0100', sellerEmail: 'garage@example.invalid',
          gstNumber: 'TEST-GST', qstNumber: 'TEST-QST', customerAddress: '456 Test Road', customerPhone: '555-0101', customerEmail: 'client@example.invalid',
          vehicleVin: 'TESTVIN', vehiclePlate: 'TESTPLATE', paymentTerms: 'Due on receipt' },
      } },
    };
    const content = (await buildServerInvoicePdf(invoice, 'en-CA')).output();
    for (const expected of ['123 Test Street', '456 Test Road', 'TEST-GST', 'TEST-QST', 'TESTVIN', 'TESTPLATE', 'Due on receipt', '50.00', '64.98']) {
      expect(content).toContain(expected);
    }
    if (invoice.snapshot.schemaVersion !== 2) throw new Error('Expected a version 2 synthetic invoice.');
    const withPart: ServerInvoiceDetail = { ...invoice, snapshot: { ...invoice.snapshot, schemaVersion: 3, document: {
      ...invoice.snapshot.document, parts: [{ id: '8e6e11ec-ef7f-4f84-8cd2-2850405ad9cc', productId: 'af8c7bbb-8a76-4c0b-a265-d90521383da4', sku: 'TEST-FILTER', nameFr: 'Filtre historique', nameEn: 'Historical filter', quantityUnits: 1500, unitPriceCents: 1200, totalCents: 1800 }],
    } } };
    const partContent = (await buildServerInvoicePdf(withPart, 'en-CA')).output();
    expect(partContent).toContain('TEST-FILTER');
    expect(partContent).toContain('Historical filter');
    expect(partContent).toContain('18.00');
  });

  it('renders bilingual, untaxed, partially and fully paid invoices from stored amounts', async () => {
    const invoice: ServerInvoiceDetail = {
      id: '65a1de94-eaf0-4cb1-9db0-93f9c8e66194', interventionId: '6222aa0e-3923-43ac-942d-d87eea76a2d6',
      number: 19, subtotalCents: 20000, gstCents: 0, qstCents: 0, totalCents: 20000,
      paidCents: 7500, balanceCents: 12500, issuedAt: '2026-11-18',
      payments: [{ id: '943379cf-c99d-49d9-876b-bc9d9566f117', amountCents: 7500, method: 'cash', paidAt: '2026-11-18' }],
      snapshot: { schemaVersion: 1, gstRate: 0, qstRate: 0, document: {
        sellerName: 'ViCarTech', customerName: 'Client fictif', vehicleDescription: '2020 Test Car',
        intervention: { id: '6222aa0e-3923-43ac-942d-d87eea76a2d6', description: 'Automotive locksmith service', laborHours: '2.0000', laborRateCents: 10000 },
      } },
    };
    const french = (await buildServerInvoicePdf(invoice, 'fr-CA')).output();
    const english = (await buildServerInvoicePdf(invoice, 'en-CA')).output();
    expect(french).toContain('FACTURE');
    expect(english).toContain('INVOICE');
    for (const [content, language] of [[french, 'fr-CA'], [english, 'en-CA']] as const) {
      for (const amountCents of [7500, 12500, 20000]) {
        const formatted = new Intl.NumberFormat(language, { style: 'currency', currency: 'CAD' })
          .format(amountCents / 100).replace(/[\u00a0\u202f]/g, ' ');
        expect(content).toContain(formatted);
      }
    }
    const paid = (await buildServerInvoicePdf({ ...invoice, paidCents: 20000, balanceCents: 0,
      payments: [{ ...invoice.payments[0], amountCents: 20000 }] }, 'en-CA')).output();
    expect(paid).toContain('0.00');
  });

  it('marks a preview as unissued and never assigns an invoice number', async () => {
    const preview = {
      interventionId: '6222aa0e-3923-43ac-942d-d87eea76a2d6',
      subtotalCents: 10000, gstCents: 500, qstCents: 998, totalCents: 11498,
      previewHash: 'a'.repeat(64),
      snapshot: { schemaVersion: 3 as const, gstRate: 5000, qstRate: 9975, document: {
        sellerName: 'ViCarTech', customerName: 'Client fictif', vehicleDescription: '2020 Test Car',
        details: { sellerLegalName: null, sellerAddress: null, sellerPhone: null, sellerEmail: null,
          gstNumber: null, qstNumber: null, customerAddress: null, customerPhone: null, customerEmail: null,
          vehicleVin: null, vehiclePlate: null, paymentTerms: null },
        intervention: { id: '6222aa0e-3923-43ac-942d-d87eea76a2d6', description: 'Inspection', laborHours: '1.0000', laborRateCents: 10000 },
        parts: [],
      } },
    };
    const french = (await buildServerInvoicePdf(preview, 'fr-CA')).output();
    const english = (await buildServerInvoicePdf(preview, 'en-CA')).output();
    expect(french).toContain('BROUILLON');
    expect(french).toContain('NON ÉMIS');
    expect(english).toContain('DRAFT');
    expect(english).toContain('NOT ISSUED');
    expect(french).not.toContain('FACTURE N');
  });

  it('paginates many stored parts without changing the stored totals', async () => {
    const parts = Array.from({ length: 45 }, (_, index) => ({
      id: `8e6e11ec-ef7f-4f84-8cd2-${String(index + 1).padStart(12, '0')}`,
      productId: 'af8c7bbb-8a76-4c0b-a265-d90521383da4', sku: `PART-${index + 1}`,
      nameFr: `Pièce de serrurerie automobile ${index + 1} avec une description assez longue pour revenir à la ligne dans le tableau`,
      nameEn: `Automotive locksmith part ${index + 1} with a description long enough to wrap inside the table`,
      quantityUnits: 1000, unitPriceCents: 2000, totalCents: 2000,
    }));
    const invoice: ServerInvoiceDetail = {
      id: '65a1de94-eaf0-4cb1-9db0-93f9c8e66194', interventionId: '6222aa0e-3923-43ac-942d-d87eea76a2d6',
      number: 20, subtotalCents: 100000, gstCents: 5000, qstCents: 9975, totalCents: 114975,
      paidCents: 50000, balanceCents: 64975, issuedAt: '2026-11-18',
      payments: [{ id: '943379cf-c99d-49d9-876b-bc9d9566f117', amountCents: 50000, method: 'debit', paidAt: '2026-11-18' }],
      snapshot: { schemaVersion: 3, gstRate: 5000, qstRate: 9975, document: {
        sellerName: 'ViCarTech', customerName: 'Client fictif', vehicleDescription: '2020 Test Car',
        details: { sellerLegalName: null, sellerAddress: '123 rue Exemple, Québec', sellerPhone: '555-0100', sellerEmail: 'test@example.invalid',
          gstNumber: 'TPS-TEST', qstNumber: 'TVQ-TEST', customerAddress: '456 rue Exemple', customerPhone: null,
          customerEmail: null, vehicleVin: 'VINTEST', vehiclePlate: 'TEST123', paymentTerms: 'Conditions fictives pour essai' },
        intervention: { id: '6222aa0e-3923-43ac-942d-d87eea76a2d6', description: 'Programmation de clé', laborHours: '2.0000', laborRateCents: 5000 },
        parts,
      } },
    };
    const pdf = await buildServerInvoicePdf(invoice, 'fr-CA');
    expect(pdf.getNumberOfPages()).toBeGreaterThan(1);
    expect(pdf.output()).toContain('PART-45');
    expect(pdf.output()).toContain('649,75');
  });
});
