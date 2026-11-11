import { z } from 'zod';
import { appliedPricingSchema } from '../settings/settings.storage';
import { addressSchema } from '../addresses/address.utils';
import type { InventoryState } from './inventory.types';
import type { Intervention } from '../service/service.types';
export const INVENTORY_KEY = 'garagetech.inventory.v1';
const natural = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const signed = z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
const id = z.uuid(); const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(value => new Date(value).toISOString().slice(0, 10) === value);
export const interventionRecordSchema = z.object({
  id: z.string().min(1), clientId: z.string(), vehicleId: z.string(), status: z.enum(['planned', 'inProgress', 'completed', 'cancelled']),
  appointmentId: z.string(), startDate: z.string(), endDate: z.string(), description: z.string(), diagnosis: z.string(), notes: z.string(),
  laborHours: z.number().finite().nonnegative(), hourlyRate: z.number().finite().nonnegative(), createdAt: z.string(), updatedAt: z.string(),
  address: z.string().optional(), addressDetails: addressSchema.optional(), serviceId: z.string().optional(), pricing: appliedPricingSchema.optional(), actualMinutes: natural.optional(),
  parts: z.array(z.object({
    id: z.string(), name: z.string(), quantity: z.number().finite().nonnegative(), unitPrice: z.number().finite().nonnegative(),
    productId: z.uuid().optional(), productSku: z.string().optional(), appliedCostCents: natural.optional(), consumedCostCents: natural.optional(), priceReason: z.string().optional(), discountCents: natural.optional(),
  }).passthrough()),
}).passthrough();
export const inventorySchema = z.object({
  version: z.literal(1),
  locations: z.array(z.object({ id, name: z.string().trim().min(1), active: z.boolean() })),
  movements: z.array(z.object({
    id, timestamp: z.iso.datetime(), productId: id, locationId: id,
    type: z.enum(['receipt', 'consumption', 'customerReturn', 'supplierReturn', 'positiveAdjustment', 'negativeAdjustment', 'correction', 'reservation', 'release', 'transferOut', 'transferIn']),
    quantityUnits: natural.positive(), physicalDeltaUnits: signed, reservedDeltaUnits: signed, valueDeltaCents: signed,
    documentId: z.string().min(1), reason: z.string(), actor: z.string(), interventionId: z.string(), lineId: z.string(),
  })),
  orders: z.array(z.object({
    id, number: z.string().min(1), supplierId: id, date, expectedDate: z.union([z.literal(''), date]),
    lines: z.array(z.object({ id, productId: id, quantityUnits: natural.positive(), unitPriceCents: natural, discountCents: natural })).min(1),
    shippingCents: natural, taxesCents: natural, notes: z.string(), status: z.enum(['draft', 'ordered', 'partiallyReceived', 'received', 'cancelled']),
    acquisitionAllocation: z.enum(['value', 'quantity']), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
  })),
  receipts: z.array(z.object({
    id, reference: z.string().min(1), purchaseId: id, date, locationId: id,
    lines: z.array(z.object({ lineId: id, quantityUnits: natural.positive(), unitCostCents: natural, allocatedShippingCents: natural })).min(1),
  })),
  returns: z.array(z.object({ id, number: z.string().min(1), receiptId: id, productId: id, quantityUnits: natural.positive(), reason: z.string().trim().min(1), status: z.enum(['draft', 'sent', 'credited']), creditCents: natural, locationId: id })),
  interventions: z.array(interventionRecordSchema),
});
export function defaultInventory(): InventoryState {
  return {
    version: 1, orders: [], receipts: [], returns: [], movements: [], interventions: [], locations: [
      { id: 'e2214080-3874-4a0d-95dc-811aa971f75c', name: 'Garage', active: true },
    ]
  };
}

