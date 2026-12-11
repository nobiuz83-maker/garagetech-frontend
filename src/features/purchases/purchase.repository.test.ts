// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestStorage } from '../../test/storage';

const requestApi = vi.fn();
vi.mock('../../app/api/httpClient', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../app/api/httpClient')>(),
  requestApi,
}));

const companyId = 'e1c606c0-79ba-4386-9c2b-71b490b064c9';
const returnRecord = {
  id: '943379cf-c99d-49d9-876b-bc9d9566f117',
  number: 'RET-TEST-001',
  receiptId: '9b1420d7-765d-4a4c-ad45-aab93ee1834f',
  productId: 'e05689c4-e487-4ccd-bf6b-877432bbefef',
  quantityUnits: 500,
  reason: 'Synthetic damaged part',
  status: 'sent' as const,
  creditCents: 200,
  locationId: 'b628c239-a0bb-4c39-ac71-3eec7591eab6',
};

describe('Server purchase repository', () => {
  beforeEach(async () => {
    vi.resetModules();
    requestApi.mockReset();
    vi.stubGlobal('localStorage', createTestStorage());
    vi.stubEnv('VITE_CLIENT_DATA_SOURCE', 'api');
    const { setCompanySelection } = await import('../companies/companySelection');
    setCompanySelection('17', companyId);
  });

  afterEach(async () => {
    const { setCompanySelection } = await import('../companies/companySelection');
    setCompanySelection(null, null);
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it('loads supplier returns from the selected company API scope', async () => {
    requestApi.mockResolvedValue({ data: [returnRecord] });
    const { loadApiSupplierReturns } = await import('./purchase.repository');

    await expect(loadApiSupplierReturns()).resolves.toEqual([returnRecord]);
    expect(requestApi).toHaveBeenCalledWith(
      '/api/v1/inventory/supplier-returns', 'GET', undefined, 'protected', { 'X-Company-ID': companyId },
    );
  });

  it('records a supplier return with an idempotency key and server location', async () => {
    requestApi.mockResolvedValue({ data: returnRecord });
    const { saveApiSupplierReturn } = await import('./purchase.repository');

    await expect(saveApiSupplierReturn(returnRecord, 'synthetic-return-key-0001')).resolves.toEqual(returnRecord);
    expect(requestApi).toHaveBeenCalledWith(
      '/api/v1/inventory/supplier-returns',
      'POST',
      returnRecord,
      'protected',
      { 'X-Company-ID': companyId, 'Idempotency-Key': 'synthetic-return-key-0001' },
    );
  });

  it('cancels an order through the server API and rejects a mismatched response', async () => {
    const purchaseId = 'ab87e5c6-06f8-4849-8640-ac0a6296bc20';
    requestApi.mockResolvedValue({ data: { id: purchaseId, status: 'cancelled', version: 2 } });
    const { cancelApiPurchase } = await import('./purchase.repository');

    await expect(cancelApiPurchase(purchaseId, 'synthetic-cancel-key-0001')).resolves.toBeUndefined();
    expect(requestApi).toHaveBeenCalledWith(
      `/api/v1/inventory/purchases/${purchaseId}/cancel`,
      'POST',
      {},
      'protected',
      { 'X-Company-ID': companyId, 'Idempotency-Key': 'synthetic-cancel-key-0001' },
    );

    requestApi.mockResolvedValue({ data: { id: companyId, status: 'cancelled', version: 2 } });
    await expect(cancelApiPurchase(purchaseId, 'synthetic-cancel-key-0002')).rejects.toMatchObject({ translationKey: 'api:invalidResponse' });
  });
});
