// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const requestApi = vi.fn();
vi.mock('../../app/api/httpClient', async (importOriginal) => ({ ...await importOriginal<typeof import('../../app/api/httpClient')>(), requestApi }));

const companyId = 'e1c606c0-79ba-4386-9c2b-71b490b064c9';
const supplierId = '943379cf-c99d-49d9-876b-bc9d9566f117';
const supplier = {
  id: supplierId,
  tradeName: 'Garage Supply',
  legalName: '',
  accountNumber: '',
  contact: '',
  phone: '',
  email: '',
  website: '',
  paymentTerms: '',
  currency: 'CAD',
  notes: '',
  active: true,
  version: 1,
  createdAt: '2026-12-10T18:00:00.000Z',
  updatedAt: '2026-12-10T18:00:00.000Z',
};

describe('Server supplier repository', () => {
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

  it('loads a complete company-scoped supplier collection from the API', async () => {
    requestApi.mockResolvedValue({ data: [supplier], meta: { current_page: 1, last_page: 1, total: 1 } });
    const { loadApiSuppliers } = await import('./supplier.repository');

    await expect(loadApiSuppliers()).resolves.toEqual([supplier]);
    expect(requestApi).toHaveBeenCalledWith('/api/v1/inventory/suppliers?page=1', 'GET', undefined, 'protected', { 'X-Company-ID': companyId });
  });

  it('creates and updates suppliers through idempotent company-scoped requests', async () => {
    requestApi.mockImplementation((_path: string, _method: string, payload: { id: string; version?: number }) => ({
      data: { ...supplier, id: payload.id, version: payload.version ?? 1 },
    }));
    const { saveApiSupplier } = await import('./supplier.repository');
    const supplierInput = {
      tradeName: supplier.tradeName,
      legalName: supplier.legalName,
      accountNumber: supplier.accountNumber,
      contact: supplier.contact,
      phone: supplier.phone,
      email: supplier.email,
      website: supplier.website,
      paymentTerms: supplier.paymentTerms,
      currency: supplier.currency,
      notes: supplier.notes,
      active: supplier.active,
    };

    const createdSupplier = await saveApiSupplier(supplierInput);
    expect(createdSupplier).toMatchObject({ ...supplier, id: requestApi.mock.calls[0][2].id });
    const createHeaders = requestApi.mock.calls[0][4] as Record<string, string>;
    expect(createHeaders['X-Company-ID']).toBe(companyId);
    expect(createHeaders['Idempotency-Key']).toEqual(expect.any(String));
    expect(requestApi.mock.calls[0][1]).toBe('POST');

    await expect(saveApiSupplier(supplierInput, supplierId, supplier.version)).resolves.toEqual(supplier);
    const updateCall = requestApi.mock.calls[1];
    expect(updateCall[0]).toBe(`/api/v1/inventory/suppliers/${supplierId}`);
    expect(updateCall[1]).toBe('PUT');
    expect(updateCall[2]).toMatchObject({ id: supplierId, version: 1 });
  });

  it('rejects an incomplete server response instead of using browser storage', async () => {
    requestApi.mockResolvedValue({ data: [supplier], meta: { current_page: 1, last_page: 1, total: 2 } });
    const { loadApiSuppliers } = await import('./supplier.repository');

    await expect(loadApiSuppliers()).rejects.toMatchObject({ translationKey: 'api:invalidResponse' });
    expect(requestApi).toHaveBeenCalledOnce();
  });
});