export function validateInventory(data: unknown): InventoryState {
  const parsed = inventorySchema.safeParse(data);
  if (!parsed.success) throw new Error('commerceStorage');
  const state = parsed.data as InventoryState;
  for (const values of [state.locations, state.movements, state.orders, state.receipts, state.returns, state.interventions]) if (new Set(values.map(v => v.id)).size !== values.length) throw new Error('duplicate');
  if (new Set(state.receipts.map(r => r.reference.toUpperCase())).size !== state.receipts.length || new Set(state.orders.map(o => o.number)).size !== state.orders.length || new Set(state.returns.map(r => r.number)).size !== state.returns.length) throw new Error('duplicate');
  for (const order of state.orders) if (new Set(order.lines.map(line => line.id)).size !== order.lines.length) throw new Error('duplicate');
  for (const job of state.interventions) if (new Set(job.parts.map(p => p.id)).size !== job.parts.length) throw new Error('duplicate');
  for (const m of state.movements) {
    const positive = ['receipt', 'customerReturn', 'positiveAdjustment', 'transferIn'].includes(m.type);
    const negative = ['supplierReturn', 'negativeAdjustment', 'transferOut'].includes(m.type);
    if (positive && (m.physicalDeltaUnits !== m.quantityUnits || m.reservedDeltaUnits !== 0 || m.valueDeltaCents < 0)
      || negative && (m.physicalDeltaUnits !== -m.quantityUnits || m.reservedDeltaUnits !== 0 || m.valueDeltaCents > 0)
      || m.type === 'reservation' && (m.physicalDeltaUnits !== 0 || m.reservedDeltaUnits !== m.quantityUnits || m.valueDeltaCents !== 0)
      || m.type === 'release' && (m.physicalDeltaUnits !== 0 || m.reservedDeltaUnits !== -m.quantityUnits || m.valueDeltaCents !== 0)
      || m.type === 'consumption' && (m.physicalDeltaUnits !== -m.quantityUnits || m.reservedDeltaUnits > 0 || m.reservedDeltaUnits < -m.quantityUnits || m.valueDeltaCents > 0)
      || m.type === 'correction' && (Math.abs(m.physicalDeltaUnits) !== m.quantityUnits || m.reservedDeltaUnits !== 0 || Math.sign(m.valueDeltaCents) && Math.sign(m.valueDeltaCents) !== Math.sign(m.physicalDeltaUnits))) throw new Error('stockInvalid');
    if (!state.locations.some(l => l.id === m.locationId)) throw new Error('stockInvalid');
  }
  const balances = new Map<string, { physical: bigint; reserved: bigint; value: bigint }>();
  for (const m of state.movements) {
    const key = `${m.productId}|${m.locationId}`;
    const b = balances.get(key) ?? { physical: 0n, reserved: 0n, value: 0n };
    b.physical += BigInt(m.physicalDeltaUnits);
    b.reserved += BigInt(m.reservedDeltaUnits);
    b.value += BigInt(m.valueDeltaCents);
    balances.set(key, b);
  }
  for (const b of balances.values()) if (b.physical < 0n || b.reserved < 0n || b.value < 0n || b.physical < b.reserved || [b.physical, b.reserved, b.value].some(v => v > BigInt(Number.MAX_SAFE_INTEGER))) throw new Error('stockInvalid');
  for (const order of state.orders) {
    let total = BigInt(order.shippingCents) + BigInt(order.taxesCents);
    for (const line of order.lines) {
      const gross = (2n * BigInt(line.quantityUnits) * BigInt(line.unitPriceCents) + 1000n) / 2000n;
      const net = gross - BigInt(line.discountCents);
      if (net < 0n) throw new Error('purchaseInvalid');
      total += net;
    }
    if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('amountInvalid');
  }
  if ([...balances.values()].reduce((sum,b)=>sum+b.value,0n)>BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('amountInvalid');
  const transfers = new Map<string, typeof state.movements>();
  for (const m of state.movements.filter(m => m.type === 'transferIn' || m.type === 'transferOut')) transfers.set(m.documentId, [...(transfers.get(m.documentId) ?? []), m]);
  for (const pair of transfers.values()) if (pair.length !== 2 || pair[0].productId !== pair[1].productId || pair[0].locationId === pair[1].locationId || pair[0].physicalDeltaUnits + pair[1].physicalDeltaUnits !== 0 || pair[0].valueDeltaCents + pair[1].valueDeltaCents !== 0) throw new Error('stockInvalid');
  for (const order of state.orders) for (const line of order.lines) {
    const received = state.receipts.filter(r => r.purchaseId === order.id).flatMap(r => r.lines.filter(l => l.lineId === line.id)).reduce((sum, l) => sum + BigInt(l.quantityUnits), 0n);
    if (received > BigInt(line.quantityUnits)) throw new Error('overReceipt');
  }
  for(const order of state.orders){
    const quantities=order.lines.map(line=>state.receipts.filter(r=>r.purchaseId===order.id).flatMap(r=>r.lines.filter(l=>l.lineId===line.id)).reduce((sum,l)=>sum+l.quantityUnits,0));
    const any=quantities.some(q=>q>0);const all=order.lines.every((line,index)=>quantities[index]===line.quantityUnits);
    if((order.status==='draft'||order.status==='ordered')&&any||order.status==='partiallyReceived'&&(!any||all)||order.status==='received'&&!all)throw new Error('purchaseInvalid');
  }
  for(const receipt of state.receipts)if(new Set(receipt.lines.map(l=>l.lineId)).size!==receipt.lines.length)throw new Error('duplicate');
  return state;
}

export function getInventory(): InventoryState {
  try {
    const raw = localStorage.getItem(INVENTORY_KEY);
    if (!raw) return defaultInventory();
    const data: unknown = JSON.parse(raw);
    const migrated = data && typeof data === 'object' && 'version' in data && data.version === 0 ? { ...data, version: 1 } : data;
    return validateInventory(migrated);
  } catch (cause) {
    throw new Error('commerceStorage', { cause });
  }
}

export function commitInventory(state: InventoryState): void {
  validateInventory(state);
  try {
    localStorage.setItem(INVENTORY_KEY, JSON.stringify(state));
  }
  catch (cause) {
    throw new Error('commerceStorage', { cause });
  }
}

export function mergedInterventions(state = getInventory()): Intervention[] {
  const raw = localStorage.getItem('garagetech.interventions');
  const legacy = raw ? z.array(interventionRecordSchema).parse(JSON.parse(raw)) as Intervention[] : [];
  const overrides = new Map(state.interventions.map(i => [i.id, i]));
  return [...legacy.filter(i => !overrides.has(i.id)), ...state.interventions];
}
