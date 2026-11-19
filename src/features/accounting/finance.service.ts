import { accountingRepository, appendEntry, safeSum } from './accounting';
import type { AccountingState, AccountingRepository, EntryInput } from './accounting';
import { billInputSchema, financialAccountSchema, tripInputSchema, odometerSchema, thresholdSaleSchema, financeDate } from './finance.schema';
import type { Bill, BillInput, BillPayment, FinancialAccount, TripInput } from './finance.schema';
import { commercialRepository, invoiceBalance, validateCommercialState } from '../commercial/commercial.repository';
import type { CommercialState, DocumentTotals, CommercialLine } from '../commercial/commercial.types';
import { totalsFor } from '../commercial/commercial.math';
import { getSuppliers } from '../suppliers/supplier.storage';
import { getInventory } from '../inventory/inventory.storage';
import { getSettings } from '../settings/settings.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { getClients } from '../clients/client.storage';
import { getInterventions } from '../service/service.storage';
import { taxAmountCents } from '../settings/tax.math';
import { sumCents } from '../settings/money';
export const billTotal = (b: BillInput) => sumCents([b.netCents, b.gstCents, b.qstCents, b.otherTaxCents]);
export const billBalance = (s: AccountingState, bill: Bill) => {
  const b = s.bills.find(v => v.id === bill.id);
  return !b || b.status !== 'posted' || s.billCredits.some(c => c.billId === b.id) ? 0 : billTotal(b) - sumCents(s.billPayments.filter(p => p.billId === b.id).map(p => p.amountCents));
};
const line = (accountId: string, debitCents: number, creditCents = 0) => ({ accountId, debitCents, creditCents });
const posting = (s: AccountingState, input: EntryInput) => {
  const lines = input.lines.filter(l => l.debitCents || l.creditCents);
  if (!lines.length) return;
  return appendEntry(s, { ...input, lines });
};
const openAccount = (s: AccountingState, id: string, date: string) => {
  if (!s.financialAccounts.some(a => a.id === id && a.active && a.openingDate <= date)) throw new Error('financialAccount');
};
export function saveBill(input: BillInput, id?: string, repository: AccountingRepository = accountingRepository) {
  const parsed = billInputSchema.parse(input);
  if (parsed.supplierId) {
    const supplier = getSuppliers().find(s => s.id === parsed.supplierId);
    if (!supplier || !supplier.active || supplier.currency !== 'CAD') throw new Error('supplier');
  } else if (parsed.kind === 'supplierInvoice') throw new Error('supplier');
  if (parsed.purchaseId || parsed.receiptId) {
    const inventory = getInventory();
    const order = inventory.orders.find(o => o.id === parsed.purchaseId && o.supplierId === parsed.supplierId);
    if (!order || parsed.receiptId && !inventory.receipts.some(r => r.id === parsed.receiptId && r.purchaseId === order.id)) throw new Error('association');
  }
  return repository.transact(s => {
    const existing = s.bills.find(b => b.id === id);
    if (id && !existing || existing && existing.status !== 'draft') throw new Error('immutable');
    const now = new Date().toISOString();
    const bill: Bill = { ...parsed, id: id ?? crypto.randomUUID(), status: 'draft', createdAt: existing?.createdAt ?? now, updatedAt: now };
    if (existing) s.bills[s.bills.indexOf(existing)] = bill; else s.bills.push(bill);
    return bill;
  });
}
export function postBill(id: string, repository: AccountingRepository = accountingRepository) {
  const taxes = getSettings().taxes;
  return repository.transact(s => {
    const b = s.bills.find(b => b.id === id);
    if (!b || b.status !== 'draft') throw new Error('immutable');
    const registered = (tax: typeof taxes.gst) => tax.registered && (!tax.registrationEffectiveDate || b.documentDate >= tax.registrationEffectiveDate);
    if ((b.gstEligiblePercent || b.qstEligiblePercent) && (!b.evidenceReference.trim() || !b.eligibilityReason.trim())) throw new Error('eligibility');
    if (b.gstEligiblePercent && !registered(taxes.gst) || b.qstEligiblePercent && !registered(taxes.qst) || b.classification === 'personal' && (b.gstEligiblePercent || b.qstEligiblePercent)) throw new Error('eligibility');
    const gstCreditCents = taxAmountCents(b.gstCents, b.gstEligiblePercent, true), qstCreditCents = taxAmountCents(b.qstCents, b.qstEligiblePercent, true);
    const total = billTotal(b), business = taxAmountCents(total, b.businessPercent, true);
    if (gstCreditCents + qstCreditCents > business) throw new Error('eligibility');
    posting(s, { date: b.date, reference: b.id, description: b.description, source: 'bill', actor: '', lines: [line(b.categoryId, business - gstCreditCents - qstCreditCents), line('drawings', total - business), line('gstRecoverable', gstCreditCents), line('qstRecoverable', qstCreditCents), line('payables', 0, total)] });
    b.status = 'posted'; b.updatedAt = new Date().toISOString();
    b.postedTaxStatus = { gstRegistered: registered(taxes.gst), qstRegistered: registered(taxes.qst), gstCreditCents, qstCreditCents };
    return b;
  });
}
export function cancelDraftBill(id: string, repository: AccountingRepository = accountingRepository) {
  repository.transact(s => { const b = s.bills.find(b => b.id === id && b.status === 'draft'); if (!b) throw new Error('immutable'); b.status = 'cancelled'; b.updatedAt = new Date().toISOString(); });
}
export function payBill(input: Omit<BillPayment, 'id'>, repository: AccountingRepository = accountingRepository) {
  return repository.transact(s => {
    const b = s.bills.find(b => b.id === input.billId && b.status === 'posted');
    if (!b || input.date < b.date || input.amountCents > billBalance(s, b)) throw new Error('overpayment');
    openAccount(s, input.accountId, input.date);
    const p = { ...input, id: crypto.randomUUID() };
    posting(s, { date: p.date, reference: p.id, description: p.reference, source: 'billPayment', actor: '', lines: [line('payables', p.amountCents), line(p.accountId, 0, p.amountCents)] });
    s.billPayments.push(p); return p;
  });
}
export function creditBill(id: string, date: string, reason: string, repository: AccountingRepository = accountingRepository) {
  repository.transact(s => {
    const b = s.bills.find(b => b.id === id && b.status === 'posted'), original = s.entries.find(e => e.source === 'bill' && e.reference === id);
    if (!b || !original || s.billPayments.some(p => p.billId === id) || date < b.date) throw new Error('supplierCredit');
    const c = { id: crypto.randomUUID(), billId: id, date, reason };
    posting(s, { date, reference: c.id, description: reason, source: 'billCredit', actor: '', reversalOf: original.id, lines: original.lines.map(l => line(l.accountId, l.creditCents, l.debitCents)) });
    s.billCredits.push(c);
  });
}
export function createFinancialAccount(input: Omit<FinancialAccount, 'id'>, repository: AccountingRepository = accountingRepository) {
  return repository.transact(s => {
    const a = financialAccountSchema.parse({ ...input, id: crypto.randomUUID() });
    s.accounts.push({ id: a.id, number: `F-${s.accounts.length + 1}`, name: a.name, type: a.type === 'creditCard' ? 'liability' : 'asset', active: true });
    s.financialAccounts.push(a);
    if (a.openingCents) posting(s, { date: a.openingDate, reference: a.id, description: a.name, source: 'opening', actor: '', lines: a.type === 'creditCard' ? [line('capital', a.openingCents), line(a.id, 0, a.openingCents)] : [line(a.id, a.openingCents), line('capital', 0, a.openingCents)] });
    return a;
  });
}
export function transferMoney(input: { date: string; fromId: string; toId: string; amountCents: number; reference: string; description: string }, repository: AccountingRepository = accountingRepository) {
  return repository.transact(s => {
    openAccount(s, input.fromId, input.date); openAccount(s, input.toId, input.date);
    const t = { ...input, id: crypto.randomUUID() }; s.transfers.push(t);
    posting(s, { date: t.date, reference: t.id, description: t.description, source: 'transfer', actor: '', lines: [line(t.toId, t.amountCents), line(t.fromId, 0, t.amountCents)] }); return t;
  });
}
export function saveTrip(input: TripInput, repository: AccountingRepository = accountingRepository) {
  const trip = tripInputSchema.parse(input);
  if (!getVehicles().some(v => v.id === trip.vehicleId) || trip.clientId && !getClients().some(c => c.id === trip.clientId) || trip.interventionId && !getInterventions().some(i => i.id === trip.interventionId && (!trip.clientId || i.clientId === trip.clientId))) throw new Error('association');
  return repository.transact(s => { const t = { ...trip, id: crypto.randomUUID(), createdAt: new Date().toISOString() }; s.trips.push(t); return t; });
}
export function saveOdometer(input: { vehicleId: string; year: number; startKm: number; endKm: number }, repository: AccountingRepository = accountingRepository) {
  if (!getVehicles().some(v => v.id === input.vehicleId)) throw new Error('association');
  return repository.transact(s => { const row = odometerSchema.parse({ ...input, id: crypto.randomUUID() }); s.odometers.push(row); return row; });
}
export function configureTaxes(input: { taxFrequency: AccountingState['taxFrequency']; thresholdCents: number; thresholdExcludedInvoiceIds: string[] }, repository: AccountingRepository = accountingRepository) {
  repository.transact(s => { Object.assign(s, input); });
}
export function addThresholdSale(input: { date: string; amountCents: number; reference: string; notes: string }, repository: AccountingRepository = accountingRepository) {
  repository.transact(s => { s.thresholdSales.push(thresholdSaleSchema.parse({ ...input, id: crypto.randomUUID() })); });
}

