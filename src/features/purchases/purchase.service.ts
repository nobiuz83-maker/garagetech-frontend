import { getInventory, commitInventory } from '../inventory/inventory.storage';
import { movement, stockFor } from '../inventory/inventory.service';
import { allocate, quantityCost, units, proportionalValue } from '../inventory/inventory.math';
import type { PurchaseOrder, PurchaseReceipt, SupplierReturn } from '../inventory/inventory.types';
import { getSuppliers } from '../suppliers/supplier.storage';
import { getProducts } from '../products/product.storage';
import { sumCents } from '../settings/money';
export function purchaseTotals(order: Pick<PurchaseOrder, 'lines' | 'shippingCents' | 'taxesCents'>) {
  const subtotalCents = sumCents(order.lines.map(line => {
    const total = quantityCost(line.quantityUnits, line.unitPriceCents) - line.discountCents;
    if (total < 0) throw new Error('purchaseInvalid');
    return total;
  }));
  return { subtotalCents, totalCents: sumCents([subtotalCents, order.shippingCents, order.taxesCents]) };
}

export function savePurchase(input: Omit<PurchaseOrder, 'id' | 'number' | 'createdAt' | 'updatedAt'>, id?: string): PurchaseOrder {
  const state = getInventory();
  const existing = state.orders.find(o => o.id === id);
  if (id && !existing || existing && existing.status !== 'draft') throw new Error('purchaseLocked');
  const supplier = getSuppliers().find(s => s.id === input.supplierId);
  if (!supplier || !supplier.active && existing?.supplierId !== supplier.id || !['draft', 'ordered'].includes(input.status)) throw new Error('purchaseInvalid');
  if (input.expectedDate && input.expectedDate < input.date) throw new Error('purchaseInvalid');
  for (const line of input.lines) if (!getProducts().some(p => p.id === line.productId && p.active)) throw new Error('productMissing');
  purchaseTotals(input);
  const year = input.date.slice(0, 4);
  let sequence = 1;
  while (state.orders.some(o => o.number === `PO-${year}-${String(sequence).padStart(6, '0')}`)) sequence++;
  const now = new Date().toISOString();
  const order = { ...input, id: id ?? crypto.randomUUID(), number: existing?.number ?? `PO-${year}-${String(sequence).padStart(6, '0')}`, createdAt: existing?.createdAt ?? now, updatedAt: now };
  state.orders = id ? state.orders.map(o => o.id === id ? order : o) : [...state.orders, order];
  commitInventory(state);
  return order;
}

export function cancelPurchase(id: string) {
  const state = getInventory();
  const order = state.orders.find(o => o.id === id);
  if (!order || order.status === 'received' || order.status === 'cancelled') throw new Error('purchaseLocked');
  order.status = 'cancelled';
  order.updatedAt = new Date().toISOString();
  commitInventory(state);
}

