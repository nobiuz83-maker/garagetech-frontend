import type { AccountingState } from './accounting';
import { sumCents } from '../settings/money';
import { taxAmountCents } from '../settings/tax.math';
export function validateFinance(s: AccountingState) {
  const unique = (ids: string[]) => { if (new Set(ids).size !== ids.length) throw new Error('duplicate'); };
  for (const key of ['bills', 'billPayments', 'billCredits', 'financialAccounts', 'transfers', 'trips', 'odometers', 'thresholdSales'] as const) unique(s[key].map(v => v.id));
  unique(s.bills.filter(b => b.status !== 'cancelled').map(b => `${b.supplierId}:${b.number.toLocaleUpperCase()}`));
  unique(s.thresholdSales.map(p => p.reference));
  unique(s.thresholdExcludedInvoiceIds);
  unique(s.billPayments.map(p => p.reference)); unique(s.transfers.map(p => p.reference));
  unique(s.odometers.map(o => `${o.vehicleId}:${o.year}`));
  for (const a of s.financialAccounts) if (!s.accounts.some(v => v.id === a.id && v.type === (a.type === 'creditCard' ? 'liability' : 'asset'))) throw new Error('invalid');
  for (const id of Object.values(s.paymentAccounts)) if (!s.financialAccounts.some(a => a.id === id)) throw new Error('invalid');
  for (const b of s.bills) {
    const total = sumCents([b.netCents, b.gstCents, b.qstCents, b.otherTaxCents]);
    if (!total || b.dueDate < b.documentDate || !s.accounts.some(a => a.id === b.categoryId)) throw new Error('invalid');
    const category = s.accounts.find(a => a.id === b.categoryId)!;
    if (b.classification === 'inventory' ? category.id !== 'inventory' : b.classification === 'capital' ? category.id !== 'equipment' : b.classification === 'personal' ? category.id !== 'drawings' : category.type !== 'expense') throw new Error('classification');
    if (b.classification === 'personal' && b.businessPercent !== 0 || b.classification !== 'personal' && b.classification !== 'mixed' && b.businessPercent !== 100) throw new Error('classification');
    if (b.classification === 'mixed' && !b.notes.trim()) throw new Error('justification');
    if (b.status !== 'posted' && (s.billPayments.some(p => p.billId === b.id) || s.billCredits.some(c => c.billId === b.id))) throw new Error('invalid');
    if (b.status === 'posted' && (!b.postedTaxStatus || !s.entries.some(e => e.source === 'bill' && e.reference === b.id))) throw new Error('invalid');
    if (b.status === 'posted') {
      const tax = b.postedTaxStatus!;
      const gst = taxAmountCents(b.gstCents, b.gstEligiblePercent, true), qst = taxAmountCents(b.qstCents, b.qstEligiblePercent, true);
      const business = taxAmountCents(total, b.businessPercent, true);
      if (tax.gstCreditCents !== gst || tax.qstCreditCents !== qst || gst + qst > business || gst && !tax.gstRegistered || qst && !tax.qstRegistered || (b.gstEligiblePercent || b.qstEligiblePercent) && (!b.eligibilityReason.trim() || !b.evidenceReference.trim())) throw new Error('eligibility');
      const expected = [
        { accountId: b.categoryId, debitCents: business - gst - qst, creditCents: 0 },
        { accountId: 'drawings', debitCents: total - business, creditCents: 0 },
        { accountId: 'gstRecoverable', debitCents: gst, creditCents: 0 },
        { accountId: 'qstRecoverable', debitCents: qst, creditCents: 0 },
        { accountId: 'payables', debitCents: 0, creditCents: total },
      ].filter(l => l.debitCents || l.creditCents);
      const entry = s.entries.find(e => e.source === 'bill' && e.reference === b.id)!;
      if (entry.date !== b.date || JSON.stringify(entry.lines) !== JSON.stringify(expected)) throw new Error('invalid');
    }
    const payments = s.billPayments.filter(p => p.billId === b.id);
    if (sumCents(payments.map(p => p.amountCents)) > total) throw new Error('overpayment');
    if (s.billCredits.some(c => c.billId === b.id) && payments.length) throw new Error('overpayment');
  }
  for (const p of s.billPayments) {
    const b = s.bills.find(b => b.id === p.billId && b.status === 'posted');
    if (!b || p.date < b.date || !s.financialAccounts.some(a => a.id === p.accountId) || !s.entries.some(e => e.source === 'billPayment' && e.reference === p.id)) throw new Error('invalid');
    const e = s.entries.find(e => e.source === 'billPayment' && e.reference === p.id)!;
    if (e.date !== p.date || e.lines.length !== 2 || !e.lines.some(l => l.accountId === 'payables' && l.debitCents === p.amountCents && l.creditCents === 0) || !e.lines.some(l => l.accountId === p.accountId && l.creditCents === p.amountCents && l.debitCents === 0)) throw new Error('invalid');
  }
  unique(s.billCredits.map(c => c.billId));
  for (const c of s.billCredits) if (!s.bills.some(b => b.id === c.billId && b.status === 'posted' && b.date <= c.date) || !s.entries.some(e => e.source === 'billCredit' && e.reference === c.id)) throw new Error('invalid');
  for (const t of s.transfers) if (t.fromId === t.toId || ![t.fromId, t.toId].every(id => s.financialAccounts.some(a => a.id === id)) || !s.entries.some(e => e.source === 'transfer' && e.reference === t.id)) throw new Error('invalid');
  for (const t of s.transfers) {
    const e = s.entries.find(e => e.source === 'transfer' && e.reference === t.id)!;
    if (e.date !== t.date || e.lines.length !== 2 || !e.lines.some(l => l.accountId === t.toId && l.debitCents === t.amountCents && l.creditCents === 0) || !e.lines.some(l => l.accountId === t.fromId && l.creditCents === t.amountCents && l.debitCents === 0)) throw new Error('invalid');
  }
  for (const a of s.accounts) {
    const lines = s.entries.flatMap(e => e.lines.filter(l => l.accountId === a.id));
    for (const key of ['debitCents', 'creditCents'] as const) if (lines.reduce((n, l) => n + BigInt(l[key]), 0n) > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('invalid');
  }
  for (const t of s.trips) if (t.endKm <= t.startKm || s.trips.some(v => v.id !== t.id && v.vehicleId === t.vehicleId && v.startKm < t.endKm && v.endKm > t.startKm)) throw new Error('odometer');
  for (const o of s.odometers) if (o.endKm < o.startKm || s.trips.some(t => t.vehicleId === o.vehicleId && Number(t.date.slice(0, 4)) === o.year && (t.startKm < o.startKm || t.endKm > o.endKm))) throw new Error('odometer');
}
export function protectFinance(before: AccountingState, after: AccountingState) {
  for (const key of ['billPayments', 'billCredits', 'financialAccounts', 'transfers', 'trips', 'odometers', 'thresholdSales'] as const) {
    if (before[key].some(row => JSON.stringify(row) !== JSON.stringify(after[key].find(v => v.id === row.id)))) throw new Error('immutable');
  }
  for (const bill of before.bills) {
    const next = after.bills.find(b => b.id === bill.id);
    if (!next || bill.status !== 'draft' && JSON.stringify(bill) !== JSON.stringify(next)) throw new Error('immutable');
  }
  for (const [id, account] of Object.entries(before.paymentAccounts)) if (after.paymentAccounts[id] !== account) throw new Error('immutable');
}
