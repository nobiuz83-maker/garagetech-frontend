import { getInventory, commitInventory } from '../inventory/inventory.storage';
import { movement, stockFor } from '../inventory/inventory.service';
import { units, proportionalValue } from '../inventory/inventory.math';
import { commercialRepository } from './commercial.repository';
import type { InventoryState } from '../inventory/inventory.types';
export function workOrderReservedUnits(state: InventoryState, id: string, lineId: string) {
  return state.movements.filter(m => m.documentId === id && !m.interventionId && m.lineId === lineId).reduce((n, m) => n + m.reservedDeltaUnits, 0);
}
export function workOrderConsumedUnits(state: InventoryState, id: string, lineId: string) {
  return -state.movements.filter(m => m.documentId === id && !m.interventionId && m.lineId === lineId && ['consumption', 'customerReturn'].includes(m.type)).reduce((n, m) => n + m.physicalDeltaUnits, 0);
}
export function workOrderStock(id: string, lineId: string, action: 'reserve' | 'consume' | 'release' | 'return', locationId: string) {
  const d = commercialRepository.read().documents.find(d => d.id === id && d.kind === 'workOrder');

  const line = d?.lines.find(l => l.id === lineId);

  if (!d || !line?.productId || d.interventionId) throw new Error('useInterventionStock');

  if (['reserve', 'consume'].includes(action) && (!d.approvals.some(a => a.revision === d.revision) || ['completed', 'invoiced', 'cancelled'].includes(d.status))) throw new Error('approvalRequired');

  const s = getInventory(), qty = units(line.quantity), reserved = workOrderReservedUnits(s, id, lineId), consumed = workOrderConsumedUnits(s, id, lineId);

  const old = s.movements.find(m => m.documentId === id && !m.interventionId && m.lineId === lineId);

  if (old && old.locationId !== locationId) throw new Error('stockInvalid');

  const balance = stockFor(line.productId, s, locationId);

  const base = { productId: line.productId, locationId, documentId: id, interventionId: '', lineId, actor: '', reason: action };

  if (action === 'reserve') {
    if (reserved || consumed) throw new Error('alreadyProcessed');

    movement(s, { ...base, type: 'reservation', quantityUnits: qty, physicalDeltaUnits: 0, reservedDeltaUnits: qty, valueDeltaCents: 0 });
  } else if (action === 'consume') {
    if (consumed) throw new Error('alreadyProcessed');

    const value = qty === balance.physicalUnits ? balance.valueCents : proportionalValue(balance.valueCents, balance.physicalUnits, qty);

    movement(s, { ...base, type: 'consumption', quantityUnits: qty, physicalDeltaUnits: -qty, reservedDeltaUnits: -reserved, valueDeltaCents: -value });
  } else if (action === 'release') {
    if (!reserved) throw new Error('alreadyProcessed');

    movement(s, { ...base, type: 'release', quantityUnits: reserved, physicalDeltaUnits: 0, reservedDeltaUnits: -reserved, valueDeltaCents: 0 });
  } else {
    if (!consumed) throw new Error('alreadyProcessed');

    const value = -s.movements.filter(m => m.documentId === id && !m.interventionId && m.lineId === lineId && ['consumption', 'customerReturn'].includes(m.type)).reduce((n, m) => n + m.valueDeltaCents, 0);

    movement(s, { ...base, type: 'customerReturn', quantityUnits: consumed, physicalDeltaUnits: consumed, reservedDeltaUnits: 0, valueDeltaCents: value });
  }

  commitInventory(s);
}
