import { commercialSchema } from './commercial.schema';
import { totalsFor, calculateCredit, documentTotals } from './commercial.math';
import { statuses } from './commercial.types';
import type { CommercialState, CommercialDocument, DocumentKind, Payment } from './commercial.types';
export const COMMERCIAL_KEY = 'garagetech.commercial.v1';
export interface CommercialRepository { read(): CommercialState; transact<T>(operation: (state: CommercialState) => T): T }
export interface DocumentRepository { list(): CommercialDocument[]; get(id: string): CommercialDocument | undefined }
export interface EstimateRepository extends DocumentRepository { kind: 'estimate' }
export interface WorkOrderRepository extends DocumentRepository { kind: 'workOrder' }
export interface InvoiceRepository extends DocumentRepository { kind: 'invoice' }
export interface PaymentRepository { list(): Payment[] }
export const emptyCommercialState = (): CommercialState => ({ version: 1, documents: [], payments: [], refunds: [], creditNotes: [], sequences: [], audit: [], prefixes: { estimate: 'DEV', workOrder: 'BT', invoice: 'FAC', creditNote: 'AV' } });
export function invoiceBalance(state: CommercialState, invoiceId: string) {
  const invoice = state.documents.find(d => d.id === invoiceId && d.kind === 'invoice');

  if (!invoice) throw new Error('missing');

  const paid = state.payments.filter(p => p.invoiceId === invoiceId).reduce((s, p) => s + BigInt(p.amountCents), 0n);

  const refunds = state.refunds.filter(r => state.payments.some(p => p.id === r.paymentId && p.invoiceId === invoiceId)).reduce((s, r) => s + BigInt(r.amountCents), 0n);

  const credits = state.creditNotes.filter(c => c.invoiceId === invoiceId).reduce((s, c) => s + BigInt(c.totalCents), 0n);

  return { paidCents: Number(paid - refunds), creditCents: Number(credits), balanceCents: Number(BigInt(totalsFor(invoice).totalCents) - credits - paid + refunds) };
}
export function validateCommercialState(input: unknown): CommercialState {
  const parsed = commercialSchema.safeParse(input);

  if (!parsed.success) throw new Error('commercialStorage');

  const s = parsed.data;

  const all = [...s.documents, ...s.payments, ...s.refunds, ...s.creditNotes, ...s.audit];

  if (new Set(all.map(v => v.id)).size !== all.length || new Set([...s.documents, ...s.creditNotes].map(v => v.number)).size !== s.documents.length + s.creditNotes.length) throw new Error('duplicate');

  if (new Set(s.sequences.map(v => `${v.kind}:${v.year}`)).size !== s.sequences.length) throw new Error('duplicate');

  for (const d of s.documents) {
    if (!(statuses[d.kind] as readonly string[]).includes(d.status) || d.vehicle.clientId !== d.clientId || d.customer.id !== d.clientId || d.vehicle.id !== d.vehicleId || !d.lines.length || new Set(d.lines.map(l => l.id)).size !== d.lines.length) throw new Error('commercialStorage');

    totalsFor(d);

    if (d.frozenTotals && JSON.stringify(d.frozenTotals) !== JSON.stringify(documentTotals(d.lines, d.taxes, d.date))) throw new Error('commercialStorage');

    if (d.amendmentOf && !s.documents.some(v => v.id === d.amendmentOf && v.id !== d.id && v.kind === d.kind && v.clientId === d.clientId && v.vehicleId === d.vehicleId)) throw new Error('commercialStorage');

    if (d.sourceId && !s.documents.some(source => source.id === d.sourceId && source.clientId === d.clientId && source.vehicleId === d.vehicleId)) throw new Error('commercialStorage');

    if (d.status === 'approved' && !d.approvals.some(a => a.revision === d.revision)) throw new Error('commercialStorage');
  }

  const converted = s.documents.filter(d => d.sourceId);

  if (new Set(converted.map(d => `${d.kind}:${d.sourceId}`)).size !== converted.length) throw new Error('duplicate');

  for (const p of s.payments) if (!s.documents.some(d => d.id === p.invoiceId && d.kind === 'invoice' && d.status !== 'draft')) throw new Error('commercialStorage');

  for (const c of s.creditNotes) {
    const invoice = s.documents.find(d => d.id === c.invoiceId && d.kind === 'invoice' && d.status !== 'draft');

    if (!invoice || JSON.stringify(c.taxes) !== JSON.stringify(invoice.taxes) || c.totals.totalCents !== c.totalCents) throw new Error('commercialStorage');
  }

  for (const invoice of s.documents.filter(d => d.kind === 'invoice')) {
    const prior: typeof s.creditNotes = [];

    for (const credit of s.creditNotes.filter(c => c.invoiceId === invoice.id)) {
      const expected = calculateCredit(invoice, prior, credit.lines);

      if (JSON.stringify(expected.totals) !== JSON.stringify(credit.totals) || JSON.stringify(expected.lines) !== JSON.stringify(credit.lines)) throw new Error('commercialStorage');

      prior.push(credit);
    }
  }

  for (const r of s.refunds) {
    const p = s.payments.find(p => p.id === r.paymentId), credit = s.creditNotes.find(c => c.id === r.creditNoteId);

    if (!p || !credit || credit.invoiceId !== p.invoiceId || s.refunds.filter(v => v.paymentId === p.id).reduce((n, v) => n + BigInt(v.amountCents), 0n) > BigInt(p.amountCents) || s.refunds.filter(v => v.creditNoteId === credit.id).reduce((n, v) => n + BigInt(v.amountCents), 0n) > BigInt(credit.totalCents)) throw new Error('commercialStorage');
  }

  for (const invoice of s.documents.filter(d => d.kind === 'invoice')) {
    const b = invoiceBalance(s, invoice.id);

    if (b.paidCents < 0 || b.creditCents > totalsFor(invoice).totalCents || b.balanceCents < -b.creditCents) throw new Error('commercialStorage');
  }

  return s;
}
export class LocalCommercialRepository implements CommercialRepository {
  read() {
    const raw = localStorage.getItem(COMMERCIAL_KEY);

    if (raw === null) return emptyCommercialState();

    try {
      return validateCommercialState(JSON.parse(raw));
    } catch {
      throw new Error('commercialStorage');
    }
  }
  transact<T>(operation: (state: CommercialState) => T): T {
    const original = localStorage.getItem(COMMERCIAL_KEY);

    const state = this.read();

    const result = operation(state);

    validateCommercialState(state);
    // Detect stale reads in this tab; this is not a multiuser database transaction.

    if (localStorage.getItem(COMMERCIAL_KEY) !== original) throw new Error('concurrentChange');

    localStorage.setItem(COMMERCIAL_KEY, JSON.stringify(state));

    window.dispatchEvent(new Event('commercial-change'));

    return structuredClone(result);
  }
}
export const commercialRepository = new LocalCommercialRepository();
export function documentRepository(kind: DocumentKind, repository: CommercialRepository = commercialRepository): DocumentRepository {
  return { list: () => repository.read().documents.filter(d => d.kind === kind), get: id => repository.read().documents.find(d => d.id === id && d.kind === kind) };
}
export const estimateRepository: EstimateRepository = { ...documentRepository('estimate'), kind: 'estimate' };
export const workOrderRepository: WorkOrderRepository = { ...documentRepository('workOrder'), kind: 'workOrder' };
export const invoiceRepository: InvoiceRepository = { ...documentRepository('invoice'), kind: 'invoice' };
export const paymentRepository: PaymentRepository = { list: () => commercialRepository.read().payments };
