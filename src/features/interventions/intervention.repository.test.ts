// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { InterventionInput } from '../service/service.types';

const requestApi = vi.fn();
vi.mock('../../app/api/httpClient', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../app/api/httpClient')>(), requestApi,
}));

const companyId = 'e1c606c0-79ba-4386-9c2b-71b490b064c9';
const interventionId = '65a1de94-eaf0-4cb1-9db0-93f9c8e66194';
const clientId = '943379cf-c99d-49d9-876b-bc9d9566f117';
const vehicleId = '6222aa0e-3923-43ac-942d-d87eea76a2d6';
const appointmentId = '1b6e13ad-7b01-4d8f-8516-3597fa6cd308';
const addressDetails = {
  formatted: '70 Rue Boisjoli, Saint-Boniface, QC G0X 2L0, Canada', houseNumber: '70', street: 'Rue Boisjoli',
  city: 'Saint-Boniface', province: 'Québec', postalCode: 'G0X 2L0', country: 'Canada',
  countryCode: 'CA', provinceCode: 'QC', source: 'manual' as const, manualConfirmed: true,
};
const input: InterventionInput = {
  clientId, vehicleId, appointmentId, address: addressDetails.formatted, addressDetails, startDate: '2026-11-17', endDate: '',
  description: 'Inspection', diagnosis: '', notes: '', status: 'planned', parts: [], laborHours: 1, hourlyRate: 125,
};
const record = {
  id: interventionId, clientId, vehicleId, appointmentId, address: addressDetails.formatted, addressDetails, startDate: input.startDate, endDate: null,
  description: input.description, diagnosis: '', notes: '', status: 'planned', laborRateCents: 12500,
  laborHours: '1.0000', version: 1, createdAt: '2026-11-17T12:00:00Z', updatedAt: '2026-11-17T12:00:00Z',
};

describe('Server intervention repository', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.stubEnv('VITE_CLIENT_DATA_SOURCE', 'api');
    requestApi.mockReset();
  });
  afterEach(async () => {
    const { setCompanySelection } = await import('../../features/companies/companySelection');
    setCompanySelection(null, null);
    vi.unstubAllEnvs();
  });

  it('loads a complete server collection and preserves the version and labor price', async () => {
    const { setCompanySelection } = await import('../../features/companies/companySelection');
    setCompanySelection('17', companyId);
    requestApi.mockResolvedValue({ data: [record], meta: { current_page: 1, last_page: 1, total: 1 } });
    const { loadApiInterventions } = await import('./intervention.repository');
    await expect(loadApiInterventions()).resolves.toMatchObject([{ id: interventionId, appointmentId, address: addressDetails.formatted, version: 1, hourlyRate: 125 }]);
    expect(requestApi).toHaveBeenCalledWith('/api/v1/interventions?page=1', 'GET', undefined, 'protected', { 'X-Company-ID': companyId });
  });

  it('sends cents, company and the caller-supplied idempotency key', async () => {
    const { setCompanySelection } = await import('../../features/companies/companySelection');
    setCompanySelection('17', companyId);
    requestApi.mockResolvedValue({ data: record });
    const { saveApiIntervention } = await import('./intervention.repository');
    await saveApiIntervention(input, interventionId, 'synthetic-request-001');
    expect(requestApi).toHaveBeenCalledWith('/api/v1/interventions', 'POST', expect.objectContaining({
      laborRateCents: 12500, appointmentId, address: addressDetails.formatted, addressDetails,
    }), 'protected', { 'X-Company-ID': companyId, 'Idempotency-Key': 'synthetic-request-001' });
  });

  it('loads the exact intervention by UUID within the active company', async () => {
    const { setCompanySelection } = await import('../../features/companies/companySelection');
    setCompanySelection('17', companyId);
    requestApi.mockResolvedValue({ data: record });
    const { getApiIntervention } = await import('./intervention.repository');
    await expect(getApiIntervention(interventionId)).resolves.toMatchObject({ id: interventionId, description: 'Inspection', appointmentId, address: addressDetails.formatted });
    expect(requestApi).toHaveBeenCalledWith(`/api/v1/interventions/${interventionId}`, 'GET', undefined, 'protected', { 'X-Company-ID': companyId });
  });

  it('rejects an intervention response with a different identifier', async () => {
    const { setCompanySelection } = await import('../../features/companies/companySelection');
    setCompanySelection('17', companyId);
    requestApi.mockResolvedValue({ data: { ...record, id: vehicleId } });
    const { getApiIntervention } = await import('./intervention.repository');
    await expect(getApiIntervention(interventionId)).rejects.toMatchObject({ translationKey: 'api:invalidResponse' });
  });

  it('changes workflow status through an idempotent company-scoped API request', async () => {
    const { setCompanySelection } = await import('../../features/companies/companySelection');
    setCompanySelection('17', companyId);
    requestApi.mockResolvedValue({ data: { ...record, status: 'inProgress', version: 2 } });
    const { changeApiInterventionStatus } = await import('./intervention.repository');

    await expect(changeApiInterventionStatus(interventionId, 'inProgress', 1, 'synthetic-status-001'))
      .resolves.toMatchObject({ id: interventionId, status: 'inProgress', version: 2 });
    expect(requestApi).toHaveBeenCalledWith(
      `/api/v1/interventions/${interventionId}/status`,
      'POST',
      { status: 'inProgress', version: 1 },
      'protected',
      { 'X-Company-ID': companyId, 'Idempotency-Key': 'synthetic-status-001' },
    );
  });

  it('refuses unsupported parts instead of dropping them', async () => {
    const { setCompanySelection } = await import('../../features/companies/companySelection');
    setCompanySelection('17', companyId);
    const { saveApiIntervention } = await import('./intervention.repository');
    await expect(saveApiIntervention({ ...input, parts: [{ id: 'part', name: 'Filter', quantity: 1, unitPrice: 10 }] }, interventionId, 'synthetic-request-001')).rejects.toThrow('unsupportedApiFields');
    expect(requestApi).not.toHaveBeenCalled();
  });
});
