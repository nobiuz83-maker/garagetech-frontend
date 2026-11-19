import { z } from 'zod';
import { ApiError, requestApi } from '../../app/api/httpClient';
import { workflowHeaders } from '../interventions/intervention.repository';

const cents = z.number().int().nonnegative().safe();
const productSchema = z.object({ id: z.uuid(), sku: z.string(), nameFr: z.string(), nameEn: z.string().nullable(),
  purchasePriceCents: cents, salePriceCents: cents, availableUnits: cents, version: z.number().int().positive(), createdAt: z.string(), updatedAt: z.string() });
const movementSchema = z.object({ id: z.uuid(), productId: z.uuid(), type: z.string(), quantityDeltaUnits: z.number().int().safe(), reason: z.string(), occurredAt: z.string() });
const lineSchema = z.object({ id: z.uuid(), interventionId: z.uuid(), productId: z.uuid(), sku: z.string(), nameFr: z.string(), nameEn: z.string().nullable(),
  quantityUnits: z.number().int().positive().safe(), unitPriceCents: cents, totalCents: cents, consumedAt: z.string(), reversedAt: z.string().nullable() });
const paginationSchema = z.object({ current_page: z.number().int().positive(), last_page: z.number().int().positive(), total: z.number().int().nonnegative() });
export type ServerProduct = z.infer<typeof productSchema>;
export type ServerMovement = z.infer<typeof movementSchema>;
export type ServerPartLine = z.infer<typeof lineSchema>;
export interface ServerProductInput { id: string; sku: string; nameFr: string; nameEn: string | null; purchasePriceCents: number; salePriceCents: number; version?: number }

async function loadCollection<T>(path: string, schema: z.ZodType<T>): Promise<T[]> {
  const records: T[] = [];
  let page = 1;
  let lastPage = 1;
  let total: number | undefined;
  do {
    const parsed = z.object({ data: z.array(schema), meta: paginationSchema }).safeParse(await requestApi(`${path}?page=${page}`, 'GET', undefined, 'protected', workflowHeaders()));
    if (!parsed.success || parsed.data.meta.current_page !== page || (total !== undefined && (total !== parsed.data.meta.total || lastPage !== parsed.data.meta.last_page))) throw new ApiError(200, 'api:invalidResponse');
    total = parsed.data.meta.total; lastPage = parsed.data.meta.last_page;
    records.push(...parsed.data.data); page++;
  } while (page <= lastPage);
  if (records.length !== total) throw new ApiError(200, 'api:invalidResponse');
  return records;
}

async function sendRecord<T>(path: string, method: string, input: unknown, key: string, schema: z.ZodType<T>): Promise<T> {
  const parsed = z.object({ data: schema }).safeParse(await requestApi(path, method, input, 'protected', workflowHeaders(key)));
  if (!parsed.success) throw new ApiError(200, 'api:invalidResponse');
  return parsed.data.data;
}

export const loadServerProducts = () => loadCollection('/api/v1/inventory/products', productSchema);
export const loadServerMovements = (productId: string) => loadCollection(`/api/v1/inventory/products/${productId}/movements`, movementSchema);
export const loadServerPartLines = (interventionId: string) => loadCollection(`/api/v1/inventory/interventions/${interventionId}/lines`, lineSchema);
export const saveServerProduct = (input: ServerProductInput, key: string) => sendRecord(input.version ? `/api/v1/inventory/products/${input.id}` : '/api/v1/inventory/products', input.version ? 'PUT' : 'POST', input, key, productSchema);
export const adjustServerStock = (productId: string, id: string, quantityDeltaUnits: number, reason: string, key: string) => sendRecord(`/api/v1/inventory/products/${productId}/adjustments`, 'POST', { id, quantityDeltaUnits, reason }, key, movementSchema);
export const consumeServerPart = (interventionId: string, id: string, movementId: string, productId: string, quantityUnits: number, key: string) => sendRecord(`/api/v1/inventory/interventions/${interventionId}/lines`, 'POST', { id, movementId, productId, quantityUnits }, key, lineSchema);
export const reverseServerPart = (interventionId: string, lineId: string, movementId: string, reason: string, key: string) => sendRecord(`/api/v1/inventory/interventions/${interventionId}/lines/${lineId}/reverse`, 'POST', { movementId, reason }, key, lineSchema);
