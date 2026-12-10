import { z } from 'zod';
import { addressSchema, normalizeAddress, validateAddress } from '../addresses/address.utils';
import type { Supplier, SupplierInput } from './supplier.types';
export const SUPPLIERS_KEY = 'garagetech.suppliers';
export const supplierSchema = z.object({
  id: z.uuid(), tradeName: z.string().trim().min(1), legalName: z.string(), accountNumber: z.string(), contact: z.string(),
  phone: z.string(), email: z.string().refine(v => !v || z.email().safeParse(v).success), website: z.string().refine(v => !v || /^https?:\/\//i.test(v) && URL.canParse(v)),
  address: addressSchema.optional(), paymentTerms: z.string(), currency: z.string().regex(/^[A-Z]{3}$/), notes: z.string(), active: z.boolean(), version: z.number().int().positive().optional(), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
});
export const supplierInputSchema = supplierSchema.omit({ id: true, version: true, createdAt: true, updatedAt: true });
export function getSuppliers(): Supplier[] {
  try {
    const raw = localStorage.getItem(SUPPLIERS_KEY);
    if (!raw) return [];
    const data: unknown = JSON.parse(raw);
    const parsed = z.array(supplierSchema).parse(Array.isArray(data) ? data : z.object({ version: z.literal(1), records: z.array(z.unknown()) }).parse(data).records) as Supplier[];
    if (new Set(parsed.map(s => s.id)).size !== parsed.length) throw new Error('duplicate');
    return parsed;
  } catch (cause) {
    throw new Error('commerceStorage', { cause });
  }
}

export function saveSupplier(input: SupplierInput, id?: string): Supplier {
  validateAddress(input.address);
  const records = getSuppliers();
  const existing = records.find(s => s.id === id);
  if (id && !existing) throw new Error('supplierInvalid');
  const now = new Date().toISOString();
  const record: Supplier = { ...input, ...(input.address ? { address: normalizeAddress(input.address) } : {}), id: id ?? crypto.randomUUID(), createdAt: existing?.createdAt ?? now, updatedAt: now };
  if (!supplierSchema.safeParse(record).success) throw new Error('supplierInvalid');
  try {
    localStorage.setItem(SUPPLIERS_KEY, JSON.stringify({ version: 1, records: id ? records.map(s => s.id === id ? record : s) : [...records, record] }));
  }
  catch (cause) {
    throw new Error('commerceStorage', { cause });
  }
  return record;
}