export function receivePurchase(input: Omit<PurchaseReceipt, 'id' | 'lines'> & { lines: Omit<PurchaseReceipt['lines'][number], 'allocatedShippingCents'>[] }): PurchaseReceipt {
  const state = getInventory();
  const order = state.orders.find(o => o.id === input.purchaseId);
  if (!order || !['ordered', 'partiallyReceived'].includes(order.status)) throw new Error('purchaseLocked');
  if (!input.reference.trim() || state.receipts.some(r => r.reference.toUpperCase() === input.reference.trim().toUpperCase())) throw new Error('alreadyProcessed');
  if (!state.locations.some(l => l.id === input.locationId && l.active) || !input.lines.length || new Set(input.lines.map(l => l.lineId)).size !== input.lines.length) throw new Error('purchaseInvalid');
  const weights = order.lines.map(line => order.acquisitionAllocation === 'quantity' ? line.quantityUnits : quantityCost(line.quantityUnits, line.unitPriceCents) - line.discountCents);
  const shippingByLine = allocate(order.shippingCents, weights.some(w => w > 0) ? weights : order.lines.map(l => l.quantityUnits));
  const lines = input.lines.map(line => {
    const index = order.lines.findIndex(l => l.id === line.lineId);
    const ordered = order.lines[index];
    if (!ordered || !Number.isSafeInteger(line.quantityUnits) || line.quantityUnits <= 0 || !Number.isSafeInteger(line.unitCostCents) || line.unitCostCents < 0) throw new Error('purchaseInvalid');
    const previous = state.receipts.filter(r => r.purchaseId === order.id).flatMap(r => r.lines.filter(l => l.lineId === line.lineId));
    const received = previous.reduce((sum, l) => sum + l.quantityUnits, 0);
    if (received + line.quantityUnits > ordered.quantityUnits) throw new Error('overReceipt');
    const allocatedBefore = previous.reduce((sum, l) => sum + l.allocatedShippingCents, 0);
    const cumulative = Number((BigInt(shippingByLine[index]) * BigInt(received + line.quantityUnits)) / BigInt(ordered.quantityUnits));
    return { ...line, allocatedShippingCents: cumulative - allocatedBefore };
  });
  const receipt: PurchaseReceipt = { ...input, reference: input.reference.trim(), id: crypto.randomUUID(), lines };
  for (const line of lines) {
    const ordered = order.lines.find(l => l.id === line.lineId)!;
    const product = getProducts().find(p => p.id === ordered.productId)!;
    if (product.kind !== 'nonStocked') movement(state, { productId: product.id, locationId: input.locationId, type: 'receipt', quantityUnits: line.quantityUnits, physicalDeltaUnits: line.quantityUnits, reservedDeltaUnits: 0, valueDeltaCents: sumCents([quantityCost(line.quantityUnits, line.unitCostCents), line.allocatedShippingCents]), documentId: receipt.id, reason: receipt.reference, actor: '', interventionId: '', lineId: '' });
  }
  state.receipts.push(receipt);
  order.status = order.lines.every(line => state.receipts.filter(r => r.purchaseId === order.id).flatMap(r => r.lines.filter(l => l.lineId === line.id)).reduce((sum, l) => sum + l.quantityUnits, 0) === line.quantityUnits) ? 'received' : 'partiallyReceived';
  order.updatedAt = new Date().toISOString();
  commitInventory(state);
  return receipt;
}

export function saveSupplierReturn(input: Omit<SupplierReturn, 'id' | 'quantityUnits'> & { quantity: number }, id?: string) {
  const state = getInventory();
  const receipt = state.receipts.find(r => r.id === input.receiptId);
  const order = state.orders.find(o => o.id === receipt?.purchaseId);
  const existing = state.returns.find(r => r.id === id);
  if (!receipt || !order || id && !existing || existing && existing.status !== 'draft' && !(existing.status === 'sent' && input.status === 'credited')) throw new Error('purchaseInvalid');
  const amount = units(input.quantity);
  if (!amount) throw new Error('quantityInvalid');
  if (existing && existing.status === 'sent' && (existing.productId !== input.productId || existing.quantityUnits !== amount || existing.locationId !== input.locationId || existing.receiptId !== input.receiptId || existing.number !== input.number)) throw new Error('purchaseLocked');
  if (state.returns.some(r => r.id !== id && r.number === input.number)) throw new Error('duplicate');
  const received = receipt.lines.filter(l => order.lines.find(o => o.id === l.lineId)?.productId === input.productId).reduce((sum, l) => sum + l.quantityUnits, 0);
  const returned = state.returns.filter(r => r.id !== id && r.receiptId === receipt.id && r.productId === input.productId && r.status !== 'draft').reduce((sum, r) => sum + r.quantityUnits, 0);
  if (returned + amount > received) throw new Error('overReceipt');
  const record: SupplierReturn = { id: id ?? crypto.randomUUID(), number: input.number, receiptId: input.receiptId, productId: input.productId, quantityUnits: amount, reason: input.reason, status: input.status, creditCents: input.creditCents, locationId: input.locationId };
  if (input.status !== 'draft' && (!existing || existing.status === 'draft')) {
    const product = getProducts().find(p => p.id === input.productId);
    if (!product) throw new Error('productMissing');
    if (product.kind !== 'nonStocked') {
      const balance = stockFor(input.productId, state, input.locationId);
      const value = amount === balance.physicalUnits ? balance.valueCents : Math.min(balance.valueCents, proportionalValue(balance.valueCents, balance.physicalUnits, amount));
      movement(state, { productId: input.productId, locationId: input.locationId, type: 'supplierReturn', quantityUnits: amount, physicalDeltaUnits: -amount, reservedDeltaUnits: 0, valueDeltaCents: -value, documentId: record.id, reason: input.reason, actor: '', interventionId: '', lineId: '' });
    }
  }
  state.returns = id ? state.returns.map(r => r.id === id ? record : r) : [...state.returns, record];
  commitInventory(state);
  return record;
}
