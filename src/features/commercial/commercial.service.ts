import { getInventory } from '../inventory/inventory.storage';
import { workOrderReservedUnits } from './commercial.stock';
import { getClients } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { getAppointments, getInterventions, calculateCosts } from '../service/service.storage';
import { getSettings } from '../settings/settings.storage';
import { toCents, dollarLineCents } from '../settings/money';
import { draftSchema } from './commercial.schema';
import { commercialRepository, invoiceBalance } from './commercial.repository';
import type { CommercialRepository } from './commercial.repository';
import { calculateCredit, totalsFor } from './commercial.math';
import { statuses, paymentMethods, approvalMethods } from './commercial.types';
import type { CommercialState, DocumentKind, DocumentDraft, CommercialDocument, CommercialLine, EstimateApproval, Payment, Refund } from './commercial.types';
export function blankDraft(): DocumentDraft {
  return { amendmentOf: '', clientId: '', vehicleId: '', appointmentId: '', interventionId: '', date: new Date().toLocaleDateString('en-CA'), dueDate: '', mileage: null, technician: '', problem: '', proposedWork: '', diagnosis: '', performedWork: '', actualMinutes: 0, recommendations: '', terms: '', internalNotes: '', lines: [] };
}
export function blankLine(): CommercialLine {
  return { id: crypto.randomUUID(), type: 'service', description: '', quantity: 1, unit: '', unitPriceCents: 0, discountCents: 0, gst: false, qst: false, taxReason: '', productId: '', serviceId: '', costCents: 0 };
}
function audit(s: CommercialState, id: string, action: string, detail = '') {
  s.audit.push({ id: crypto.randomUUID(), documentId: id, timestamp: new Date().toISOString(), action, detail });
}
function number(s: CommercialState, kind: DocumentKind | 'creditNote', date: string) {
  const year = Number(date.slice(0, 4));

  let sequence = s.sequences.find(v => v.kind === kind && v.year === year);

  if (!sequence) {
    sequence = { kind, year, value: 0 };

    s.sequences.push(sequence);
  }

  let candidate = '';

  do {
    sequence.value++;

    if (!Number.isSafeInteger(sequence.value)) throw new Error('amountInvalid');

    candidate = `${s.prefixes[kind]}-${year}-${String(sequence.value).padStart(6, '0')}`;
  }
  while ([...s.documents, ...s.creditNotes].some(d => d.number === candidate));

  return candidate;
}
function get(s: CommercialState, id: string) {
  const d = s.documents.find(d => d.id === id);

  if (!d) throw new Error('missing');

  return d;
}
function editable(d: CommercialDocument) {
  return d.kind === 'estimate' ? d.status === 'draft' : d.kind === 'invoice' ? d.status === 'draft' : !['completed', 'invoiced', 'cancelled'].includes(d.status) && d.approvals.length === 0;
}
function bareSnapshot(d: CommercialDocument) {
  return structuredClone({ ...d, approvals: [], revisions: [] });
}
export class CommercialService {
  public repository: CommercialRepository;
  constructor(repository: CommercialRepository = commercialRepository) {
    this.repository = repository;
  }
  save(kind: DocumentKind, input: DocumentDraft, id?: string) {
    const parsed = draftSchema.safeParse(input);

    if (!parsed.success) throw new Error('invalidDocument');

    const client = getClients().find(c => c.id === input.clientId), vehicle = getVehicles().find(v => v.id === input.vehicleId && v.clientId === input.clientId);

    if (!client || !vehicle) throw new Error('association');

    if (input.appointmentId && !getAppointments().some(a => a.id === input.appointmentId && a.clientId === input.clientId && a.vehicleId === input.vehicleId)) throw new Error('association');

    if (input.interventionId && !getInterventions().some(i => i.id === input.interventionId && i.clientId === input.clientId && i.vehicleId === input.vehicleId)) throw new Error('association');

    return this.repository.transact(s => {
      const old = id ? get(s, id) : undefined;

      if (input.amendmentOf) {
        const parent = get(s, input.amendmentOf);

        if (parent.kind !== kind || parent.clientId !== input.clientId || parent.vehicleId !== input.vehicleId || kind === 'invoice') throw new Error('association');
      }

      if (kind === 'invoice' && input.interventionId && s.documents.some(d => d.id !== id && d.kind === 'invoice' && !['cancelled', 'credited'].includes(d.status) && d.interventionId === input.interventionId)) throw new Error('alreadyConverted');

      if (old && getInventory().movements.some(m => m.documentId === old.id && !m.interventionId) && JSON.stringify(old.lines) !== JSON.stringify(input.lines)) throw new Error('stockLineLocked');

      if (old && (!editable(old) || old.kind !== kind)) throw new Error('locked');

      if (old?.sourceId && (old.clientId !== input.clientId || old.vehicleId !== input.vehicleId)) throw new Error('association');

      const settings = getSettings(), now = new Date().toISOString();

      const d: CommercialDocument = { ...structuredClone(parsed.data as DocumentDraft), id: id ?? crypto.randomUUID(), kind, number: old?.number ?? number(s, kind, input.date), status: old?.status ?? (kind === 'workOrder' ? (input.amendmentOf ? 'pendingAuthorization' : 'open') : 'draft'), revision: old?.revision ?? 1, sourceId: old?.sourceId ?? '', taxes: structuredClone(settings.taxes), seller: structuredClone(settings.garage), customer: structuredClone(client), vehicle: structuredClone(vehicle), approvals: old?.approvals ?? [], revisions: old?.revisions ?? [], createdAt: old?.createdAt ?? now, updatedAt: now };

      totalsFor(d);

      if (old) {
        d.revisions.push({ revision: old.revision, timestamp: now, snapshot: structuredClone({ ...old, revisions: [] }), reason: 'edit' });

        d.revision++;

        s.documents[s.documents.findIndex(v => v.id === id)] = d;
      } else s.documents.push(d);

      audit(s, d.id, old ? 'edited' : 'created');

      return d;
    });
  }
  revise(id: string, reason: string) {
    if (!reason.trim()) throw new Error('reasonRequired');

    return this.repository.transact(s => {
      const d = get(s, id);

      if (d.kind === 'invoice' || ['cancelled', 'invoiced'].includes(d.status)) throw new Error('locked');

      if (d.kind === 'estimate' && s.documents.some(v => v.sourceId === d.id)) throw new Error('alreadyConverted');

      d.revisions.push({ revision: d.revision, timestamp: new Date().toISOString(), snapshot: structuredClone({ ...d, revisions: [] }), reason });

      if (getInventory().movements.some(m => m.documentId === d.id && !m.interventionId)) throw new Error('stockLineLocked');

      d.revision++;

      d.frozenTotals = undefined;

      d.status = d.kind === 'estimate' ? 'draft' : 'pendingAuthorization';

      d.approvals = [];

      d.updatedAt = new Date().toISOString();

      audit(s, id, 'revised', reason);

      return d;
    });
  }
  amendmentDraft(id: string): DocumentDraft {
    const d = get(this.repository.read(), id);

    if (d.kind === 'invoice') throw new Error('locked');

    return { ...blankDraft(), clientId: d.clientId, vehicleId: d.vehicleId, appointmentId: d.appointmentId, amendmentOf: d.id, problem: d.problem };
  }
  duplicate(id: string) {
    const d = get(this.repository.read(), id);

    return this.save(d.kind, { ...d, date: blankDraft().date, dueDate: '', appointmentId: '', interventionId: '' });
  }
  transition(id: string, status: string) {
    return this.repository.transact(s => {
      const d = get(s, id);

      if (!(statuses[d.kind] as readonly string[]).includes(status)) throw new Error('statusInvalid');

      const allowed: Record<string, string[]> = d.kind === 'estimate' ? { draft: ['sent', 'pendingApproval', 'cancelled'], sent: ['pendingApproval', 'refused', 'expired', 'cancelled'], pendingApproval: ['refused', 'expired', 'cancelled'] } : d.kind === 'invoice' ? { draft: ['issued', 'cancelled'] } : { open: ['pendingAuthorization', 'waitingParts', 'inProgress', 'cancelled'], pendingAuthorization: ['waitingParts', 'inProgress', 'cancelled'], waitingParts: ['inProgress', 'suspended', 'cancelled'], inProgress: ['waitingParts', 'suspended', 'completed', 'cancelled'], suspended: ['inProgress', 'cancelled'] };

      if (!allowed[d.status]?.includes(status)) throw new Error('statusInvalid');

      if (d.kind === 'workOrder' && ['inProgress', 'completed'].includes(status) && !d.approvals.some(a => a.revision === d.revision)) throw new Error('approvalRequired');

      if (status === 'expired' && (!d.dueDate || d.dueDate >= blankDraft().date)) throw new Error('notExpired');

      if (d.kind === 'invoice' && status === 'issued') {
        if (!d.seller.legalName.trim() || !d.seller.tradeName.trim()) throw new Error('sellerRequired');

        if (d.taxes.gst.registered && !/^\d{9}RT\d{4}$/.test(d.seller.gstNumber) || d.taxes.qst.registered && !/^\d{10}TQ\d{4}$/.test(d.seller.qstNumber)) throw new Error('sellerRequired');
      }

      if (d.kind === 'workOrder' && ['completed', 'cancelled'].includes(status) && getInventory().movements.some(m => m.documentId === id && !m.interventionId && workOrderReservedUnits(getInventory(), id, m.lineId) > 0)) throw new Error('releaseRequired');

      if (d.kind === 'invoice' && status === 'issued') d.frozenTotals = totalsFor(d);

      d.status = status;

      d.updatedAt = new Date().toISOString();

      audit(s, id, status);

      return d;
    });
  }
  approve(id: string, input: Pick<EstimateApproval, 'name' | 'method' | 'comment' | 'proof'>) {
    if (!input.name.trim() || !approvalMethods.includes(input.method)) throw new Error('approvalRequired');

    return this.repository.transact(s => {
      const d = get(s, id);

      if (d.kind === 'invoice' || ['approved', 'completed', 'invoiced', 'cancelled', 'refused', 'expired'].includes(d.status)) throw new Error('locked');

      if (d.kind === 'estimate' && d.dueDate && d.dueDate < blankDraft().date) throw new Error('notExpired');

      if (d.approvals.some(a => a.revision === d.revision)) throw new Error('locked');

      d.frozenTotals = totalsFor(d);

      d.approvals.push({ ...input, id: crypto.randomUUID(), timestamp: new Date().toISOString(), revision: d.revision, snapshot: bareSnapshot(d) });

      d.status = d.kind === 'estimate' ? 'approved' : 'open';

      audit(s, id, 'approved', input.name);

      return d;
    });
  }
  convert(id: string) {
    return this.repository.transact(s => {
      const source = get(s, id), kind = source.kind === 'estimate' ? 'workOrder' : 'invoice';

      if (source.kind === 'invoice' || source.kind === 'estimate' && source.status !== 'approved' || source.kind === 'workOrder' && source.status !== 'completed') throw new Error('conversionInvalid');

      if (kind === 'invoice' && source.interventionId && s.documents.some(d => d.kind === 'invoice' && !['cancelled', 'credited'].includes(d.status) && d.interventionId === source.interventionId)) throw new Error('alreadyConverted');

      if (s.documents.some(d => d.sourceId === id && d.kind === kind)) throw new Error('alreadyConverted');

      const now = new Date().toISOString(), date = blankDraft().date;

      const d: CommercialDocument = { ...structuredClone(source), id: crypto.randomUUID(), kind, frozenTotals: undefined, amendmentOf: '', number: number(s, kind, date), date, dueDate: '', status: kind === 'workOrder' ? 'open' : 'draft', sourceId: id, revision: 1, revisions: [], approvals: [], createdAt: now, updatedAt: now };
      // Copy exact approved authorization, with revision mapped to the new work order.

      if (kind === 'workOrder') d.approvals = source.approvals.map(a => ({ ...structuredClone(a), revision: 1 }));

      if (kind === 'invoice') {
        source.status = 'invoiced';

        d.taxes = structuredClone(getSettings().taxes);

        d.seller = structuredClone(getSettings().garage);
      }

      s.documents.push(d);

      audit(s, id, 'converted', d.id);

      audit(s, d.id, 'created', id);

      return d;
    });
  }
  updateProgress(id: string, input: Pick<CommercialDocument, 'diagnosis' | 'performedWork' | 'actualMinutes' | 'recommendations' | 'technician' | 'internalNotes'>) {
    if (!Number.isSafeInteger(input.actualMinutes) || input.actualMinutes < 0) throw new Error('invalidDocument');

    return this.repository.transact(s => {
      const d = get(s, id);

      if (d.kind !== 'workOrder' || ['completed', 'invoiced', 'cancelled'].includes(d.status)) throw new Error('locked');

      Object.assign(d, { diagnosis: input.diagnosis, performedWork: input.performedWork, actualMinutes: input.actualMinutes, recommendations: input.recommendations, technician: input.technician, internalNotes: input.internalNotes }, { updatedAt: new Date().toISOString() });

      audit(s, id, 'progress');

      return d;
    });
  }
  recordPayment(input: Omit<Payment, 'id'>) {
    return this.repository.transact(s => {
      const d = get(s, input.invoiceId);

      if (d.kind !== 'invoice' || d.status !== 'issued') throw new Error('locked');

      if (!Number.isSafeInteger(input.amountCents) || input.amountCents <= 0 || input.amountCents > invoiceBalance(s, d.id).balanceCents || !paymentMethods.includes(input.method) || input.date < d.date) throw new Error('paymentInvalid');

      if (input.reference && s.payments.some(p => p.invoiceId === d.id && p.reference === input.reference)) throw new Error('duplicate');

      const p = { ...input, id: crypto.randomUUID() };

      s.payments.push(p);

      audit(s, d.id, 'payment', p.id);

      return p;
    });
  }
  credit(id: string, lines: CommercialLine[], reason: string) {
    return this.repository.transact(s => {
      const d = get(s, id);

      if (d.kind !== 'invoice' || d.status !== 'issued' || !reason.trim()) throw new Error('locked');

      if (!lines.length || new Set(lines.map(l => l.id)).size !== lines.length) throw new Error('invalidLine');

      const allocated = calculateCredit(d, s.creditNotes.filter(c => c.invoiceId === id), lines);

      const totalCents = allocated.totals.totalCents;

      if (totalCents <= 0 || totalCents + invoiceBalance(s, id).creditCents > totalsFor(d).totalCents) throw new Error('paymentInvalid');

      const c = { id: crypto.randomUUID(), number: number(s, 'creditNote', blankDraft().date), invoiceId: id, date: blankDraft().date, reason, lines: allocated.lines, totals: allocated.totals, taxes: structuredClone(d.taxes), totalCents };

      s.creditNotes.push(c);

      if (invoiceBalance(s, id).creditCents === totalsFor(d).totalCents) d.status = 'credited';

      audit(s, id, 'credit', c.id);

      return c;
    });
  }
  refund(input: Omit<Refund, 'id'>) {
    return this.repository.transact(s => {
      const p = s.payments.find(p => p.id === input.paymentId), c = s.creditNotes.find(c => c.id === input.creditNoteId);

      if (!p || !c || c.invoiceId !== p.invoiceId || !input.reason.trim() || input.date < p.date || !Number.isSafeInteger(input.amountCents) || input.amountCents <= 0 || input.amountCents > -invoiceBalance(s, p.invoiceId).balanceCents) throw new Error('paymentInvalid');

      const r = { ...input, id: crypto.randomUUID() };

      s.refunds.push(r);

      audit(s, p.invoiceId, 'refund', r.id);

      return r;
    });
  }
  configurePrefixes(prefixes: CommercialState['prefixes']) {
    return this.repository.transact(s => {
      s.prefixes = prefixes;

      audit(s, 'settings', 'prefixes');
    });
  }
}
export const commercialService = new CommercialService();
export function draftFromSource(sourceKind: 'appointment' | 'intervention', id: string): DocumentDraft {
  const source = sourceKind === 'appointment' ? getAppointments().find(a => a.id === id) : getInterventions().find(i => i.id === id);

  if (!source) throw new Error('missing');

  const draft = { ...blankDraft(), clientId: source.clientId, vehicleId: source.vehicleId, problem: source.description };

  if (sourceKind === 'appointment') {
    draft.appointmentId = id;

    return draft;
  }

  const job = getInterventions().find(i => i.id === id)!;

  draft.interventionId = id;

  draft.appointmentId = job.appointmentId;

  draft.diagnosis = job.diagnosis;

  draft.actualMinutes = job.actualMinutes ?? Math.round(job.laborHours * 60);

  draft.lines = job.parts.map(p => ({ ...blankLine(), type: 'part' as const, description: p.name, quantity: p.quantity, unitPriceCents: toCents(p.unitPrice), discountCents: p.discountCents ?? 0, productId: p.productId ?? '', costCents: p.appliedCostCents ?? 0 }));

  draft.lines.push({ ...blankLine(), type: 'labor', description: job.description || 'Main-d’œuvre / Labor', unitPriceCents: dollarLineCents(1, calculateCosts({ ...job, parts: [] }).laborCost) });

  return draft;
}
