import { ApiError } from './httpClient';
import { getActiveCompanyId } from '../../features/companies/companySelection';

export function companyHeaders(): { 'X-Company-ID': string } {
  const companyId = getActiveCompanyId();
  if (!companyId) {
    throw new ApiError(0, 'api:companyRequired');
  }

  return { 'X-Company-ID': companyId };
}

export function companyWriteHeaders(): { 'X-Company-ID': string; 'Idempotency-Key': string } {
  return { ...companyHeaders(), 'Idempotency-Key': crypto.randomUUID() };
}
