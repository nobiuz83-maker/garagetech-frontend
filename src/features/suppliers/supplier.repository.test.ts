// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestStorage } from '../../test/storage';

const requestApi = vi.fn();
vi.mock('../../app/api/httpClient', async (importOriginal) => ({ ...await importOriginal<typeof import('../../app/api/httpClient')>(), requestApi }));
const backupMocks = vi.hoisted(() => ({
  exportInventoryBackup: vi.fn(() => '{"version":1}'),
  downloadFile: vi.fn(),
}));
vi.mock('../inventory/inventory.backup', () => ({ exportInventoryBackup: backupMocks.exportInventoryBackup }));
vi.mock('../inventory/inventory.reports', () => ({ downloadFile: backupMocks.downloadFile }));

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
    vi.stubGlobal('localStorage', createTestStorage());
    localStorage.clear();
    backupMocks.exportInventoryBackup.mockClear();
    backupMocks.downloadFile.mockClear();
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

  it('backs up and imports local suppliers without deleting browser records', async () => {
    localStorage.setItem('garagetech.suppliers', JSON.stringify([supplier]));
    requestApi.mockResolvedValue({ data: { created: 1, skipped: 0 } });
    const { importLocalSuppliers } = await import('./supplier.repository');

    await expect(importLocalSuppliers()).resolves.toMatchObject({ created: 1, skipped: 0 });

    const [path, method, body, requestType, headers] = requestApi.mock.calls[0];
    expect(path).toBe('/api/v1/inventory/suppliers/import');
    expect(method).toBe('POST');
    expect(requestType).toBe('protected');
    expect(body.suppliers).toHaveLength(1);
    expect(body.suppliers[0]).toMatchObject({ id: supplierId, tradeName: supplier.tradeName, createdAt: supplier.createdAt });
    expect(body.suppliers[0]).not.toHaveProperty('version');
    expect(headers).toMatchObject({ 'X-Company-ID': companyId, 'Idempotency-Key': expect.any(String) });
    expect(localStorage.getItem('garagetech.suppliers')).toContain(supplierId);
    const storageKeys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
    expect(storageKeys.some((key) => key?.startsWith('garagetech.supplierImportBackup.'))).toBe(true);
    expect(backupMocks.exportInventoryBackup).toHaveBeenCalledOnce();
    expect(backupMocks.downloadFile).toHaveBeenCalledOnce();
  });
});
