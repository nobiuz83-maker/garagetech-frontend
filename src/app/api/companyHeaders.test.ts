// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { companyHeaders, companyWriteHeaders } from './companyHeaders';
import { setCompanySelection } from '../../features/companies/companySelection';

afterEach(() => setCompanySelection(null, null));

describe('company request headers', () => {
  it('requires an active company only for company-scoped requests', () => {
    expect(() => companyHeaders()).toThrowError(expect.objectContaining({ translationKey: 'api:companyRequired' }));
  });

  it('uses the company selected at request time without a build-time identifier', () => {
    setCompanySelection('17', '6a49d420-5441-4cad-a8f3-292f8233cae8');
    expect(companyHeaders()).toEqual({ 'X-Company-ID': '6a49d420-5441-4cad-a8f3-292f8233cae8' });
    expect(companyWriteHeaders()).toMatchObject({
      'X-Company-ID': '6a49d420-5441-4cad-a8f3-292f8233cae8',
      'Idempotency-Key': expect.stringMatching(/^[0-9a-f-]{36}$/),
    });
  });
});
