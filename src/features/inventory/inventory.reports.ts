import { getProducts } from '../products/product.storage';
import { getSuppliers } from '../suppliers/supplier.storage';
import { getInventory } from './inventory.storage';
import { stockFor } from './inventory.service';
import { quantityCost } from './inventory.math';
import { sumCents } from '../settings/money';
export function inventoryAlerts(today = new Date().toLocaleDateString('en-CA')) {
  const state = getInventory();
  const alerts: { type: 'outOfStock' | 'belowMinimum' | 'insufficientReservation' | 'overdue'; reference: string; productId: string }[] = [];
  for (const p of getProducts().filter(p => p.active && p.kind !== 'nonStocked')) {
    const s = stockFor(p.id, state);
    if (s.availableUnits === 0) alerts.push({ type: 'outOfStock', reference: p.sku, productId: p.id });
    else if (s.availableUnits < p.minimumQuantity * 1000) alerts.push({ type: 'belowMinimum', reference: p.sku, productId: p.id });
    if (s.reservedUnits > s.physicalUnits) alerts.push({ type: 'insufficientReservation', reference: p.sku, productId: p.id });
  }
  for (const o of state.orders.filter(o => ['ordered', 'partiallyReceived'].includes(o.status) && o.expectedDate && o.expectedDate < today)) alerts.push({ type: 'overdue', reference: o.number, productId: '' });
  return alerts;
}

export type ReportName = 'valuation' | 'outOfStock' | 'belowMinimum' | 'movements' | 'supplierPurchases' | 'interventionConsumption' | 'mostUsed' | 'noMovement' | 'counts';
export function inventoryReport(name: ReportName, filters: { from: string; to: string; categoryId: string; supplierId: string }) {
  const state = getInventory();
  const suppliers = getSuppliers();
  const products = getProducts().filter(p => (!filters.categoryId || p.categoryId === filters.categoryId || p.subcategoryId === filters.categoryId) && (!filters.supplierId || p.primarySupplierId === filters.supplierId));
  const productIds = new Set(products.map(p => p.id));
  const dateMatch = (date: string) => (!filters.from || date.slice(0, 10) >= filters.from) && (!filters.to || date.slice(0, 10) <= filters.to);
  const events = state.movements.filter(m => productIds.has(m.productId) && dateMatch(m.timestamp));
  if (name === 'supplierPurchases') return state.receipts.filter(receipt => dateMatch(receipt.date)).flatMap(receipt => {
    const order = state.orders.find(o => o.id === receipt.purchaseId);
    if (!order || filters.supplierId && order.supplierId !== filters.supplierId) return [];
    const lines = receipt.lines.filter(line => order.lines.some(ol => ol.id === line.lineId && (!filters.categoryId || productIds.has(ol.productId))));
    return lines.length ? [{ reference: receipt.reference, name: suppliers.find(s => s.id === order.supplierId)?.tradeName ?? order.supplierId, date: receipt.date, quantity: lines.reduce((sum, l) => sum + l.quantityUnits, 0) / 1000, amountCents: sumCents(lines.map(l => sumCents([quantityCost(l.quantityUnits, l.unitCostCents), l.allocatedShippingCents]))) }] : [];
  });
  if (['movements', 'interventionConsumption', 'counts'].includes(name)) return events.filter(m => name === 'movements' || name === 'counts' && m.type === 'correction' || name === 'interventionConsumption' && ['consumption', 'customerReturn'].includes(m.type)).map(m => ({ reference: m.documentId, name: products.find(p => p.id === m.productId)?.name ?? m.productId, date: m.timestamp, quantity: m.physicalDeltaUnits / 1000, amountCents: m.valueDeltaCents, type: m.type }));
  return products.filter(p => {
    const s = stockFor(p.id, state);
    return name === 'outOfStock' ? p.kind !== 'nonStocked' && s.availableUnits === 0 : name === 'belowMinimum' ? p.kind !== 'nonStocked' && s.availableUnits < p.minimumQuantity * 1000 : name === 'noMovement' ? !events.some(m => m.productId === p.id) : true;
  }).map(p => ({ reference: p.sku, name: p.name, date: '', quantity: name === 'mostUsed' ? events.filter(m => m.productId === p.id && m.type === 'consumption').reduce((sum, m) => sum + m.quantityUnits, 0) / 1000 : stockFor(p.id, state).physicalUnits / 1000, amountCents: stockFor(p.id, state).valueCents })).sort((a, b) => name === 'mostUsed' ? b.quantity - a.quantity : 0);
}

export function csvExport(rows: Record<string, unknown>[]): string {
  const keys = [...new Set(rows.flatMap(row => Object.keys(row)))];
  const cell = (value: unknown) => {
    let text = String(value ?? '');
    if (/^[=+@-]/.test(text) && typeof value !== 'number') text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
  };
  return '\uFEFF' + [keys.map(cell).join(','), ...rows.map(row => keys.map(key => cell(row[key])).join(','))].join('\r\n');
}

export function downloadFile(name: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
