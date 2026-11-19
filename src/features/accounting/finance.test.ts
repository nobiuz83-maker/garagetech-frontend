// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { unzipSync, strFromU8 } from 'fflate';
import { createTestStorage } from '../../test/storage';
import { addClient } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { getSettings, saveSettings } from '../settings/settings.storage';
import { commercialService, blankDraft, blankLine } from '../commercial/commercial.service';
import { commercialRepository, emptyCommercialState } from '../commercial/commercial.repository';
import { saveSupplier } from '../suppliers/supplier.storage';
import { accountingRepository as repo, ACCOUNTING_KEY, emptyAccounting, closePeriod, trialBalance, validateAccounting } from './accounting';
import { syncCommercial, billBalance, saveBill, postBill, payBill, cancelDraftBill, creditBill, createFinancialAccount, transferMoney, saveTrip, saveOdometer, mileageSummary, configureTaxes, addThresholdSale } from './finance.service';
import { financialReport, taxReport, thresholdReport, ledgerRows, supplierAging } from './finance.reports';
import { exportAccountingBackup, importAccountingBackup } from './finance.backup';
import { reportCsv, reportXlsx, reportPdf } from './finance.exports';
import { MAX_RECEIPT_BYTES, validateReceipt } from './finance.attachments';
import type { BillInput } from './finance.schema';
import type { ExportReport } from './finance.exports';
beforeEach(() => vi.stubGlobal('localStorage', createTestStorage()));
afterEach(() => vi.unstubAllGlobals());
function customer() {
  const client = addClient({ firstName: 'Ada', lastName: 'Test', phone: '', email: '' }, { make: 'Toyota', model: 'Yaris', year: 2020, vin: 'VIN', licensePlate: 'QC' });
  const settings = getSettings(); settings.garage.legalName = 'ViCarTech'; saveSettings(settings);
  return { client, vehicle: getVehicles().find(v => v.clientId === client.id)! };
}
function invoice() {
  const { client, vehicle } = customer();
  const d = commercialService.save('invoice', { ...blankDraft(), date: '2026-01-01', dueDate: '2026-01-31', clientId: client.id, vehicleId: vehicle.id, lines: [{ ...blankLine(), description: 'Repair', unitPriceCents: 10000 }] });
  return commercialService.transition(d.id, 'issued');
}
function supplier() {
  return saveSupplier({ tradeName: 'Parts', legalName: '', accountNumber: '', contact: '', phone: '', email: '', website: '', paymentTerms: '', currency: 'CAD', notes: '', active: true });
}
function billInput(): BillInput {
  return { kind: 'expense', date: '2026-01-10', documentDate: '2026-01-10', dueDate: '2026-02-10', supplierId: '', number: 'BILL-1', description: 'Supplies', categoryId: 'supplies', classification: 'current', netCents: 10000, gstCents: 500, qstCents: 998, otherTaxCents: 0, businessPercent: 100, gstEligiblePercent: 0, qstEligiblePercent: 0, eligibilityReason: '', evidenceReference: '', purchaseId: '', receiptId: '', notes: '' };
}
function registered() { const settings = getSettings(); settings.garage.legalName = 'ViCarTech'; settings.garage.gstNumber = '123456789RT0001'; settings.garage.qstNumber = '1234567890TQ0001'; settings.taxes.gst.registered = true; settings.taxes.qst.registered = true; settings.taxes.gst.registrationEffectiveDate = '2026-01-01'; settings.taxes.qst.registrationEffectiveDate = '2026-01-01'; saveSettings(settings); }
it('integrates issued invoices and partial payments once without a second sale', () => {
  const d = invoice(); commercialService.recordPayment({ invoiceId: d.id, date: '2026-01-02', amountCents: 4000, method: 'cash', reference: 'P1', notes: '', actor: '' });
  expect(syncCommercial()).toBe(2); expect(syncCommercial()).toBe(0);
  const s = repo.read(); expect(financialReport(s).revenueCents).toBe(10000);
  expect(trialBalance(s).find(r => r.account.id === 'receivables')?.balanceCents).toBe(6000);
  expect(trialBalance(s).find(r => r.account.id === 'cash')?.balanceCents).toBe(4000);
});
it('posts credit notes and refunds without double counting and handles fully credited invoices', () => {
  const d = invoice(); const p = commercialService.recordPayment({ invoiceId: d.id, date: '2026-01-02', amountCents: 10000, method: 'bank', reference: 'P1', notes: '', actor: '' });
  const c = commercialService.credit(d.id, d.lines, 'Correction');
  commercialService.refund({ paymentId: p.id, creditNoteId: c.id, reason: 'Refund', date: c.date, amountCents: 10000, method: 'bank', reference: 'R1', notes: '', actor: '' });
  expect(syncCommercial()).toBe(4); expect(syncCommercial()).toBe(0);
  expect(financialReport(repo.read()).revenueCents).toBe(0); expect(trialBalance(repo.read()).every(r => r.balanceCents === 0)).toBe(true);
});
it('does not import drafts, cancelled invoices, estimates or purchase orders', () => {
  const d = invoice(); const state = commercialRepository.read(); state.documents[0] = { ...d, status: 'draft' };
  expect(syncCommercial(state)).toBe(0);
  state.documents[0].status = 'cancelled'; expect(syncCommercial(state)).toBe(0);
});
it('synchronizes atomically, refusing closed dates and changed source data', () => {
  invoice(); closePeriod('2026-01-01', '2026-01-31'); const before = localStorage.getItem(ACCOUNTING_KEY);
  expect(() => syncCommercial()).toThrow('closed'); expect(localStorage.getItem(ACCOUNTING_KEY)).toBe(before);
});
it('detects removed previously posted source records', () => {
  invoice(); syncCommercial(); expect(() => syncCommercial(emptyCommercialState())).toThrow('sourceChanged');
});
it('uses explicit financial account assignments and locks posted assignments', () => {
  const d = invoice(), a = createFinancialAccount({ name: 'Business bank', type: 'bank', currency: 'CAD', openingDate: '2026-01-01', openingCents: 0, active: true });
  const p = commercialService.recordPayment({ invoiceId: d.id, date: '2026-01-02', amountCents: 4000, method: 'bank', reference: 'P1', notes: '', actor: '' });
  syncCommercial(commercialRepository.read(), { [p.id]: a.id });
  expect(trialBalance(repo.read()).find(r => r.account.id === a.id)?.balanceCents).toBe(4000);
  expect(() => syncCommercial(commercialRepository.read(), { [p.id]: 'bank' })).toThrow('immutable');
});
it('edits drafts, posts suppliers bills and supports partial/full payment with immutable history', () => {
  const input = { ...billInput(), kind: 'supplierInvoice' as const, supplierId: supplier().id };
  let b = saveBill(input); b = saveBill({ ...input, description: 'Edited' }, b.id); postBill(b.id);
  expect(() => saveBill(input, b.id)).toThrow('immutable');
  payBill({ billId: b.id, date: b.date, amountCents: 4000, accountId: 'bank', method: 'bank', reference: 'P1', notes: '' });
  expect(billBalance(repo.read(), b)).toBe(7498);
  payBill({ billId: b.id, date: b.date, amountCents: 7498, accountId: 'bank', method: 'bank', reference: 'P2', notes: '' });
  expect(billBalance(repo.read(), b)).toBe(0); expect(supplierAging(repo.read(), '2026-03-01')[0].days).toBe(19);
  expect(() => payBill({ billId: b.id, date: b.date, amountCents: 1, accountId: 'bank', method: 'bank', reference: 'P3', notes: '' })).toThrow('overpayment');
});
it('prevents duplicate bills across expense and supplier invoice pages', () => {
  const s = supplier(); saveBill({ ...billInput(), supplierId: s.id });
  expect(() => saveBill({ ...billInput(), supplierId: s.id, kind: 'supplierInvoice' })).toThrow('duplicate');
});
it('rejects incompatible purchase/receipt associations', () => {
  expect(() => saveBill({ ...billInput(), purchaseId: crypto.randomUUID() })).toThrow('association');
});
it('cancels drafts and credits unpaid posted bills through an immutable reversal', () => {
  const draft = saveBill(billInput()); cancelDraftBill(draft.id); expect(() => postBill(draft.id)).toThrow('immutable');
  const b = saveBill({ ...billInput(), number: 'B2' }); postBill(b.id); creditBill(b.id, '2026-02-01', 'Supplier credit');
  expect(billBalance(repo.read(), b)).toBe(0); expect(financialReport(repo.read()).expenseCents).toBe(0);
  expect(() => creditBill(b.id, '2026-02-02', 'Again')).toThrow();
});
it('does not automatically recover purchase taxes for unregistered businesses', () => {
  const b = saveBill(billInput()); postBill(b.id); const r = taxReport(repo.read());
  expect(r.gstCreditCents).toBe(0); expect(r.qstCreditCents).toBe(0); expect(financialReport(repo.read()).expenseCents).toBe(11498);
  const other = saveBill({ ...billInput(), number: 'B2', gstEligiblePercent: 100, eligibilityReason: 'reviewed', evidenceReference: 'receipt' });
  expect(() => postBill(other.id)).toThrow('eligibility');
});
it('requires evidence and registration effective at document date before crediting taxes', () => {
  registered(); let b = saveBill({ ...billInput(), gstEligiblePercent: 100, qstEligiblePercent: 100 });
  expect(() => postBill(b.id)).toThrow('eligibility');
  b = saveBill({ ...billInput(), gstEligiblePercent: 100, qstEligiblePercent: 100, eligibilityReason: 'Commercial supplies, reviewed', evidenceReference: 'Receipt-1' }, b.id);
  postBill(b.id); expect(taxReport(repo.read()).gstCreditCents).toBe(500); expect(taxReport(repo.read()).qstCreditCents).toBe(998);
  expect(financialReport(repo.read()).expenseCents).toBe(10000);
});
it('apportions mixed expenses but independently validates recoverable taxes', () => {
  registered(); const b = saveBill({ ...billInput(), classification: 'mixed', businessPercent: 60, gstEligiblePercent: 0, qstEligiblePercent: 0, notes: '60% business usage log' }); postBill(b.id);
  expect(financialReport(repo.read()).expenseCents).toBe(6899); expect(taxReport(repo.read()).gstCreditCents).toBe(0);
  expect(trialBalance(repo.read()).find(r => r.account.id === 'drawings')?.balanceCents).toBe(4599);
});
it('capitalizes equipment and inventory instead of charging them as current expenses', () => {
  const b = saveBill({ ...billInput(), classification: 'capital', categoryId: 'equipment' }); postBill(b.id);
  const inventory = saveBill({ ...billInput(), number: 'B2', classification: 'inventory', categoryId: 'inventory' }); postBill(inventory.id);
  expect(financialReport(repo.read()).expenseCents).toBe(0); expect(financialReport(repo.read()).assetsCents).toBe(22996);
  expect(() => saveBill({ ...billInput(), number: 'B3', classification: 'capital' })).toThrow('classification');
});
it('posts balanced opening balances and transfers without revenue or expense', () => {
  const a = createFinancialAccount({ name: 'Bank', type: 'bank', currency: 'CAD', openingDate: '2026-01-01', openingCents: 20000, active: true });
  transferMoney({ date: '2026-01-02', fromId: a.id, toId: 'cash', amountCents: 5000, reference: 'T1', description: 'Cash deposit' });
  const r = financialReport(repo.read()); expect(r.profitCents).toBe(0); expect(r.cashInCents).toBe(0); expect(r.cashOutCents).toBe(0);
  expect(trialBalance(repo.read()).find(r => r.account.id === a.id)?.balanceCents).toBe(15000);
  expect(() => transferMoney({ date: '2026-01-02', fromId: a.id, toId: a.id, amountCents: 1, reference: 'T2', description: 'Invalid' })).toThrow();
});
it('tracks relevant sales over consecutive calendar quarters across years', () => {
  configureTaxes({ taxFrequency: 'monthly', thresholdCents: 3000000, thresholdExcludedInvoiceIds: [] });
  for (const [i, date] of ['2025-10-01', '2026-01-01', '2026-04-01', '2026-07-01'].entries()) addThresholdSale({ date, amountCents: 800000, reference: `S${i}`, notes: 'Associated company sales' });
  const r = thresholdReport(repo.read(), emptyCommercialState(), '2026-09-30');
  expect(r.quarters.at(-1)?.rollingCents).toBe(3200000); expect(r.quarters.at(-1)?.exceededQuarter).toBe(false); expect(r.needsReview).toBe(true);
  expect(thresholdReport(repo.read(), emptyCommercialState(), '2026-12-31').quarters.at(-1)?.rollingCents).toBe(2400000);
});
it('alerts above a single-quarter threshold but not at the exact threshold', () => {
  addThresholdSale({ date: '2026-01-01', amountCents: 3000000, reference: 'S1', notes: 'Reviewed' });
  expect(thresholdReport(repo.read(), emptyCommercialState(), '2026-01-31').needsReview).toBe(false);
  addThresholdSale({ date: '2026-01-02', amountCents: 1, reference: 'S2', notes: 'Reviewed' });
  expect(thresholdReport(repo.read(), emptyCommercialState(), '2026-01-31').needsReview).toBe(true);
});
it('uses annual odometer readings for business mileage and rejects overlaps and negative distances', () => {
  const { vehicle } = customer(); const trip = { date: '2026-01-01', vehicleId: vehicle.id, startKm: 1000, endKm: 1060, origin: 'Shop', destination: 'Customer', purpose: 'Repair', clientId: '', interventionId: '', business: true, notes: '' };
  saveTrip(trip); expect(mileageSummary(repo.read(), vehicle.id, 2026).businessPercent).toBeNull();
  saveOdometer({ vehicleId: vehicle.id, year: 2026, startKm: 1000, endKm: 1100 }); expect(mileageSummary(repo.read(), vehicle.id, 2026).businessPercent).toBe(60);
  expect(() => saveTrip({ ...trip, startKm: 1050, endKm: 1070 })).toThrow('odometer');
  expect(() => saveTrip({ ...trip, endKm: 900 })).toThrow('odometer');
  expect(() => saveTrip({ ...trip, startKm: 1100, endKm: 1110 })).toThrow('odometer');
});
it('migrates the prior accounting shape without touching commercial data and merges backups safely', () => {
  const old = emptyAccounting(); localStorage.setItem(ACCOUNTING_KEY, JSON.stringify({ version: 1, accounts: old.accounts, entries: [], periods: [] }));
  expect(repo.read().bills).toEqual([]); const d = invoice(); syncCommercial(); const backup = exportAccountingBackup();
  expect(() => importAccountingBackup(backup)).not.toThrow(); expect(repo.read().entries).toHaveLength(1);
  const parsed = JSON.parse(backup); parsed.state.entries[0].description = 'Changed'; expect(() => importAccountingBackup(JSON.stringify(parsed))).toThrow('importConflict');
  expect(commercialRepository.read().documents[0].id).toBe(d.id); expect(() => validateAccounting({ ...old, version: 2 })).toThrow();
});
it('provides ledger running balances and a balanced provisional balance sheet', () => {
  const b = saveBill(billInput()); postBill(b.id); const r = financialReport(repo.read());
  expect(r.assetsCents).toBe(r.liabilitiesCents + r.equityCents + r.accumulatedProfitCents);
  expect(ledgerRows(repo.read(), 'payables')[0].balanceCents).toBe(-11498);
});
const exportReport: ExportReport = { title: 'Rapport Québec', note: 'Provisoire', headers: ['Description', 'CAD'], rows: [['=HYPERLINK("bad")', 123.45], ['Été & <test>', 0]] };
it('exports escaped CSV and a real XLSX package with numeric cells and no formulas', () => {
  const csv = reportCsv(exportReport); expect(csv).toContain("'=HYPERLINK"); expect(csv).toContain('123.45');
  const zip = unzipSync(reportXlsx(exportReport)); expect(zip['[Content_Types].xml']).toBeTruthy();
  const sheet = strFromU8(zip['xl/worksheets/sheet1.xml']); expect(sheet).toContain('<v>123.45</v>'); expect(sheet).toContain('&amp; &lt;test&gt;'); expect(sheet).not.toContain('<f>');
});
it('exports a PDF document', async () => { const pdf = await reportPdf(exportReport); expect(strFromU8(pdf.slice(0, 4))).toBe('%PDF'); expect(pdf.length).toBeGreaterThan(1000); });
it('restricts attachments to supported nonempty documents within capacity', () => {
  expect(() => validateReceipt(new Blob(['pdf'], { type: 'application/pdf' }))).not.toThrow();
  expect(() => validateReceipt(new Blob(['html'], { type: 'text/html' }))).toThrow('attachment');
  expect(() => validateReceipt(new Blob([], { type: 'image/png' }))).toThrow('attachment');
  expect(() => validateReceipt(new Blob([new Uint8Array(MAX_RECEIPT_BYTES + 1)], { type: 'image/png' }))).toThrow('attachment');
});

