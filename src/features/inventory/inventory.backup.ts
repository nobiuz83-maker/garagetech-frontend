import { z } from 'zod';
import { getProducts, getProductCategories, PRODUCTS_KEY, PRODUCT_CATEGORIES_KEY } from '../products/product.storage';
import { productSchema, categorySchema } from '../products/product.validation';
import { getSuppliers, supplierSchema, SUPPLIERS_KEY } from '../suppliers/supplier.storage';
import { getInventory, INVENTORY_KEY, mergedInterventions, validateInventory } from './inventory.storage';
import { stockFor } from './inventory.service';
import { addressSchema } from '../addresses/address.utils';
const clientBackupSchema = z.object({ id: z.string(), firstName: z.string(), lastName: z.string(), phone: z.string(), email: z.string(), createdAt: z.string(), address: addressSchema.optional() }).passthrough();
const vehicleBackupSchema = z.object({ id: z.string(), clientId: z.string(), make: z.string(), model: z.string(), year: z.number().int(), vin: z.string(), licensePlate: z.string(), createdAt: z.string() }).passthrough();
const appointmentBackupSchema = z.object({ id: z.string(), clientId: z.string(), vehicleId: z.string(), date: z.string(), startTime: z.string(), endTime: z.string(), serviceType: z.string(), description: z.string(), address: z.string(), status: z.string(), createdAt: z.string(), updatedAt: z.string() }).passthrough();
function readDependency(key: string, schema: z.ZodType) {
  const raw = localStorage.getItem(key);
  return raw ? z.array(schema).parse(JSON.parse(raw)) as { id: string }[] : [];
}

export function exportInventoryBackup(): string {
  const inventory = getInventory();
  inventory.interventions = mergedInterventions(inventory);
  return JSON.stringify({ version: 1, products: getProducts(), categories: getProductCategories(), suppliers: getSuppliers(), inventory, dependencies: { clients: readDependency('garagetech.clients', clientBackupSchema), vehicles: readDependency('garagetech.vehicles', vehicleBackupSchema), appointments: readDependency('garagetech.appointments', appointmentBackupSchema) } }, null, 2);
}
function merge<T extends { id: string }>(old: T[], incoming: T[]): T[] {
  const result = [...old];
  for (const item of incoming) {
    const exists = old.find(i => i.id === item.id);
    if (exists && JSON.stringify(exists) !== JSON.stringify(item)) throw new Error('backupConflict');
    if (!exists) result.push(item);
  }
  return result;
}

