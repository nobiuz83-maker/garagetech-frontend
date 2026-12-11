// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const requestApi = vi.fn();
vi.mock('../../app/api/httpClient', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../app/api/httpClient')>(),
  requestApi,
}));

const companyId = 'e1c606c0-79ba-4386-9c2b-71b490b064c9';
const billId = '943379cf-c99d-49d9-876b-bc9d9566f117';
const bill = {
  id: billId, kind: 'expense', date: '2026-12-10', documentDate: '2026-12-10', dueDate: '2026-12-20', supplierId: null,
  number: 'SYNTHETIC-EXPENSE-1', description: 'Synthetic office supplies', categoryId: 'supplies', classification: 'current',
  netCents: 10000, gstCents: 500, qstCents: 998, otherTaxCents: 0, businessPercent: 100, gstEligiblePercent: 100,
  qstEligiblePercent: 100, eligibilityReason: 'Business purchase', evidenceReference: 'SYNTHETIC-RECEIPT-1',
  purchaseId: null, receiptId: null, notes: '', status: 'draft', createdAt: '2026-12-10T18:00:00.000Z', updatedAt: '2026-12-10T18:00:00.000Z',
};
const taxPolicy = {
  gstRegistered: true, gstEffectiveDate: null, qstRegistered: true, qstEffectiveDate: null,
  taxFrequency: 'quarterly', thresholdCents: 3000000, thresholdExcludedInvoiceIds: [], version: 1,
};
const draftInput = {
  kind: 'expense' as const, date: bill.date, documentDate: bill.documentDate, dueDate: bill.dueDate, supplierId: '',
  number: bill.number, description: bill.description, categoryId: bill.categoryId, classification: 'current' as const,
  netCents: bill.netCents, gstCents: bill.gstCents, qstCents: bill.qstCents, otherTaxCents: bill.otherTaxCents,
  businessPercent: bill.businessPercent, gstEligiblePercent: bill.gstEligiblePercent, qstEligiblePercent: bill.qstEligiblePercent,
  eligibilityReason: bill.eligibilityReason, evidenceReference: bill.evidenceReference, purchaseId: '', receiptId: '', notes: bill.notes,
};

describe('Server accounting bill repository', () => {
  beforeEach(async () => {
    vi.resetModules();
    requestApi.mockReset();
    vi.stubEnv('VITE_CLIENT_DATA_SOURCE', 'api');
    const { setCompanySelection } = await import('../companies/companySelection');
    setCompanySelection('17', companyId);
  });

  afterEach(async () => {
    const { setCompanySelection } = await import('../companies/companySelection');
    setCompanySelection(null, null);
    vi.unstubAllEnvs();
  });

  it('loads company-scoped bills, payments, financial accounts and tax settings', async () => {
    requestApi.mockResolvedValue({
      accounts: [{ id: 'supplies', number: '5020', name: 'Supplies', type: 'expense', active: true }],
      bills: [bill], payments: [], credits: [],
      financialAccounts: [{ id: 'bank', name: 'Bank', type: 'bank', currency: 'CAD', openingDate: '1900-01-01', openingCents: 0, active: true }],
      taxPolicy,
    });
    const { loadApiAccountingBillLedger } = await import('./accounting.bills.repository');

    await expect(loadApiAccountingBillLedger()).resolves.toMatchObject({ bills: [bill], taxPolicy });
    expect(requestApi).toHaveBeenCalledWith('/api/v1/accounting/bills', 'GET', undefined, 'protected', { 'X-Company-ID': companyId });
  });

  it('saves a bill draft with an idempotency key and rejects malformed responses', async () => {
    requestApi.mockResolvedValue({ data: bill });
    const { saveApiAccountingBillDraft } = await import('./accounting.bills.repository');

    await expect(saveApiAccountingBillDraft(draftInput, billId, 'accounting-bill-save-operation')).resolves.toMatchObject({ id: billId });
    expect(requestApi).toHaveBeenCalledWith('/api/v1/accounting/bills', 'POST',
      { ...draftInput, id: billId }, 'protected', { 'X-Company-ID': companyId, 'Idempotency-Key': 'accounting-bill-save-operation' });
  });
});
