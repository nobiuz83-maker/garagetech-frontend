import { z } from 'zod';
import { ApiError, requestApi } from '../../app/api/httpClient';
import { workflowHeaders } from '../interventions/intervention.repository';
import type { PurchaseOrder, PurchaseReceipt, StockLocation, SupplierReturn } from '../inventory/inventory.types';

const paginationSchema = z.object({
  current_page: z.number().int().positive(),
  last_page: z.number().int().positive(),
  total: z.number().int().nonnegative(),
}).strict();
const receiptLineSchema = z.object({
  lineId: z.uuid(),
  quantityUnits: z.number().int().positive().safe(),
  unitCostCents: z.number().int().nonnegative().safe(),
  allocatedShippingCents: z.number().int().nonnegative().safe(),
}).strict();
const receiptSchema = z.object({
  id: z.uuid(),
  reference: z.string(),
  purchaseId: z.uuid(),
  date: z.iso.date(),
  locationId: z.uuid(),
  lines: z.array(receiptLineSchema),
}).strict();
const purchaseLineSchema = z.object({
  id: z.uuid(),
  productId: z.uuid(),
  quantityUnits: z.number().int().positive().safe(),
  unitPriceCents: z.number().int().nonnegative().safe(),
  discountCents: z.number().int().nonnegative().safe(),
}).strict();
const purchaseSchema = z.object({
  id: z.uuid(),
  number: z.string(),
  supplierId: z.uuid(),
  date: z.iso.date(),
  expectedDate: z.union([z.iso.date(), z.literal('')]),
  lines: z.array(purchaseLineSchema),
  shippingCents: z.number().int().nonnegative().safe(),
  taxesCents: z.number().int().nonnegative().safe(),
  notes: z.string(),
  status: z.enum(['draft', 'ordered', 'partiallyReceived', 'received', 'cancelled']),
  acquisitionAllocation: z.enum(['value', 'quantity']),
  version: z.number().int().positive(),
  receipts: z.array(receiptSchema),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
}).strict();
const locationSchema = z.object({ id: z.uuid(), name: z.string(), active: z.boolean() }).strict();
const purchaseCollectionSchema = z.object({ data: z.array(purchaseSchema), meta: paginationSchema }).strict();
const locationsResponseSchema = z.object({ data: z.array(locationSchema) }).strict();
const purchaseResponseSchema = z.object({ data: purchaseSchema }).strict();
const receiptResponseSchema = z.object({ data: receiptSchema }).strict();
const locationResponseSchema = z.object({ data: locationSchema }).strict();
const supplierReturnSchema = z.object({
  id: z.uuid(), number: z.string(), receiptId: z.uuid(), productId: z.uuid(), quantityUnits: z.number().int().positive().safe(),
  reason: z.string(), status: z.enum(['draft', 'sent', 'credited']), creditCents: z.number().int().nonnegative().safe(), locationId: z.uuid().nullable(),
}).strict();
const supplierReturnsResponseSchema = z.object({ data: z.array(supplierReturnSchema) }).strict();
const supplierReturnResponseSchema = z.object({ data: supplierReturnSchema }).strict();
const cancellationResponseSchema = z.object({ data: z.object({ id: z.uuid(), status: z.literal('cancelled'), version: z.number().int().positive() }).strict() }).strict();

export type ApiPurchaseOrder = Omit<PurchaseOrder, 'expectedDate'> & {
  expectedDate: string;
  version: number;
  receipts: PurchaseReceipt[];
};

export type PurchaseWriteInput = Omit<PurchaseOrder, 'number' | 'createdAt' | 'updatedAt' | 'expectedDate'> & {
  expectedDate: string | null;
};

export async function loadApiPurchases(): Promise<ApiPurchaseOrder[]> {
  const purchases: ApiPurchaseOrder[] = [];
  let page = 1;
  let lastPage = 1;
  let expectedTotal: number | undefined;

  do {
    const response = purchaseCollectionSchema.safeParse(await requestApi(
      `/api/v1/inventory/purchases?page=${page}`,
      'GET',
      undefined,
      'protected',
      workflowHeaders(),
    ));
    if (!response.success || response.data.meta.current_page !== page) {
      throw new ApiError(200, 'api:invalidResponse');
    }

    if (expectedTotal !== undefined && (expectedTotal !== response.data.meta.total || lastPage !== response.data.meta.last_page)) {
      throw new ApiError(200, 'api:invalidResponse');
    }
    expectedTotal = response.data.meta.total;
    lastPage = response.data.meta.last_page;
    purchases.push(...response.data.data.map((purchase) => ({ ...purchase, expectedDate: purchase.expectedDate ?? '' })));
    page += 1;
  } while (page <= lastPage);

  if (purchases.length !== expectedTotal || new Set(purchases.map((purchase) => purchase.id)).size !== purchases.length) {
    throw new ApiError(200, 'api:invalidResponse');
  }

  return purchases;
}

