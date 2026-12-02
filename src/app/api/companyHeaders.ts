import { z } from 'zod';
import { ApiError } from './httpClient';

const companyId = import.meta.env.VITE_WORKFLOW_COMPANY_ID as string | undefined;

export function companyHeaders(): { 'X-Company-ID': string } {
  if (!companyId || !z.uuid().safeParse(companyId).success) {
    throw new ApiError(0, 'api:unavailable');
  }

  return { 'X-Company-ID': companyId };
}

export function companyWriteHeaders(): { 'X-Company-ID': string; 'Idempotency-Key': string } {
  return { ...companyHeaders(), 'Idempotency-Key': crypto.randomUUID() };
}
