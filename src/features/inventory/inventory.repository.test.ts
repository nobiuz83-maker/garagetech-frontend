// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const requestApi = vi.fn();
vi.mock('../../app/api/httpClient', async (importOriginal) => ({ ...await importOriginal<typeof import('../../app/api/httpClient')>(), requestApi }));
const companyId = 'e1c606c0-79ba-4386-9c2b-71b490b064c9';
const productId = '943379cf-c99d-49d9-876b-bc9d9566f117';
const interventionId = '6222aa0e-3923-43ac-942d-d87eea76a2d6';
const lineId = '65a1de94-eaf0-4cb1-9db0-93f9c8e66194';
const line = { id: lineId, interventionId, productId, sku: 'FILTER', nameFr: 'Filtre', nameEn: 'Filter', quantityUnits: 1500,
  unitPriceCents: 1200, totalCents: 1800, consumedAt: '2026-11-17T12:00:00Z', reversedAt: null };

describe('Server inventory repository', () => {
  beforeEach(() => {
    vi.resetModules(); requestApi.mockReset();
    vi.stubEnv('VITE_CLIENT_DATA_SOURCE', 'api');
  });
  afterEach(async () => {
    const { setCompanySelection } = await import('../../features/companies/companySelection');
    setCompanySelection(null, null);
    vi.unstubAllEnvs();
  });

  it('sends an explicit consumption with a stable idempotency key and integer units', async () => {
    const { setCompanySelection } = await import('../../features/companies/companySelection');
    setCompanySelection('17', companyId);
    requestApi.mockResolvedValue({ data: line });
    const { consumeServerPart } = await import('./inventory.repository');
    await expect(consumeServerPart(interventionId, lineId, lineId, productId, 1500, 'synthetic-request-001')).resolves.toEqual(line);
    expect(requestApi).toHaveBeenCalledWith(`/api/v1/inventory/interventions/${interventionId}/lines`, 'POST',
      { id: lineId, movementId: lineId, productId, quantityUnits: 1500 }, 'protected',
      { 'X-Company-ID': companyId, 'Idempotency-Key': 'synthetic-request-001' });
  });

  it('rejects an incomplete movement collection', async () => {
    const { setCompanySelection } = await import('../../features/companies/companySelection');
    setCompanySelection('17', companyId);
    requestApi.mockResolvedValue({ data: [], meta: { current_page: 1, last_page: 1, total: 1 } });
    const { loadServerMovements } = await import('./inventory.repository');
    await expect(loadServerMovements(productId)).rejects.toMatchObject({ translationKey: 'api:invalidResponse' });
  });
});