export async function loadApiLocations(): Promise<StockLocation[]> {
  const response = locationsResponseSchema.safeParse(await requestApi(
    '/api/v1/inventory/locations',
    'GET',
    undefined,
    'protected',
    workflowHeaders(),
  ));
  if (!response.success) throw new ApiError(200, 'api:invalidResponse');

  return response.data.data;
}

export async function loadApiSupplierReturns(): Promise<SupplierReturn[]> {
  const response = supplierReturnsResponseSchema.safeParse(await requestApi(
    '/api/v1/inventory/supplier-returns', 'GET', undefined, 'protected', workflowHeaders(),
  ));
  if (!response.success) throw new ApiError(200, 'api:invalidResponse');

  return response.data.data.map((supplierReturn) => ({ ...supplierReturn, locationId: supplierReturn.locationId ?? '' }));
}

export async function saveApiSupplierReturn(
  supplierReturn: SupplierReturn,
  idempotencyKey: string,
): Promise<SupplierReturn> {
  const response = supplierReturnResponseSchema.safeParse(await requestApi(
    '/api/v1/inventory/supplier-returns',
    'POST',
    { ...supplierReturn, locationId: supplierReturn.locationId || null },
    'protected',
    workflowHeaders(idempotencyKey),
  ));
  if (!response.success || response.data.data.id !== supplierReturn.id) throw new ApiError(200, 'api:invalidResponse');

  return { ...response.data.data, locationId: response.data.data.locationId ?? '' };
}

export async function cancelApiPurchase(purchaseId: string, idempotencyKey: string): Promise<void> {
  const response = cancellationResponseSchema.safeParse(await requestApi(
    `/api/v1/inventory/purchases/${purchaseId}/cancel`,
    'POST',
    {},
    'protected',
    workflowHeaders(idempotencyKey),
  ));
  if (!response.success || response.data.data.id !== purchaseId) throw new ApiError(200, 'api:invalidResponse');
}

export async function saveApiPurchase(
  input: PurchaseWriteInput,
  idempotencyKey: string,
  version?: number,
): Promise<ApiPurchaseOrder> {
  const payload = { ...input, ...(version ? { version } : {}) };
  const response = purchaseResponseSchema.safeParse(await requestApi(
    version ? `/api/v1/inventory/purchases/${input.id}` : '/api/v1/inventory/purchases',
    version ? 'PUT' : 'POST',
    payload,
    'protected',
    workflowHeaders(idempotencyKey),
  ));
  if (!response.success || response.data.data.id !== input.id) throw new ApiError(200, 'api:invalidResponse');

  return { ...response.data.data, expectedDate: response.data.data.expectedDate ?? '' };
}

export async function receiveApiPurchase(
  purchaseId: string,
  receipt: {
    id: string;
    reference: string;
    purchaseId: string;
    date: string;
    locationId: string;
    lines: Array<{ lineId: string; quantityUnits: number; unitCostCents: number }>;
  },
  idempotencyKey: string,
): Promise<PurchaseReceipt> {
  const response = receiptResponseSchema.safeParse(await requestApi(
    `/api/v1/inventory/purchases/${purchaseId}/receipts`,
    'POST',
    receipt,
    'protected',
    workflowHeaders(idempotencyKey),
  ));
  if (!response.success || response.data.data.purchaseId !== purchaseId) throw new ApiError(200, 'api:invalidResponse');

  return response.data.data;
}

export async function createApiLocation(location: StockLocation, idempotencyKey: string): Promise<StockLocation> {
  const response = locationResponseSchema.safeParse(await requestApi(
    '/api/v1/inventory/locations',
    'POST',
    location,
    'protected',
    workflowHeaders(idempotencyKey),
  ));
  if (!response.success || response.data.data.id !== location.id) throw new ApiError(200, 'api:invalidResponse');

  return response.data.data;
}
