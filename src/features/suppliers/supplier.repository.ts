import { z } from 'zod';
import { ApiError, requestApi } from '../../app/api/httpClient';
import { normalizeAddress } from '../addresses/address.utils';
import { workflowHeaders } from '../interventions/intervention.repository';
import { exportInventoryBackup } from '../inventory/inventory.backup';
import { downloadFile } from '../inventory/inventory.reports';
import { getSuppliers, supplierSchema } from './supplier.storage';
import type { Supplier, SupplierInput } from './supplier.types';

const apiSupplierSchema = supplierSchema.extend({ version: z.number().int().positive() }).strict();
const supplierCollectionSchema = z.object({
  data: z.array(apiSupplierSchema),
  meta: z.object({
    current_page: z.number().int().positive(),
    last_page: z.number().int().positive(),
    total: z.number().int().nonnegative(),
  }),
});
const supplierResponseSchema = z.object({ data: apiSupplierSchema }).strict();
const supplierImportReportSchema = z.object({
  data: z.object({ created: z.number().int().nonnegative(), skipped: z.number().int().nonnegative() }).strict(),
}).strict();

export async function loadApiSuppliers(): Promise<Supplier[]> {
  const suppliers: Supplier[] = [];
  let page = 1;
  let lastPage = 1;
  let expectedTotal: number | undefined;

  do {
    const parsed = supplierCollectionSchema.safeParse(await requestApi(
      `/api/v1/inventory/suppliers?page=${page}`,
      'GET',
      undefined,
      'protected',
      workflowHeaders(),
    ));
    if (!parsed.success || parsed.data.meta.current_page !== page) {
      throw new ApiError(200, 'api:invalidResponse');
    }

    const { data, meta } = parsed.data;
    if (expectedTotal !== undefined && (expectedTotal !== meta.total || lastPage !== meta.last_page)) {
      throw new ApiError(200, 'api:invalidResponse');
    }
    expectedTotal = meta.total;
    lastPage = meta.last_page;
    suppliers.push(...data);
    page += 1;
  } while (page <= lastPage);

  if (suppliers.length !== expectedTotal || new Set(suppliers.map((supplier) => supplier.id)).size !== suppliers.length) {
    throw new ApiError(200, 'api:invalidResponse');
  }

  return suppliers;
}

export async function saveApiSupplier(input: SupplierInput, supplierId?: string, version?: number): Promise<Supplier> {
  if (supplierId && (!Number.isInteger(version) || (version ?? 0) < 1)) {
    throw new ApiError(0, 'api:invalidResponse');
  }

  const id = supplierId ?? crypto.randomUUID();
  const payload = {
    ...input,
    id,
    ...(input.address ? { address: normalizeAddress(input.address) } : {}),
    ...(supplierId ? { version } : {}),
  };
  const parsed = supplierResponseSchema.safeParse(await requestApi(
    supplierId ? `/api/v1/inventory/suppliers/${supplierId}` : '/api/v1/inventory/suppliers',
    supplierId ? 'PUT' : 'POST',
    payload,
    'protected',
    workflowHeaders(crypto.randomUUID()),
  ));

  if (!parsed.success || parsed.data.data.id !== id) {
    throw new ApiError(200, 'api:invalidResponse');
  }

  return parsed.data.data;
}

export interface SupplierImportReport {
  created: number;
  skipped: number;
  backupFileName: string;
}

export async function importLocalSuppliers(): Promise<SupplierImportReport> {
  const localSuppliers = getSuppliers();
  const parsedSuppliers = z.array(supplierSchema).safeParse(localSuppliers);
  if (!parsedSuppliers.success) throw new ApiError(0, 'api:invalidLocalData');
  if (new Set(parsedSuppliers.data.map((supplier) => supplier.id)).size !== parsedSuppliers.data.length) {
    throw new ApiError(0, 'api:invalidLocalData');
  }

  const exportedAt = new Date().toISOString();
  const backupFileName = `vicartech-inventory-before-supplier-import-${exportedAt.replace(/[:.]/g, '-')}.json`;
  const backupContent = exportInventoryBackup();
  const supplierPayloads = parsedSuppliers.data.map((supplier) => {
    const payload = { ...supplier };
    delete payload.version;

    return payload;
  });
  try {
    localStorage.setItem(`garagetech.supplierImportBackup.${exportedAt}`, backupContent);
    downloadFile(backupFileName, backupContent, 'application/json');
  } catch {
    throw new ApiError(0, 'api:backupFailed');
  }

  const response = supplierImportReportSchema.safeParse(await requestApi(
    '/api/v1/inventory/suppliers/import',
    'POST',
    { suppliers: supplierPayloads },
    'protected',
    workflowHeaders(crypto.randomUUID()),
  ));
  if (!response.success) throw new ApiError(200, 'api:invalidResponse');

  return { ...response.data.data, backupFileName };
}
