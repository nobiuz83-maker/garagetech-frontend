import { getInventory } from '../inventory/inventory.storage';
import { z } from 'zod';
import { getSuppliers } from '../suppliers/supplier.storage';
import seed from './product-categories.seed.json';
import { categorySchema, productInputSchema, productSchema } from './product.validation';
import type { Product, ProductCategory, ProductInput } from './product.types';
export const PRODUCTS_KEY = 'garagetech.products';
export const PRODUCT_CATEGORIES_KEY = 'garagetech.productCategories';
// V0 arrays are migrated in memory; writes always use a versioned envelope.
// Reading never overwrites persisted data, including an unsupported future version.
function read<T>(key: string, schema: z.ZodType, initial: T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return structuredClone(initial);
    const payload: unknown = JSON.parse(raw);
    const rows = Array.isArray(payload) ? payload : z.object({ version: z.literal(1), records: z.array(z.unknown()) }).parse(payload).records;
    const records = z.array(schema).parse(rows) as T[];
    const ids = records.map(record => (record as { id: string }).id);
    if (new Set(ids).size !== ids.length) throw new Error('duplicateIds');
    return records;
  } catch (cause) {
    throw new Error('productStorage', { cause });
  }
}
function write(key: string, records: unknown[]) {
  try {
    localStorage.setItem(key, JSON.stringify({ version: 1, records }));
  }
  catch (cause) {
    throw new Error('productStorage', { cause });
  }
}

export function getProducts(): Product[] {
  const products = read<Product>(PRODUCTS_KEY, productSchema, []);
  if (new Set(products.map(p => p.sku.toUpperCase())).size !== products.length) throw new Error('skuDuplicate');
  return products;
}

export function getProductCategories(): ProductCategory[] {
  return read(PRODUCT_CATEGORIES_KEY, categorySchema, seed);
}

export function generateProductSku(): string {
  const used = new Set(getProducts().map(product => product.sku.toUpperCase()));
  let sequence = 1;
  while (used.has(`VCT-${String(sequence).padStart(6, '0')}`)) sequence++;
  return `VCT-${String(sequence).padStart(6, '0')}`;
}

export function saveProduct(input: ProductInput, id?: string): Product {
  const parsed = productInputSchema.safeParse(input);
  if (!parsed.success) throw new Error('productInvalid');
  const clean = parsed.data as ProductInput;
  const records = getProducts();
  const existing = records.find(product => product.id === id);
  if (id && !existing) throw new Error('productMissing');
  if (records.some(product => product.id !== id && product.sku.toUpperCase() === clean.sku.toUpperCase())) throw new Error('skuDuplicate');
  if (existing && existing.kind !== clean.kind) {
    const movements = getInventory().movements.filter(m => m.productId === existing.id);
    if (movements.reduce((sum, m) => sum + m.physicalDeltaUnits, 0) || movements.reduce((sum, m) => sum + m.reservedDeltaUnits, 0)) throw new Error('stockInvalid');
  }
  const categories = getProductCategories();
  const category = categories.find(category => category.id === clean.categoryId && category.parentId === null);
  const subcategory = categories.find(category => category.id === clean.subcategoryId && category.parentId === clean.categoryId);
  if (!category || !category.active && existing?.categoryId !== category.id
    || clean.subcategoryId && (!subcategory || !subcategory.active && existing?.subcategoryId !== subcategory.id)) throw new Error('categoryInvalid');
  if (clean.primarySupplierId && !getSuppliers().some(s => s.id === clean.primarySupplierId && (s.active || existing?.primarySupplierId === s.id))) throw new Error('supplierInvalid');
  const now = new Date().toISOString();
  const product: Product = { ...clean, id: id ?? crypto.randomUUID(), createdAt: existing?.createdAt ?? now, updatedAt: now, priceHistory: [...(existing?.priceHistory ?? []), ...(!existing || existing.purchasePriceCents !== clean.purchasePriceCents || existing.salePriceCents !== clean.salePriceCents ? [{ timestamp: now, purchasePriceCents: clean.purchasePriceCents, salePriceCents: clean.salePriceCents }] : [])] };
  write(PRODUCTS_KEY, id ? records.map(record => record.id === id ? product : record) : [...records, product]);
  return product;
}

export function setProductActive(id: string, active: boolean): void {
  const records = getProducts();
  if (!records.some(product => product.id === id)) throw new Error('productMissing');
  write(PRODUCTS_KEY, records.map(product => product.id === id ? { ...product, active, updatedAt: new Date().toISOString() } : product));
}

export function saveProductCategory(input: Pick<ProductCategory, 'nameFr' | 'nameEn' | 'parentId' | 'active'>, id?: string): ProductCategory {
  const categories = getProductCategories();
  const existing = categories.find(category => category.id === id);
  if (id && !existing) throw new Error('categoryInvalid');
  const category = { ...input, id: id ?? crypto.randomUUID(), code: existing?.code ?? `CUSTOM_${crypto.randomUUID()}` };
  if (!categorySchema.safeParse(category).success || category.parentId && !categories.some(parent => parent.id === category.parentId && parent.parentId === null && parent.id !== category.id)) throw new Error('categoryInvalid');
  // Do not reparent an existing category: its recorded product relationships must stay valid.
  if (existing && existing.parentId !== category.parentId) throw new Error('categoryInvalid');
  const normalize = (name: string) => name.trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const names = [input.nameFr, input.nameEn].filter(name => name.trim()).map(normalize);
  if (categories.some(other => other.id !== id && other.parentId === input.parentId && [other.nameFr, other.nameEn].some(name => name.trim() && names.includes(normalize(name))))) throw new Error('categoryDuplicate');
  write(PRODUCT_CATEGORIES_KEY, id ? categories.map(other => other.id === id ? category : other) : [...categories, category]);
  return category;
}
