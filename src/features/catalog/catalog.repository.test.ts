// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const requestApi = vi.fn();
vi.mock('../../app/api/httpClient', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../app/api/httpClient')>(),
  requestApi,
}));

const companyId = 'e1c606c0-79ba-4386-9c2b-71b490b064c9';
const serviceId = '943379cf-c99d-49d9-876b-bc9d9566f117';
const service = {
  id: serviceId,
  code: `CUSTOM_${serviceId}`,
  categoryId: 'other',
  categoryIds: ['other'],
  nameFr: 'Inspection synthétique',
  nameEn: 'Synthetic inspection',
  keywords: ['inspection'],
  active: true,
  custom: true,
  version: 1,
  createdAt: '2026-12-10T18:00:00.000Z',
};

describe('Server service catalog repository', () => {
  beforeEach(async () => {
    vi.resetModules();
    requestApi.mockReset();
    vi.stubEnv('VITE_CLIENT_DATA_SOURCE', 'api');
    vi.stubEnv('VITE_WORKFLOW_API', 'true');
    const { setCompanySelection } = await import('../companies/companySelection');
    setCompanySelection('17', companyId);
  });

  afterEach(async () => {
    const { setCompanySelection } = await import('../companies/companySelection');
    setCompanySelection(null, null);
    vi.unstubAllEnvs();
  });

  it('loads company service overrides through the authenticated API', async () => {
    requestApi.mockResolvedValue({ data: [service] });
    const { loadApiCatalogOverrides } = await import('./catalog.repository');

    await expect(loadApiCatalogOverrides()).resolves.toMatchObject([service]);
    expect(requestApi).toHaveBeenCalledWith('/api/v1/catalog/services', 'GET', undefined, 'protected', {
      'X-Company-ID': companyId,
    });
  });

  it('saves catalog edits with a version and idempotency key without sending response metadata', async () => {
    requestApi.mockResolvedValue({ data: service });
    const { saveApiCatalogOverride } = await import('./catalog.repository');

    await expect(saveApiCatalogOverride(service)).resolves.toMatchObject(service);
    const [path, method, body, requestType, headers] = requestApi.mock.calls[0];
    expect(path).toBe(`/api/v1/catalog/services/${serviceId}`);
    expect(method).toBe('PUT');
    expect(body).toMatchObject({ serviceId, version: 1 });
    expect(body).not.toHaveProperty('id');
    expect(body).not.toHaveProperty('createdAt');
    expect(requestType).toBe('protected');
    expect(headers).toMatchObject({ 'X-Company-ID': companyId, 'Idempotency-Key': expect.any(String) });
  });

  it('rejects invalid API data without falling back to browser storage', async () => {
    requestApi.mockResolvedValue({ data: [{ ...service, companyId }] });
    const { loadApiCatalogOverrides } = await import('./catalog.repository');

    await expect(loadApiCatalogOverrides()).rejects.toMatchObject({ translationKey: 'api:invalidResponse' });
    expect(requestApi).toHaveBeenCalledOnce();
  });

  it('does not expose one company catalog after another company is selected', async () => {
    const { replaceServerCatalogOverrides, getServiceById } = await import('./catalog.storage');
    replaceServerCatalogOverrides(companyId, [service]);
    expect(getServiceById(serviceId)?.nameEn).toBe(service.nameEn);

    const otherCompanyId = '006c606c-79ba-4386-9c2b-71b490b064c9';
    const { setCompanySelection } = await import('../companies/companySelection');
    setCompanySelection('17', otherCompanyId);
    expect(() => getServiceById(serviceId)).toThrow('catalogLoading');
  });
});
