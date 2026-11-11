import type { Intervention } from '../service/service.types';
export interface StockLocation { id: string; name: string; active: boolean }

export type MovementType = 'receipt' | 'consumption' | 'customerReturn' | 'supplierReturn' | 'positiveAdjustment' | 'negativeAdjustment' | 'correction' | 'reservation' | 'release' | 'transferOut' | 'transferIn';
export interface StockMovement {
  id: string; timestamp: string; productId: string; locationId: string; type: MovementType;
  quantityUnits: number; physicalDeltaUnits: number; reservedDeltaUnits: number; valueDeltaCents: number;
  documentId: string; reason: string; actor: string; interventionId: string; lineId: string;
}

export interface PurchaseLine { id: string; productId: string; quantityUnits: number; unitPriceCents: number; discountCents: number }

export type PurchaseStatus = 'draft' | 'ordered' | 'partiallyReceived' | 'received' | 'cancelled';
export interface PurchaseOrder {
  id: string; number: string; supplierId: string; date: string; expectedDate: string; lines: PurchaseLine[];
  shippingCents: number; taxesCents: number; notes: string; status: PurchaseStatus;
  acquisitionAllocation: 'value' | 'quantity'; createdAt: string; updatedAt: string;
}

export interface PurchaseReceipt {
  id: string; reference: string; purchaseId: string; date: string; locationId: string;
  lines: { lineId: string; quantityUnits: number; unitCostCents: number; allocatedShippingCents: number }[];
}

export interface SupplierReturn {
  id: string; number: string; receiptId: string; productId: string; quantityUnits: number;
  reason: string; status: 'draft' | 'sent' | 'credited'; creditCents: number; locationId: string;
}

export interface InventoryState {
  version: 1; orders: PurchaseOrder[]; receipts: PurchaseReceipt[]; returns: SupplierReturn[];
  movements: StockMovement[]; locations: StockLocation[];
  interventions: Intervention[];
}
