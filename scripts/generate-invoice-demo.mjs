import { writeFile } from 'node:fs/promises';
import { JSDOM } from 'jsdom';
import { createServer } from 'vite';

const detailed = process.argv.includes('--long');
const outputPath = process.argv.find(argument => argument.endsWith('.pdf'))
  ?? `/tmp/vicartech-invoice-demo-${detailed ? 'long' : 'normal'}-fr-CA.pdf`;
const browser = new JSDOM('', { url: 'https://localhost:8443/' });
globalThis.window = browser.window;
globalThis.document = browser.window.document;
globalThis.localStorage = browser.window.localStorage;
const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom' });

try {
  const { buildServerInvoicePdf } = await server.ssrLoadModule('/src/features/commercial/commercial.pdf.ts');
  const regularParts = [
    ['KEY-001', 'Clé automobile programmable', 2, 4500],
    ['CASE-014', 'Boîtier de télécommande', 1, 2800],
    ['BAT-2032', 'Pile de télécommande', 1, 600],
    ['LOCK-008', 'Cylindre de serrure', 1, 9500],
  ].map(([sku, nameFr, quantityUnits, unitPriceCents], index) => ({
    id: `8e6e11ec-ef7f-4f84-8cd2-${String(index + 1).padStart(12, '0')}`,
    productId: 'af8c7bbb-8a76-4c0b-a265-d90521383da4',
    sku, nameFr, nameEn: null,
    quantityUnits: quantityUnits * 1000, unitPriceCents,
    totalCents: quantityUnits * unitPriceCents,
  }));
  const additionalParts = detailed ? Array.from({ length: 42 }, (_, index) => ({
    id: `8e6e11ec-ef7f-4f84-8cd2-${String(index + 5).padStart(12, '0')}`,
    productId: 'af8c7bbb-8a76-4c0b-a265-d90521383da4',
    sku: `DEMO-${String(index + 1).padStart(3, '0')}`,
    nameFr: `Composant fictif de serrurerie automobile ${index + 1} — description détaillée pour vérifier le retour à la ligne et la pagination`,
    nameEn: null, quantityUnits: 1000, unitPriceCents: 1200, totalCents: 1200,
  })) : [];
  const parts = [...regularParts, ...additionalParts];
  const subtotalCents = 20000 + parts.reduce((sumCents, part) => sumCents + part.totalCents, 0);
  const gstCents = Math.round(subtotalCents * 0.05);
  const qstCents = Math.round(subtotalCents * 0.09975);
  const totalCents = subtotalCents + gstCents + qstCents;
  const paidCents = 20000;
  const invoice = {
    id: '65a1de94-eaf0-4cb1-9db0-93f9c8e66194',
    interventionId: '6222aa0e-3923-43ac-942d-d87eea76a2d6',
    number: detailed ? 25 : 24, issuedAt: '2026-11-18',
    subtotalCents, gstCents, qstCents, totalCents, paidCents, balanceCents: totalCents - paidCents,
    payments: [{ id: '943379cf-c99d-49d9-876b-bc9d9566f117', amountCents: 20000,
      method: 'debit', paidAt: '2026-11-18' }],
    snapshot: { schemaVersion: 3, gstRate: 5000, qstRate: 9975, document: {
      sellerName: 'ViCarTech', customerName: 'Camille Exemple', vehicleDescription: '2021 Toyota Corolla',
      details: { sellerLegalName: null, sellerAddress: '123 rue Exemple, Québec (QC)',
        sellerPhone: '555-0100', sellerEmail: 'garage@example.invalid',
        gstNumber: 'TPS-EXEMPLE', qstNumber: 'TVQ-EXEMPLE',
        customerAddress: '456 avenue Fictive, Québec (QC)', customerPhone: '555-0112',
        customerEmail: 'client@example.invalid', vehicleVin: 'VIN-EXEMPLE', vehiclePlate: 'DEMO123',
        paymentTerms: 'Modalités fictives pour démonstration seulement' },
      intervention: { id: '6222aa0e-3923-43ac-942d-d87eea76a2d6',
        description: 'Diagnostic, programmation et vérification de la clé automobile',
        laborHours: '2.0000', laborRateCents: 10000 },
      parts,
    } },
  };
  const pdf = await buildServerInvoicePdf(invoice, 'fr-CA');
  await writeFile(outputPath, Buffer.from(pdf.output('arraybuffer')));
  process.stdout.write(`${outputPath}\n`);
} finally {
  await server.close();
  browser.window.close();
}
