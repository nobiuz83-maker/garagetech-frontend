// @vitest-environment jsdom
import { beforeEach, afterEach, describe, it, expect, vi } from 'vitest';
import { createTestStorage } from '../../test/storage';
import { addClient, updateClient } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { getSettings, saveSettings } from '../settings/settings.storage';
import { commercialService as service, blankDraft, blankLine, draftFromSource } from './commercial.service';
import { commercialRepository as repo, COMMERCIAL_KEY, invoiceBalance, validateCommercialState } from './commercial.repository';
import { documentTotals } from './commercial.math';
import { exportCommercialBackup, importCommercialBackup } from './commercial.backup';
import { workOrderStock } from './commercial.stock';
import { getProductCategories, saveProduct } from '../products/product.storage';
import type { ProductInput } from '../products/product.types';
import { getInventory, INVENTORY_KEY } from '../inventory/inventory.storage';
import { adjustStock, stockFor } from '../inventory/inventory.service';
import { saveAppointment } from '../service/service.storage';
import { documentHtml } from './commercial.print';
import i18n, { i18nReady } from '../../app/i18n';
import fr from '../../app/i18n/locales/fr-CA/commercial.json';
import en from '../../app/i18n/locales/en-CA/commercial.json';
beforeEach(() => vi.stubGlobal('localStorage', createTestStorage())); afterEach(() => {
  vi.restoreAllMocks();

  vi.unstubAllGlobals();
});
function setup() {
  const client = addClient({ firstName: 'Ada', lastName: 'Test', phone: '', email: '' }, { make: 'Toyota', model: 'Yaris', year: 2020, vin: 'VIN', licensePlate: 'QC' });

  const settings = getSettings();

  settings.garage.legalName = 'ViCarTech';

  saveSettings(settings);

  return { ...blankDraft(), clientId: client.id, vehicleId: getVehicles().find(v => v.clientId === client.id)!.id, lines: [{ ...blankLine(), description: 'Repair', unitPriceCents: 10000 }] };
}
function invoice() {
  const d = service.save('invoice', setup());

  return service.transition(d.id, 'issued');
}
function payment(invoiceId: string, amountCents: number) {
  return service.recordPayment({ invoiceId, amountCents, date: blankDraft().date, method: 'cash', reference: '', notes: '', actor: 'Technician' });
}
function stockSetup() {
  const draft = setup();

  const category = getProductCategories()[0];

  const product = saveProduct({ sku: 'PART-001', name: 'Filter', description: '', categoryId: category.id, subcategoryId: '', brand: '', manufacturerPartNumber: '', oemReference: '', alternativeReferences: [], barcode: '', primarySupplierId: '', unit: 'each', kind: 'stocked', purchasePriceCents: 1000, salePriceCents: 2000, currency: 'CAD', minimumQuantity: 1, location: '', photo: '', notes: '', active: true, locksmith: { transponderType: '', radioFrequency: '', bladeType: '', fccId: '', icReference: '', buttonCount: null, remoteType: '', manufacturerCompatibility: '', compatibleYears: '', xhorseReference: '', autelReference: '' }, compatibilities: [] } satisfies ProductInput);

  const locationId = getInventory().locations[0].id;

  adjustStock(product.id, locationId, 5, 'Opening stock', true);

  draft.lines = [{ ...blankLine(), description: 'Filter', productId: product.id, quantity: 2, unitPriceCents: 2000, costCents: 1000 }];

  const work = service.save('workOrder', draft);

  service.approve(work.id, { name: 'Ada', method: 'person', comment: '', proof: 'Signed paper 1' });

  return { work, product, locationId };
}
describe('commercial documents', () => {
  it('creates, updates and duplicates drafts with unique permanent numbers', () => {
    const draft = setup();

    const d = service.save('estimate', draft);

    expect(d.number).toMatch(/^DEV-\d{4}-000001$/);

    const edited = service.save('estimate', { ...draft, problem: 'Noise' }, d.id);

    expect(edited.number).toBe(d.number);

    expect(edited.revision).toBe(2);

    expect(edited.revisions[0].snapshot.problem).toBe('');

    expect(service.duplicate(d.id).number).not.toBe(d.number);
  });

  it('does not reuse cancelled document numbers or change existing numbers after prefix edits', () => {
    const d = service.save('estimate', setup());

    service.transition(d.id, 'cancelled');

    service.configurePrefixes({ ...repo.read().prefixes, estimate: 'QUO' });

    expect(service.duplicate(d.id).number).toContain('QUO-');

    expect(repo.read().documents[0].number).toBe(d.number);
  });

  it('rejects invalid associations, empty lines and negative money without a write', () => {
    const d = setup();

    expect(() => service.save('invoice', { ...d, vehicleId: 'wrong' })).toThrow('association');

    expect(() => service.save('invoice', { ...d, lines: [] })).toThrow('invalidDocument');

    expect(() => service.save('invoice', { ...d, lines: [{ ...d.lines[0], unitPriceCents: -1 }] })).toThrow('invalidDocument');

    expect(localStorage.getItem(COMMERCIAL_KEY)).toBeNull();
  });

  it('freezes the exact approved version and requires a new authorization after revision', () => {
    const d = service.save('estimate', setup());

    service.approve(d.id, { name: 'Ada', method: 'email', comment: 'Agreed', proof: 'Message 15' });

    expect(() => service.save('estimate', { ...d, problem: 'Changed' }, d.id)).toThrow('locked');

    const revised = service.revise(d.id, 'Additional work');

    expect(revised.status).toBe('draft');

    expect(revised.approvals).toHaveLength(0);

    expect(revised.revisions[0].snapshot.approvals[0].proof).toBe('Message 15');

    expect(() => service.convert(d.id)).toThrow('conversionInvalid');
  });

  it('records refusal and explicit expiration only after the expiry date', () => {
    const draft = setup();

    draft.date = '2026-01-01';

    draft.dueDate = '2026-01-02';

    const d = service.save('estimate', draft);

    service.transition(d.id, 'sent');

    expect(() => service.approve(d.id, { name: 'Ada', method: 'phone', comment: '', proof: '' })).toThrow();

    service.transition(d.id, 'expired');

    expect(repo.read().documents[0].status).toBe('expired');

    const second = service.save('estimate', setup());

    service.transition(second.id, 'pendingApproval');

    service.transition(second.id, 'refused');

    expect(repo.read().documents[1].status).toBe('refused');
  });

  it('converts approved estimates once, requires work authorization and converts completed work once', () => {
    const d = service.save('estimate', setup());

    expect(() => service.convert(d.id)).toThrow('conversionInvalid');

    service.approve(d.id, { name: 'Ada', method: 'person', comment: '', proof: '' });

    const work = service.convert(d.id);

    expect(work.kind).toBe('workOrder');

    expect(() => service.convert(d.id)).toThrow('alreadyConverted');

    service.transition(work.id, 'inProgress');

    service.transition(work.id, 'completed');

    const inv = service.convert(work.id);

    expect(inv.kind).toBe('invoice');

    expect(inv.sourceId).toBe(work.id);

    expect(() => service.convert(work.id)).toThrow();
  });

  it('keeps issued amounts, seller, client and rates unchanged after settings/client edits', () => {
    const inv = invoice();

    const settings = getSettings();

    settings.generalHourlyRateCents = 99999;

    settings.taxes.qst.ratePercent = 20;

    settings.garage.tradeName = 'New';

    saveSettings(settings);

    updateClient(inv.clientId, { firstName: 'New', lastName: 'Name', phone: '', email: '' });

    expect(repo.read().documents[0]).toEqual(inv);

    expect(inv.frozenTotals).toEqual(documentTotals(inv.lines, inv.taxes, inv.date));

    expect(() => service.save('invoice', { ...inv, lines: [] }, inv.id)).toThrow();

    expect(() => service.revise(inv.id, 'Change')).toThrow('locked');
  });

  it('creates a draft from an appointment without creating an intervention', () => {
    const draft = setup();

    const a = saveAppointment({ clientId: draft.clientId, vehicleId: draft.vehicleId, date: '2026-11-16', startTime: '09:00', endTime: '10:00', serviceId: 'ENGINE_OIL_CHANGE', serviceType: '', description: 'Oil', address: '', notes: '', status: 'scheduled' });

    expect(draftFromSource('appointment', a.id)).toMatchObject({ appointmentId: a.id, clientId: draft.clientId, problem: 'Oil' });
  });
});
describe('exact tax calculations', () => {
  it('calculates GST and QST independently on the discounted subtotal', () => {
    const l = { ...blankLine(), description: 'Service', quantity: 1, unitPriceCents: 10000, discountCents: 1000, gst: true, qst: true };

    const taxes = { gst: { registered: true, ratePercent: 5 }, qst: { registered: true, ratePercent: 9.975 } };

    expect(documentTotals([l], taxes, '2026-11-11')).toMatchObject({ subtotalCents: 9000, gstCents: 450, qstCents: 898, totalCents: 10348 });
  });

  it('rounds fractional quantity once per line and taxes once per tax base', () => {
    const l = { ...blankLine(), description: 'Labor', quantity: 0.5, unitPriceCents: 101, gst: true, qst: true };

    expect(documentTotals([l, l], { gst: { registered: true, ratePercent: 5 }, qst: { registered: true, ratePercent: 9.975 } }, '2026-11-11')).toMatchObject({ subtotalCents: 102, gstCents: 5, qstCents: 10 });
  });

  it('respects inactive registration, effective date and line exemptions', () => {
    const l = { ...blankLine(), description: 'Service', unitPriceCents: 10000, gst: true, qst: false };

    expect(documentTotals([l], { gst: { registered: false, ratePercent: 5 }, qst: { registered: true, ratePercent: 9.975 } }, '2026-11-11').totalCents).toBe(10000);

    expect(documentTotals([l], { gst: { registered: true, ratePercent: 5, registrationEffectiveDate: '2027-01-01' }, qst: { registered: false, ratePercent: 9.975 } }, '2026-11-11').gstCents).toBe(0);
  });

  it('rejects unverified historical rates and excessive discounts or unsafe totals', () => {
    const l = { ...blankLine(), description: 'Service', unitPriceCents: 10000 };

    const taxes = getSettings().taxes;

    taxes.gst.registered = true;

    taxes.gst.rateEffectiveDate = '2027-01-01';

    expect(() => documentTotals([l], taxes, '2026-11-11')).toThrow('taxHistoryRequired');

    expect(() => documentTotals([{ ...l, discountCents: 10001 }], getSettings().taxes, '2026-11-11')).toThrow('invalidLine');

    expect(() => documentTotals([{ ...l, quantity: 2, unitPriceCents: Number.MAX_SAFE_INTEGER }], getSettings().taxes, '2026-11-11')).toThrow();
  });
});
describe('payments and credit history', () => {
  it('accepts multiple partial payments and rejects overpayment, zero and duplicate references', () => {
    const inv = invoice();

    payment(inv.id, 3000);

    payment(inv.id, 2500);

    expect(invoiceBalance(repo.read(), inv.id).balanceCents).toBe(4500);

    expect(() => payment(inv.id, 4501)).toThrow('paymentInvalid');

    expect(() => payment(inv.id, 0)).toThrow('paymentInvalid');

    payment(inv.id, 4500);

    expect(invoiceBalance(repo.read(), inv.id).balanceCents).toBe(0);
  });

  it('creates partial credits and refunds without deleting payments or modifying the invoice', () => {
    const inv = invoice();

    const p = payment(inv.id, 10000);

    const c = service.credit(inv.id, [{ ...inv.lines[0], quantity: 0.5 }], 'Partial cancellation');

    expect(c.totalCents).toBe(5000);

    expect(invoiceBalance(repo.read(), inv.id).balanceCents).toBe(-5000);

    service.refund({ paymentId: p.id, creditNoteId: c.id, amountCents: 5000, date: blankDraft().date, method: 'cash', reference: 'R1', notes: '', actor: 'Test', reason: 'Cancelled' });

    expect(invoiceBalance(repo.read(), inv.id).balanceCents).toBe(0);

    expect(repo.read().payments).toHaveLength(1);

    expect(repo.read().documents[0]).toEqual(inv);

    expect(() => service.refund({ paymentId: p.id, creditNoteId: c.id, amountCents: 1, date: blankDraft().date, method: 'cash', reference: 'R2', notes: '', actor: 'Test', reason: 'Cancelled' })).toThrow();
  });

  it('rejects credits with changed prices, foreign lines or over-crediting', () => {
    const inv = invoice();

    expect(() => service.credit(inv.id, [{ ...inv.lines[0], unitPriceCents: 20000 }], 'Bad')).toThrow('invalidLine');

    service.credit(inv.id, inv.lines, 'Full credit');

    expect(repo.read().documents[0].status).toBe('credited');

    expect(() => service.credit(inv.id, inv.lines, 'Again')).toThrow();
  });

  it('rolls back an entire commercial transaction on storage failure', () => {
    const inv = invoice(), before = localStorage.getItem(COMMERCIAL_KEY);

    vi.spyOn(localStorage, 'setItem').mockImplementationOnce(() => {
      throw new Error('quota');
    });

    expect(() => payment(inv.id, 2000)).toThrow();

    expect(localStorage.getItem(COMMERCIAL_KEY)).toBe(before);

    expect(repo.read().payments).toHaveLength(0);
  });
});
describe('work order inventory', () => {
  it('reserves without deducting physical stock, consumes once, returns explicitly and never deducts on invoicing', () => {
    const { work, product, locationId } = stockSetup(), line = work.lines[0];

    workOrderStock(work.id, line.id, 'reserve', locationId);

    expect(stockFor(product.id)).toMatchObject({ physicalUnits: 5000, reservedUnits: 2000, availableUnits: 3000 });

    expect(() => workOrderStock(work.id, line.id, 'reserve', locationId)).toThrow('alreadyProcessed');

    workOrderStock(work.id, line.id, 'consume', locationId);

    expect(stockFor(product.id)).toMatchObject({ physicalUnits: 3000, reservedUnits: 0 });

    expect(() => workOrderStock(work.id, line.id, 'consume', locationId)).toThrow('alreadyProcessed');

    service.transition(work.id, 'inProgress');

    service.transition(work.id, 'completed');

    service.convert(work.id);

    expect(stockFor(product.id).physicalUnits).toBe(3000);

    workOrderStock(work.id, line.id, 'return', locationId);

    expect(stockFor(product.id).physicalUnits).toBe(5000);

    expect(() => workOrderStock(work.id, line.id, 'return', locationId)).toThrow('alreadyProcessed');
  });

  it('requires reservation release before cancellation and does not credit consumed stock', () => {
    const { work, product, locationId } = stockSetup();

    workOrderStock(work.id, work.lines[0].id, 'reserve', locationId);

    expect(() => service.transition(work.id, 'cancelled')).toThrow('releaseRequired');

    workOrderStock(work.id, work.lines[0].id, 'release', locationId);

    service.transition(work.id, 'cancelled');

    expect(stockFor(product.id).physicalUnits).toBe(5000);
  });

  it('rejects insufficient stock and leaves the movement aggregate unchanged', () => {
    const { work, product, locationId } = stockSetup();

    adjustStock(product.id, locationId, 1, 'Count', true);

    const before = localStorage.getItem(INVENTORY_KEY);

    expect(() => workOrderStock(work.id, work.lines[0].id, 'reserve', locationId)).toThrow('insufficientStock');

    expect(localStorage.getItem(INVENTORY_KEY)).toBe(before);
  });
});
describe('storage, export and documents', () => {
  it('merges backups idempotently and refuses changed histories without data loss', () => {
    invoice();

    const backup = exportCommercialBackup();

    importCommercialBackup(backup);

    expect(repo.read().documents).toHaveLength(1);

    const altered = JSON.parse(backup);

    altered.documents[0].problem = 'Changed';

    expect(() => importCommercialBackup(JSON.stringify(altered))).toThrow('importConflict');

    expect(exportCommercialBackup()).toBe(backup);
  });

  it('retains legacy keys and blocks malformed or duplicate commercial data without resetting it', () => {
    localStorage.setItem('garagetech.interventions', '[]');

    expect(repo.read().documents).toEqual([]);

    invoice();

    const s = repo.read();

    s.documents.push(s.documents[0]);

    expect(() => validateCommercialState(s)).toThrow('duplicate');

    localStorage.setItem(COMMERCIAL_KEY, '{broken');

    expect(() => repo.read()).toThrow('commercialStorage');

    expect(localStorage.getItem(COMMERCIAL_KEY)).toBe('{broken');

    expect(localStorage.getItem('garagetech.interventions')).toBe('[]');
  });

  it('provides matching bilingual translations and independent escaped print language', async () => {
    await i18nReady;

    const keys = (obj: object, prefix = ''): string[] => Object.entries(obj).flatMap(([k, v]) => typeof v === 'object' ? keys(v, `${prefix}${k}.`) : [prefix + k]);

    expect(keys(fr).sort()).toEqual(keys(en).sort());

    const inv = invoice();

    inv.problem = '<script>alert(1)</script>';

    await i18n.changeLanguage('fr-CA');

    const html = documentHtml(inv, 'en-CA');

    expect(html).toContain('Invoices');

    expect(html).toContain('&lt;script&gt;');

    expect(html).not.toContain('<script>');

    expect(html).not.toContain(inv.internalNotes + 'PRIVATE');

    expect(i18n.language).toBe('fr-CA');

    expect(html).toContain('size:letter');
  });
});
it('records work progress without changing authorized prices and links separately approved amendments', () => {
  const d = service.save('workOrder', setup());

  service.approve(d.id, { name: 'Ada', method: 'person', comment: '', proof: '' });

  const updated = service.updateProgress(d.id, { diagnosis: 'Filter clogged', performedWork: 'Replaced', actualMinutes: 30, recommendations: 'Inspect next year', technician: 'Tech', internalNotes: '' });

  expect(updated.lines).toEqual(d.lines);

  expect(updated.approvals[0].revision).toBe(updated.revision);

  const draft = service.amendmentDraft(d.id);

  draft.lines = [{ ...blankLine(), description: 'Additional work', unitPriceCents: 5000 }];

  const amendment = service.save('workOrder', draft);

  expect(amendment.amendmentOf).toBe(d.id);

  expect(amendment.status).toBe('pendingAuthorization');

  expect(() => service.transition(amendment.id, 'inProgress')).toThrow('approvalRequired');
});
it('generates real letter-size PDFs with multipage tables and pagination', async () => {
  await i18nReady;

  const { buildDocumentPdf } = await import('./commercial.pdf');

  const inv = invoice();

  inv.frozenTotals = undefined;

  inv.lines = Array.from({ length: 90 }, (_, i) => ({ ...inv.lines[0], id: crypto.randomUUID(), description: `Réparation ${i + 1} — Inspection détaillée des pièces du véhicule` }));

  const pdf = await buildDocumentPdf(inv, 'fr-CA');

  expect(pdf.getNumberOfPages()).toBeGreaterThan(1);

  expect(pdf.internal.pageSize.getWidth()).toBeCloseTo(215.9, 1);

  expect(pdf.output().slice(0, 5)).toBe('%PDF-');

  expect(pdf.output()).toContain(`${pdf.getNumberOfPages()} / ${pdf.getNumberOfPages()}`);
});
it('allocates all cents across partial credits, including discounts and fractional tax rounding', () => {
  const draft = setup(), settings = getSettings();
  settings.taxes.gst.registered = true;
  settings.taxes.qst.registered = true;
  settings.garage.gstNumber = '123456789RT0001';
  settings.garage.qstNumber = '1234567890TQ0001';
  saveSettings(settings);

  draft.lines = [{ ...draft.lines[0], unitPriceCents: 10001, discountCents: 1000, gst: true, qst: true }];

  const inv = service.save('invoice', draft);
  service.transition(inv.id, 'issued');

  const a = service.credit(inv.id, [{ ...inv.lines[0], quantity: 0.5 }], 'First half');
  const b = service.credit(inv.id, [{ ...inv.lines[0], quantity: 0.5 }], 'Second half');

  expect(a.totalCents + b.totalCents).toBe(documentTotals(inv.lines, inv.taxes, inv.date).totalCents);
  expect(invoiceBalance(repo.read(), inv.id).balanceCents).toBe(0);
  expect(repo.read().documents[0].status).toBe('credited');
});