it('preserves tax snapshots after a change in settings and rejects pre-registration recovery', () => {
  registered(); const b = saveBill({ ...billInput(), gstEligiblePercent: 100, qstEligiblePercent: 100, eligibilityReason: 'Reviewed', evidenceReference: 'R1' }); postBill(b.id);
  const settings = getSettings(); settings.taxes.gst.ratePercent = 6; settings.taxes.qst.ratePercent = 10; saveSettings(settings);
  expect(taxReport(repo.read()).gstCreditCents).toBe(500);
  const older = saveBill({ ...billInput(), number: 'OLD', documentDate: '2025-12-31', gstEligiblePercent: 100, eligibilityReason: 'Reviewed', evidenceReference: 'R2' });
  expect(() => postBill(older.id)).toThrow('eligibility');
});
it('round trips a backup into an empty accounting store', () => {
  const b = saveBill(billInput()); postBill(b.id); const backup = exportAccountingBackup(); const before = repo.read();
  localStorage.removeItem(ACCOUNTING_KEY); importAccountingBackup(backup); expect(repo.read()).toEqual(before);
});
it('keeps invoice GST and QST separate and frozen after rates change', () => {
  registered(); const { client, vehicle } = customer();
  const draft = commercialService.save('invoice', { ...blankDraft(), date: '2026-01-01', clientId: client.id, vehicleId: vehicle.id, lines: [{ ...blankLine(), type: 'labor', description: 'Repair', unitPriceCents: 10000, gst: true, qst: true }] }); commercialService.transition(draft.id, 'issued');
  const settings = getSettings(); settings.taxes.gst.ratePercent = 6; saveSettings(settings); syncCommercial();
  const report = taxReport(repo.read()); expect(report.gstBilledCents).toBe(500); expect(report.qstBilledCents).toBe(998);
  expect(trialBalance(repo.read()).find(r => r.account.id === 'mechanics')?.creditCents).toBe(10000);
});
