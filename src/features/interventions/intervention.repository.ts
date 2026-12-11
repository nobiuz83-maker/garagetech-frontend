import { z } from 'zod';
import { ApiError, requestApi } from '../../app/api/httpClient';
import { toCents } from '../settings/money';
import type { Intervention, InterventionInput } from '../service/service.types';
import { companyHeaders } from '../../app/api/companyHeaders';
import { addressSchema } from '../addresses/address.utils';

export const isInterventionApiEnabled = import.meta.env.VITE_WORKFLOW_API === 'true';
const interventionSchema = z.object({
  id: z.uuid(), clientId: z.uuid(), vehicleId: z.uuid(), appointmentId: z.uuid().nullable(),
  address: z.string(), addressDetails: addressSchema.nullable(),
  startDate: z.string(), endDate: z.string().nullable(), status: z.enum(['planned', 'inProgress', 'completed', 'cancelled']),
  description: z.string(), diagnosis: z.string(), notes: z.string(),
  laborRateCents: z.number().int().nonnegative().safe(), laborHours: z.string().regex(/^\d+\.\d{4}$/),
  version: z.number().int().positive(), createdAt: z.string(), updatedAt: z.string(),
});
const collectionSchema = z.object({ data: z.array(interventionSchema), meta: z.object({
  current_page: z.number().int().positive(), last_page: z.number().int().positive(), total: z.number().int().nonnegative(),
}) });
type ServerIntervention = z.infer<typeof interventionSchema>;
export interface ApiIntervention extends Intervention { version: number }

export function workflowHeaders(idempotencyKey?: string) {
  if (import.meta.env.VITE_CLIENT_DATA_SOURCE !== 'api') throw new ApiError(0, 'api:unavailable');
  return { ...companyHeaders(), ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}) };
}

function toIntervention(record: ServerIntervention): ApiIntervention {
  return {
    id: record.id, clientId: record.clientId, vehicleId: record.vehicleId, appointmentId: record.appointmentId ?? '',
    address: record.address, addressDetails: record.addressDetails ?? undefined,
    startDate: record.startDate, endDate: record.endDate ?? '', description: record.description, diagnosis: record.diagnosis,
    notes: record.notes, status: record.status, parts: [], laborHours: Number(record.laborHours),
    hourlyRate: record.laborRateCents / 100, version: record.version, createdAt: record.createdAt, updatedAt: record.updatedAt,
  };
}

export async function loadApiInterventions(): Promise<ApiIntervention[]> {
  const records: ApiIntervention[] = [];
  let page = 1;
  let lastPage = 1;
  let expectedTotal: number | undefined;
  do {
    const response = collectionSchema.safeParse(await requestApi(`/api/v1/interventions?page=${page}`, 'GET', undefined, 'protected', workflowHeaders()));
    if (!response.success || response.data.meta.current_page !== page) throw new ApiError(200, 'api:invalidResponse');
    const { data, meta } = response.data;
    if (expectedTotal !== undefined && (expectedTotal !== meta.total || lastPage !== meta.last_page)) throw new ApiError(200, 'api:invalidResponse');
    expectedTotal = meta.total;
    lastPage = meta.last_page;
    records.push(...data.map(toIntervention));
    page++;
  } while (page <= lastPage);
  if (records.length !== expectedTotal || new Set(records.map(record => record.id)).size !== records.length) throw new ApiError(200, 'api:invalidResponse');
  return records;
}

export async function getApiIntervention(interventionId: string): Promise<ApiIntervention> {
  if (!z.uuid().safeParse(interventionId).success) throw new ApiError(404, 'api:notFound');
  const response = z.object({ data: interventionSchema }).safeParse(
    await requestApi(`/api/v1/interventions/${interventionId}`, 'GET', undefined, 'protected', workflowHeaders()),
  );
  if (!response.success || response.data.data.id !== interventionId) throw new ApiError(200, 'api:invalidResponse');
  return toIntervention(response.data.data);
}

export async function saveApiIntervention(input: InterventionInput, id: string, idempotencyKey: string, version?: number): Promise<void> {
  if (input.endDate || input.parts.length || input.pricing || input.status !== 'planned') throw new Error('unsupportedApiFields');
  const response = z.object({ data: interventionSchema }).safeParse(await requestApi(version ? `/api/v1/interventions/${id}` : '/api/v1/interventions', version ? 'PUT' : 'POST', {
    id, clientId: input.clientId, vehicleId: input.vehicleId,
    appointmentId: input.appointmentId || null, address: input.address ?? '', addressDetails: input.addressDetails ?? null,
    startDate: input.startDate,
    description: input.description, diagnosis: input.diagnosis, notes: input.notes,
    laborRateCents: toCents(input.hourlyRate), laborHours: input.laborHours, ...(version ? { version } : {}),
  }, 'protected', workflowHeaders(idempotencyKey)));
  if (!response.success || response.data.data.id !== id) throw new ApiError(200, 'api:invalidResponse');
}

export async function changeApiInterventionStatus(
  interventionId: string,
  status: Intervention['status'],
  version: number,
  idempotencyKey: string,
): Promise<ApiIntervention> {
  const response = z.object({ data: interventionSchema }).safeParse(await requestApi(
    `/api/v1/interventions/${interventionId}/status`,
    'POST',
    { status, version },
    'protected',
    workflowHeaders(idempotencyKey),
  ));
  if (!response.success || response.data.data.id !== interventionId) throw new ApiError(200, 'api:invalidResponse');

  return toIntervention(response.data.data);
}
