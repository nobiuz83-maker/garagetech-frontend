import { z } from 'zod';
import { ApiError, requestApi } from '../../app/api/httpClient';
import { workflowHeaders } from '../interventions/intervention.repository';
import type { GarageService } from './catalog.types';
import { isServerCatalogEnabled } from './catalog.storage';

const apiServiceSchema = z.object({
  id: z.string().min(1), code: z.string().min(1), categoryId: z.string().min(1),
  categoryIds: z.array(z.string().min(1)).min(1), nameFr: z.string(), nameEn: z.string(),
  keywords: z.array(z.string()), active: z.boolean(), custom: z.boolean(),
  version: z.number().int().positive(), createdAt: z.string().nullable(),
}).strict();

const catalogCollectionSchema = z.object({ data: z.array(apiServiceSchema) }).strict();
const catalogServiceResponseSchema = z.object({ data: apiServiceSchema }).strict();

function toGarageService(record: z.infer<typeof apiServiceSchema>): GarageService {
  return {
    id: record.id,
    code: record.code,
    categoryId: record.categoryId,
    categoryIds: record.categoryIds,
    nameFr: record.nameFr,
    nameEn: record.nameEn,
    keywords: record.keywords,
    active: record.active,
    custom: record.custom,
    version: record.version,
    ...(record.createdAt ? { createdAt: record.createdAt } : {}),
  };
}

export async function loadApiCatalogOverrides(): Promise<GarageService[]> {
  if (!isServerCatalogEnabled) return [];
  const response = catalogCollectionSchema.safeParse(await requestApi(
    '/api/v1/catalog/services', 'GET', undefined, 'protected', workflowHeaders(),
  ));
  if (!response.success || new Set(response.data.data.map((service) => service.id)).size !== response.data.data.length) {
    throw new ApiError(200, 'api:invalidResponse');
  }

  return response.data.data.map(toGarageService);
}

export async function saveApiCatalogOverride(service: GarageService): Promise<GarageService> {
  if (!isServerCatalogEnabled) throw new ApiError(0, 'api:unavailable');
  const serviceInput = { ...service };
  delete serviceInput.id;
  delete serviceInput.version;
  delete serviceInput.createdAt;
  const response = catalogServiceResponseSchema.safeParse(await requestApi(
    `/api/v1/catalog/services/${encodeURIComponent(service.id)}`,
    'PUT',
    { serviceId: service.id, ...serviceInput, ...(service.version ? { version: service.version } : {}) },
    'protected',
    workflowHeaders(crypto.randomUUID()),
  ));
  if (!response.success || response.data.data.id !== service.id) {
    throw new ApiError(200, 'api:invalidResponse');
  }

  return toGarageService(response.data.data);
}
