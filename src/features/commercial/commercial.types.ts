import type { Client } from '../clients/client.types';
import type { Vehicle } from '../vehicles/vehicle.types';
import type { GarageSettings } from '../settings/settings.types';
export const documentKinds = ['estimate', 'workOrder', 'invoice'] as const;
export type DocumentKind = typeof documentKinds[number];
export const lineKinds = ['labor', 'part', 'product', 'service', 'travel', 'fee', 'discount'] as const;
export type LineKind = typeof lineKinds[number];
export interface CommercialLine {
  id: string; type: LineKind; description: string; quantity: number; unit: string;
  unitPriceCents: number; discountCents: number; gst: boolean; qst: boolean;
  taxReason: string; productId: string; serviceId: string; costCents: number;
}
export type EstimateLine = CommercialLine;
export type WorkOrderLine = CommercialLine;
export type InvoiceLine = CommercialLine;
export const statuses = {
  estimate: ['draft', 'sent', 'pendingApproval', 'approved', 'refused', 'expired', 'cancelled'],
  workOrder: ['open', 'pendingAuthorization', 'waitingParts', 'inProgress', 'suspended', 'completed', 'invoiced', 'cancelled'],
  invoice: ['draft', 'issued', 'cancelled', 'credited'],
} as const;
export const approvalMethods = ['person', 'phone', 'email', 'sms', 'electronic'] as const;
export interface EstimateApproval {
  id: string; timestamp: string; name: string; method: typeof approvalMethods[number];
  comment: string; proof: string; revision: number; snapshot: CommercialDocument;
}
export type WorkOrderAuthorization = EstimateApproval;
export interface EstimateRevision { revision: number; timestamp: string; snapshot: CommercialDocument; reason: string }
export interface DocumentTotals { lines: { id: string; netCents: number }[]; subtotalCents: number; discountCents: number; gstBaseCents: number; qstBaseCents: number; gstCents: number; qstCents: number; totalCents: number }
export interface CommercialDocument {
  creditTotals?: DocumentTotals;
  frozenTotals?: DocumentTotals;
  amendmentOf?: string;
  id: string; kind: DocumentKind; number: string; status: string; revision: number;
  clientId: string; vehicleId: string; appointmentId: string; interventionId: string; sourceId: string;
  date: string; dueDate: string; mileage: number | null; technician: string;
  problem: string; proposedWork: string; diagnosis: string; performedWork: string;
  actualMinutes: number; recommendations: string; terms: string; internalNotes: string;
  lines: CommercialLine[]; taxes: GarageSettings['taxes'];
  seller: GarageSettings['garage']; customer: Client; vehicle: Vehicle;
  approvals: EstimateApproval[]; revisions: EstimateRevision[];
  createdAt: string; updatedAt: string;
}
export type Estimate = CommercialDocument & { kind: 'estimate' };
export type WorkOrder = CommercialDocument & { kind: 'workOrder' };
export type Invoice = CommercialDocument & { kind: 'invoice' };
export type DocumentDraft = Pick<CommercialDocument, 'amendmentOf' | 'clientId' | 'vehicleId' | 'appointmentId' | 'interventionId' | 'date' | 'dueDate' | 'mileage' | 'technician' | 'problem' | 'proposedWork' | 'diagnosis' | 'performedWork' | 'actualMinutes' | 'recommendations' | 'terms' | 'internalNotes' | 'lines'>;
export const paymentMethods = ['cash', 'debit', 'credit', 'interac', 'bank', 'cheque', 'other'] as const;
export interface Payment {
  id: string; invoiceId: string; date: string; amountCents: number;
  method: typeof paymentMethods[number]; reference: string; notes: string; actor: string;
}
export interface Refund extends Omit<Payment, 'invoiceId'> { paymentId: string; reason: string; creditNoteId: string }
export interface CreditNote {
  id: string; number: string; invoiceId: string; date: string; reason: string;
  lines: CommercialLine[]; taxes: GarageSettings['taxes']; totalCents: number; totals: DocumentTotals;
}
export interface DocumentSequence { kind: DocumentKind | 'creditNote'; year: number; value: number }
export interface DocumentAuditEvent { id: string; documentId: string; timestamp: string; action: string; detail: string }
export interface CommercialState {
  version: 1; documents: CommercialDocument[]; payments: Payment[]; refunds: Refund[];
  creditNotes: CreditNote[]; sequences: DocumentSequence[]; audit: DocumentAuditEvent[];
  prefixes: Record<DocumentKind | 'creditNote', string>;
}
