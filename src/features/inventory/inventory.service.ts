import { getProducts } from '../products/product.storage';
import { getInventory, commitInventory, mergedInterventions } from './inventory.storage';
import type { InventoryState, StockMovement, MovementType } from './inventory.types';
import { quantityCost, roundRatio, units, proportionalValue } from './inventory.math';
import type { Intervention } from '../service/service.types';
export function stockFor(productId: string, state = getInventory(), locationId?: string) {
  const events = state.movements.filter(m => m.productId === productId && (!locationId || m.locationId === locationId));
  const sum = (field: 'physicalDeltaUnits' | 'reservedDeltaUnits' | 'valueDeltaCents') => {
    const result = events.reduce((total, m) => total + BigInt(m[field]), 0n);
    const value = Number(result);
    if (!Number.isSafeInteger(value)) throw new Error('amountInvalid');
    return value;
  };
  const physicalUnits = sum('physicalDeltaUnits');
  const reservedUnits = sum('reservedDeltaUnits');
  const valueCents = sum('valueDeltaCents');
  const orderedUnits = state.orders.filter(o => ['ordered', 'partiallyReceived'].includes(o.status)).flatMap(o => o.lines.filter(l => l.productId === productId).map(line => line.quantityUnits - state.receipts.filter(r => r.purchaseId === o.id).flatMap(r => r.lines.filter(l => l.lineId === line.id)).reduce((sum, l) => sum + l.quantityUnits, 0))).reduce((sum, q) => sum + q, 0);
  return {
    physicalUnits, reservedUnits, availableUnits: physicalUnits - reservedUnits, orderedUnits, valueCents,
    averageCostCents: physicalUnits > 0 ? roundRatio(BigInt(valueCents) * 1000n, BigInt(physicalUnits)) : 0
  };
}

export function movement(state: InventoryState, input: Omit<StockMovement, 'id' | 'timestamp'>): StockMovement {
  const product = getProducts().find(p => p.id === input.productId);
  if (!product || product.kind === 'nonStocked' || !state.locations.some(l => l.id === input.locationId)) throw new Error('stockInvalid');
  const event = { ...input, id: crypto.randomUUID(), timestamp: new Date().toISOString() };
  state.movements.push(event);
  const balance = stockFor(input.productId, state, input.locationId);
  if (balance.physicalUnits < 0 || balance.reservedUnits < 0 || balance.availableUnits < 0 || balance.valueCents < 0) {
    state.movements.pop();
    throw new Error('insufficientStock');
  }
  return event;
}
function base(productId: string, locationId: string, type: MovementType, documentId: string, reason: string) {
  return { productId, locationId, type, documentId, reason, actor: '', interventionId: '', lineId: '', reservedDeltaUnits: 0 };
}

export function adjustStock(productId: string, locationId: string, targetQuantity: number, reason: string, confirmed: boolean, type: 'correction' | 'positiveAdjustment' | 'negativeAdjustment' = 'correction') {
  if (!confirmed || !reason.trim()) throw new Error('confirmationRequired');
  const state = getInventory();
  const old = stockFor(productId, state, locationId);
  const target = units(targetQuantity);
  const delta = target - old.physicalUnits;
  if (!delta) return;
  const product = getProducts().find(p => p.id === productId);
  if (!product) throw new Error('productMissing');
  const cost = stockFor(productId, state).averageCostCents || product.purchasePriceCents;
  const value = delta > 0 ? quantityCost(delta, cost) : target === 0 ? old.valueCents : Math.min(old.valueCents, proportionalValue(old.valueCents, old.physicalUnits, -delta));
  movement(state, { ...base(productId, locationId, type, crypto.randomUUID(), reason), quantityUnits: Math.abs(delta), physicalDeltaUnits: delta, valueDeltaCents: delta > 0 ? value : -value });
  commitInventory(state);
}