// One local transaction for an entire snapshot: a closed date or conflict aborts the whole batch.
export function syncCommercial(commercial: CommercialState = commercialRepository.read(), assignments: Record<string, string> = {}, repository: AccountingRepository = accountingRepository) {
  validateCommercialState(commercial);
  return repository.transact(s => {
    const before = s.entries.length;
    for (const [id, account] of Object.entries(assignments)) {
      if (s.paymentAccounts[id] && s.paymentAccounts[id] !== account) throw new Error('immutable');
      s.paymentAccounts[id] = account;
    }
    const invoices = commercial.documents.filter(d => d.kind === 'invoice' && ['issued', 'credited'].includes(d.status));
    const saleLines = (t: DocumentTotals, lines: CommercialLine[], reverse: boolean) => {
      const groups = new Map<string, number[]>();
      for (const l of t.lines) {
        const source = lines.find(v => v.id === l.id);
        if (!source) throw new Error('association');
        const account = source.type === 'part' || source.type === 'product' ? 'parts' : source.type === 'labor' ? 'mechanics' : 'otherRevenue';
        groups.set(account, [...(groups.get(account) ?? []), l.netCents]);
      }
      const revenue = [...groups].map(([account, values]) => { const amount = safeSum(values) * (reverse ? -1 : 1); return line(account, amount < 0 ? -amount : 0, amount > 0 ? amount : 0); });
      return [...revenue, line('gstPayable', reverse ? t.gstCents : 0, reverse ? 0 : t.gstCents), line('qstPayable', reverse ? t.qstCents : 0, reverse ? 0 : t.qstCents)];
    };
    for (const d of invoices) {
      const t = totalsFor(d);
      posting(s, { date: d.date, reference: d.id, description: d.number, source: 'invoice', actor: '', lines: [line('receivables', t.totalCents), ...saleLines(t, d.lines, false)] });
    }
    for (const c of commercial.creditNotes) {
      if (!invoices.some(d => d.id === c.invoiceId)) throw new Error('association');
      posting(s, { date: c.date, reference: c.id, description: c.number, source: 'creditNote', actor: '', lines: [line('receivables', 0, c.totalCents), ...saleLines(c.totals, c.lines, true)] });
    }
    for (const p of commercial.payments) {
      if (!invoices.some(d => d.id === p.invoiceId)) throw new Error('association');
      const account = s.paymentAccounts[p.id] ?? (p.method === 'cash' ? 'cash' : 'bank');
      openAccount(s, account, p.date); s.paymentAccounts[p.id] = account;
      posting(s, { date: p.date, reference: p.id, description: p.invoiceId, source: 'payment', actor: p.actor, lines: [line(account, p.amountCents), line('receivables', 0, p.amountCents)] });
    }
    for (const r of commercial.refunds) {
      const account = s.paymentAccounts[r.id] ?? (r.method === 'cash' ? 'cash' : 'bank');
      openAccount(s, account, r.date); s.paymentAccounts[r.id] = account;
      posting(s, { date: r.date, reference: r.id, description: r.creditNoteId, source: 'refund', actor: r.actor, lines: [line('receivables', r.amountCents), line(account, 0, r.amountCents)] });
    }
    const sources = { invoice: invoices, creditNote: commercial.creditNotes, payment: commercial.payments, refund: commercial.refunds };
    for (const [source, records] of Object.entries(sources)) if (s.entries.some(e => e.source === source && !records.some(v => v.id === e.reference))) throw new Error('sourceChanged');
    return s.entries.length - before;
  });
}
export function receivables(commercial: CommercialState, today: string) {
  financeDate.parse(today);
  return commercial.documents.filter(d => d.kind === 'invoice' && ['issued', 'credited'].includes(d.status)).map(d => {
    const balance = invoiceBalance(commercial, d.id), days = d.dueDate ? Math.max(0, Math.floor((Date.parse(today) - Date.parse(d.dueDate)) / 86400000)) : 0;
    return { document: d, ...balance, days, bucket: days === 0 ? 'current' : days <= 30 ? '1-30' : days <= 60 ? '31-60' : days <= 90 ? '61-90' : '90+' };
  });
}
export function mileageSummary(s: AccountingState, vehicleId: string, year: number) {
  const trips = s.trips.filter(t => t.vehicleId === vehicleId && Number(t.date.slice(0, 4)) === year);
  const businessKm = safeSum(trips.filter(t => t.business).map(t => t.endKm - t.startKm));
  const odometer = s.odometers.find(o => o.vehicleId === vehicleId && o.year === year);
  const totalKm = odometer ? odometer.endKm - odometer.startKm : null;
  return { businessKm, loggedKm: safeSum(trips.map(t => t.endKm - t.startKm)), totalKm, businessPercent: totalKm ? businessKm / totalKm * 100 : null };
}
