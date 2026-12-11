import { z } from 'zod';
import { ApiError, requestApi } from '../../app/api/httpClient';
import { companySchema } from './company.types';
import type { Company, CompanyCreationInput } from './company.types';

const companyCollectionSchema = z.object({ data: z.array(companySchema) }).strict();
const companyResponseSchema = z.object({ data: companySchema }).strict();
const permissionResponseSchema = z.object({
  data: z.object({
    companyId: z.uuid(),
    authorizationVersion: z.number().int().positive(),
    permissions: z.array(z.string()),
  }).strict(),
}).strict();

export async function listAccessibleCompanies(): Promise<Company[]> {
  const response = companyCollectionSchema.safeParse(await requestApi('/api/v1/companies'));
  if (!response.success) {
    throw new ApiError(200, 'api:invalidResponse');
  }

  return response.data.data;
}

export async function createCompany(input: CompanyCreationInput): Promise<Company> {
  const response = companyResponseSchema.safeParse(await requestApi(
    '/api/v1/companies',
    'POST',
    input,
    'protected',
    { 'Idempotency-Key': crypto.randomUUID() },
  ));
  if (!response.success) {
    throw new ApiError(200, 'api:invalidResponse');
  }

  return response.data.data;
}

export async function updateCompany(companyId: string, displayName: string): Promise<Company> {
  const response = companyResponseSchema.safeParse(await requestApi(
    `/api/v1/companies/${companyId}`,
    'PATCH',
    { displayName },
    'protected',
  ));
  if (!response.success) {
    throw new ApiError(200, 'api:invalidResponse');
  }

  return response.data.data;
}

export async function archiveCompany(companyId: string): Promise<Company> {
  const response = companyResponseSchema.safeParse(await requestApi(
    `/api/v1/companies/${companyId}/archive`,
    'POST',
    {},
    'protected',
  ));
  if (!response.success) {
    throw new ApiError(200, 'api:invalidResponse');
  }

  return response.data.data;
}

export async function restoreCompany(companyId: string): Promise<Company> {
  const response = companyResponseSchema.safeParse(await requestApi(
    `/api/v1/companies/${companyId}/restore`,
    'POST',
    {},
    'protected',
  ));
  if (!response.success) {
    throw new ApiError(200, 'api:invalidResponse');
  }

  return response.data.data;
}

export async function loadCompanyPermissions(companyId: string): Promise<string[]> {
  const response = permissionResponseSchema.safeParse(await requestApi(`/api/v1/companies/${companyId}/permissions`));
  if (!response.success || response.data.data.companyId !== companyId) {
    throw new ApiError(200, 'api:invalidResponse');
  }

  return response.data.data.permissions;
}