export function transferStock(productId: string, source: string, destination: string, quantity: number, reason: string) {
  if (source === destination || !reason.trim()) throw new Error('stockInvalid');
  const state = getInventory();
  if (!state.locations.some(l => l.id === destination && l.active)) throw new Error('stockInvalid');
  const amount = units(quantity);
  if (!amount) throw new Error('quantityInvalid');
  const old = stockFor(productId, state, source);
  const value = amount === old.physicalUnits ? old.valueCents : Math.min(old.valueCents, proportionalValue(old.valueCents, old.physicalUnits, amount));
  const reference = crypto.randomUUID();
  movement(state, { ...base(productId, source, 'transferOut', reference, reason), quantityUnits: amount, physicalDeltaUnits: -amount, valueDeltaCents: -value });
  movement(state, { ...base(productId, destination, 'transferIn', reference, reason), quantityUnits: amount, physicalDeltaUnits: amount, valueDeltaCents: value });
  commitInventory(state);
}

export function saveLocation(name: string, id?: string, active = true) {
  if (!name.trim()) throw new Error('stockInvalid');
  const state = getInventory();
  if (id && !state.locations.some(l => l.id === id)) throw new Error('stockInvalid');
  if (id && !active && state.movements.some(m => m.locationId === id && stockFor(m.productId, state, id).physicalUnits)) throw new Error('stockInvalid');
  if (state.locations.some(l => l.id !== id && l.name.trim().toLowerCase() === name.trim().toLowerCase())) throw new Error('duplicate');
  const location = { id: id ?? crypto.randomUUID(), name: name.trim(), active };
  state.locations = id ? state.locations.map(l => l.id === id ? location : l) : [...state.locations, location];
  commitInventory(state);
}

export function reservationUnits(state: InventoryState, interventionId: string, lineId: string) {
  return state.movements.filter(m => m.interventionId === interventionId && m.lineId === lineId).reduce((sum, m) => sum + m.reservedDeltaUnits, 0);
}

export function consumedUnits(state: InventoryState, interventionId: string, lineId: string) {
  return state.movements.filter(m => m.interventionId === interventionId && m.lineId === lineId).reduce((sum, m) => sum + (m.type === 'consumption' ? m.quantityUnits : m.type === 'customerReturn' ? -m.quantityUnits : 0), 0);
}

export function releaseReservations(state: InventoryState, interventionId: string) {
  const groups = new Map<string, StockMovement>();
  for (const m of state.movements.filter(m => m.interventionId === interventionId)) groups.set(`${m.lineId}|${m.locationId}`, m);
  for (const m of groups.values()) {
    const amount = state.movements.filter(e => e.interventionId === interventionId && e.lineId === m.lineId && e.locationId === m.locationId).reduce((sum, e) => sum + e.reservedDeltaUnits, 0);
    if (amount > 0) movement(state, { ...base(m.productId, m.locationId, 'release', interventionId, 'Cancellation'), interventionId, lineId: m.lineId, quantityUnits: amount, physicalDeltaUnits: 0, reservedDeltaUnits: -amount, valueDeltaCents: 0 });
  }
}

export function saveInventoryIntervention(record: Intervention) {
  const state = getInventory();
  const existing = mergedInterventions(state).find(i => i.id === record.id);
  if (existing?.status === 'completed' && JSON.stringify(existing.parts) !== JSON.stringify(record.parts)) throw new Error('stockLineLocked');
  if (existing) for (const old of existing.parts) {
    if (reservationUnits(state, record.id, old.id) || consumedUnits(state, record.id, old.id)) {
      const line = record.parts.find(p => p.id === old.id);
      if (!line || line.productId !== old.productId || line.quantity !== old.quantity || line.unitPrice !== old.unitPrice || line.appliedCostCents !== old.appliedCostCents || line.discountCents !== old.discountCents) throw new Error('stockLineLocked');
    }
  }
  if (record.status === 'cancelled') releaseReservations(state, record.id);
  if (record.status === 'completed' && state.movements.some(m => m.interventionId === record.id && reservationUnits(state, record.id, m.lineId) > 0)) throw new Error('stockLineLocked');
  state.interventions = [...state.interventions.filter(i => i.id !== record.id), record];
  commitInventory(state);
}

