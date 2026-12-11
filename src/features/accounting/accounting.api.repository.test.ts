// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const requestApi = vi.fn();
vi.mock('../../app/api/httpClient', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../app/api/httpClient')>(),
  requestApi,
}));

const companyId = 'e1c606c0-79ba-4386-9c2b-71b490b064c9';
const entryId = '943379cf-c99d-49d9-876b-bc9d9566f117';
const account = { id: 'bank', number: '1010', name: 'bank', type: 'asset', active: true };
const entry = {
  id: entryId,
  date: '2026-12-10',
  reference: 'SYNTHETIC-1',
  description: 'Synthetic journal entry',
  source: 'manual',
  actor: '17',
  reversalOf: null,
  createdAt: '2026-12-10T18:00:00.000Z',
  lines: [
    { accountId: 'bank', debitCents: 12500, creditCents: 0 },
    { accountId: 'otherRevenue', debitCents: 0, creditCents: 12500 },
  ],
};
const period = { id: entryId, start: '2026-12-01', end: '2026-12-31', closedAt: '2026-12-10T18:00:00.000Z' };

describe('Server accounting journal repository', () => {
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

  it('loads and validates server accounts, journal entries and closed periods', async () => {
    requestApi.mockResolvedValue({
      data: [entry], accounts: [account], periods: [period],
      meta: { currentPage: 1, lastPage: 1, total: 1 },
    });
    const { loadApiAccountingJournal } = await import('./accounting.api.repository');

    await expect(loadApiAccountingJournal()).resolves.toMatchObject({
      accounts: [account],
      entries: [{ id: entry.id, reference: entry.reference, lines: entry.lines }],
      periods: [period],
    });
    expect(requestApi).toHaveBeenCalledWith('/api/v1/accounting/journal?page=1', 'GET', undefined, 'protected', { 'X-Company-ID': companyId });
  });

  it('posts balanced journal entries with an idempotency key and omits browser actor data', async () => {
    requestApi.mockResolvedValue({ data: entry });
    const { postApiJournalEntry } = await import('./accounting.api.repository');
    const input = {
      date: entry.date, reference: entry.reference, description: entry.description,
      source: 'manual', actor: '', lines: entry.lines,
    };

    await expect(postApiJournalEntry(input, entryId, 'accounting-entry-operation-001')).resolves.toMatchObject({ id: entryId });
    const [path, method, body, requestMode, headers] = requestApi.mock.calls[0];
    expect(path).toBe('/api/v1/accounting/journal');
    expect(method).toBe('POST');
    expect(body).toMatchObject({ id: entryId, reference: input.reference, lines: input.lines });
    expect(body).not.toHaveProperty('actor');
    expect(requestMode).toBe('protected');
    expect(headers).toMatchObject({ 'X-Company-ID': companyId, 'Idempotency-Key': 'accounting-entry-operation-001' });
  });

  it('rejects inconsistent paginated server results instead of using browser storage', async () => {
    requestApi.mockResolvedValue({ data: [entry], accounts: [account], periods: [], meta: { currentPage: 1, lastPage: 1, total: 2 } });
    const { loadApiAccountingJournal } = await import('./accounting.api.repository');

    await expect(loadApiAccountingJournal()).rejects.toMatchObject({ translationKey: 'api:invalidResponse' });
    expect(requestApi).toHaveBeenCalledOnce();
  });
});