export function importInventoryBackup(text: string, confirmed: boolean) {
  if (!confirmed) throw new Error('confirmationRequired');
  const parsed = z.object({ version: z.literal(1), products: z.array(productSchema), categories: z.array(categorySchema), suppliers: z.array(supplierSchema), inventory: z.unknown(), dependencies: z.object({ clients: z.array(clientBackupSchema), vehicles: z.array(vehicleBackupSchema), appointments: z.array(appointmentBackupSchema) }).optional() }).safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error('backupInvalid');
  const data = parsed.data;
  const incoming = validateInventory(data.inventory);
  const state = getInventory();
  const products = localStorage.getItem(PRODUCTS_KEY) ? merge(getProducts(), data.products) : data.products;
  const categories = localStorage.getItem(PRODUCT_CATEGORIES_KEY) ? merge(getProductCategories(), data.categories) : data.categories;
  const suppliers = localStorage.getItem(SUPPLIERS_KEY) ? merge(getSuppliers(), data.suppliers) : data.suppliers;
  for (const rows of [products, categories, suppliers]) if (new Set(rows.map(r => r.id)).size !== rows.length) throw new Error('duplicate');
  if (new Set(products.map(p => p.sku.toUpperCase())).size !== products.length) throw new Error('skuDuplicate');
  const inventory = localStorage.getItem(INVENTORY_KEY) ? { ...state, locations: merge(state.locations, incoming.locations), movements: merge(state.movements, incoming.movements), orders: merge(state.orders, incoming.orders), receipts: merge(state.receipts, incoming.receipts), returns: merge(state.returns, incoming.returns), interventions: merge(mergedInterventions(state), incoming.interventions) } : incoming;
  validateInventory(inventory);
  for (const p of products) if (!categories.some(c => c.id === p.categoryId) || p.subcategoryId && !categories.some(c => c.id === p.subcategoryId && c.parentId === p.categoryId) || p.primarySupplierId && !suppliers.some(s => s.id === p.primarySupplierId)) throw new Error('backupInvalid');
  for (const o of inventory.orders) if (!suppliers.some(s => s.id === o.supplierId) || o.lines.some(l => !products.some(p => p.id === l.productId))) throw new Error('backupInvalid');
  for (const m of inventory.movements) if (!products.some(p => p.id === m.productId) || !inventory.locations.some(l => l.id === m.locationId)) throw new Error('backupInvalid');
  for (const r of inventory.receipts) if (!inventory.orders.some(o => o.id === r.purchaseId && r.lines.every(l => o.lines.some(ol => ol.id === l.lineId)))) throw new Error('backupInvalid');
  for (const p of products) for (const l of inventory.locations) {
    const s = stockFor(p.id, inventory, l.id);
    if (s.physicalUnits < 0 || s.availableUnits < 0 || s.valueCents < 0 || s.reservedUnits < 0) throw new Error('backupInvalid');
  }
  const dependencies = [['garagetech.clients', clientBackupSchema, data.dependencies?.clients ?? []], ['garagetech.vehicles', vehicleBackupSchema, data.dependencies?.vehicles ?? []], ['garagetech.appointments', appointmentBackupSchema, data.dependencies?.appointments ?? []]] as const;
  const mergedDependencies = dependencies.map(([key, schema, rows]) => [key, merge(readDependency(key, schema), rows)] as const);
  for (const [, rows] of mergedDependencies) if (new Set(rows.map(r => r.id)).size !== rows.length) throw new Error('duplicate');
  const clients = mergedDependencies[0][1];
  const vehicles = mergedDependencies[1][1] as { id: string; clientId?: string }[];
  for (const vehicle of vehicles) if (!clients.some(c => c.id === vehicle.clientId)) throw new Error('backupInvalid');
  const appointments = mergedDependencies[2][1] as { id: string; clientId?: string; vehicleId?: string }[];
  for (const appointment of appointments) if (!clients.some(c => c.id === appointment.clientId) || !vehicles.some(v => v.id === appointment.vehicleId && v.clientId === appointment.clientId)) throw new Error('backupInvalid');
  for (const record of inventory.returns) if (!inventory.receipts.some(r => r.id === record.receiptId) || !products.some(p => p.id === record.productId) || !inventory.locations.some(l => l.id === record.locationId)) throw new Error('backupInvalid');
  for (const job of inventory.interventions) if (job.parts.some(p => p.productId && !products.some(product => product.id === p.productId)) || job.appointmentId && !appointments.some(a => a.id === job.appointmentId)) throw new Error('backupInvalid');
  for (const job of inventory.interventions) if (!clients.some(c => c.id === job.clientId) || !vehicles.some(v => v.id === job.vehicleId && v.clientId === job.clientId)) throw new Error('backupInvalid');
  const values = new Map([[PRODUCTS_KEY, JSON.stringify({ version: 1, records: products })], [PRODUCT_CATEGORIES_KEY, JSON.stringify({ version: 1, records: categories })], [SUPPLIERS_KEY, JSON.stringify({ version: 1, records: suppliers })], [INVENTORY_KEY, JSON.stringify(inventory)]]);
  for (const [key, rows] of mergedDependencies) if (rows.length || localStorage.getItem(key) !== null) values.set(key, JSON.stringify(rows));
  const previous = new Map([...values.keys()].map(key => [key, localStorage.getItem(key)]));
  try {
    for (const [key, value] of values) localStorage.setItem(key, value);
  }
  catch (cause) {
    for (const key of values.keys()) localStorage.removeItem(key);
    for (const [key, value] of previous) if (value !== null) localStorage.setItem(key, value);
    throw new Error('commerceStorage', { cause });
  }
}