export function interventionStock(interventionId: string, lineId: string, action: 'reserve' | 'consume' | 'release' | 'return', locationId: string) {
  const state = getInventory();
  const intervention = mergedInterventions(state).find(i => i.id === interventionId);
  const line = intervention?.parts.find(p => p.id === lineId);
  if (!intervention || !line?.productId) throw new Error('stockInvalid');
  if (['reserve', 'consume'].includes(action) && ['completed', 'cancelled'].includes(intervention.status)) throw new Error('stockInvalid');
  const product = getProducts().find(p => p.id === line.productId);
  if (!product || product.kind === 'nonStocked') throw new Error('stockInvalid');
  const amount = units(line.quantity);
  if (!amount) throw new Error('quantityInvalid');
  const reserved = reservationUnits(state, interventionId, lineId);
  const consumed = consumedUnits(state, interventionId, lineId);
  const priorLocation = state.movements.find(m => m.interventionId === interventionId && m.lineId === lineId && ['reservation', 'consumption'].includes(m.type))?.locationId;
  if (priorLocation && priorLocation !== locationId) throw new Error('stockInvalid');
  const cost = line.appliedCostCents ?? stockFor(product.id, state).averageCostCents;
  line.appliedCostCents = cost;
  line.productSku = product.sku;
  const common = { ...base(product.id, locationId, 'reservation', interventionId, ''), interventionId, lineId };
  if (action === 'reserve') {
    if (reserved || consumed) throw new Error('alreadyProcessed');
    movement(state, { ...common, quantityUnits: amount, physicalDeltaUnits: 0, reservedDeltaUnits: amount, valueDeltaCents: 0 });
  } else if (action === 'release') {
    if (!reserved) throw new Error('alreadyProcessed');
    movement(state, { ...common, type: 'release', quantityUnits: reserved, physicalDeltaUnits: 0, reservedDeltaUnits: -reserved, valueDeltaCents: 0 });
  } else if (action === 'consume') {
    if (consumed) throw new Error('alreadyProcessed');
    const balance = stockFor(product.id, state, locationId);
    const value = amount === balance.physicalUnits ? balance.valueCents : Math.min(balance.valueCents, proportionalValue(balance.valueCents, balance.physicalUnits, amount));
    movement(state, { ...common, type: 'consumption', quantityUnits: amount, physicalDeltaUnits: -amount, reservedDeltaUnits: -reserved, valueDeltaCents: -value });
    line.appliedCostCents = amount ? roundRatio(BigInt(value) * 1000n, BigInt(amount)) : cost;
    line.consumedCostCents = value;
  } else {
    if (!consumed) throw new Error('alreadyProcessed');
    const value = line.consumedCostCents ?? quantityCost(consumed, cost);
    movement(state, { ...common, type: 'customerReturn', quantityUnits: consumed, physicalDeltaUnits: consumed, reservedDeltaUnits: 0, valueDeltaCents: value });
  }
  state.interventions = [...state.interventions.filter(i => i.id !== intervention.id), intervention];
  commitInventory(state);
}

export function adjustBy(productId: string, locationId: string, quantity: number, type: 'positiveAdjustment' | 'negativeAdjustment', reason: string) {
  const current = stockFor(productId, getInventory(), locationId).physicalUnits;
  const delta = units(quantity);
  if (!delta) throw new Error('quantityInvalid');
  const target = current + (type === 'positiveAdjustment' ? delta : -delta);
  if (target < 0) throw new Error('insufficientStock');
  adjustStock(productId, locationId, target / 1000, reason, true, type);
}
