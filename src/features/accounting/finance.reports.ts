import type { AccountingState } from './accounting';
import { safeSum, trialBalance } from './accounting';
import type { CommercialState } from '../commercial/commercial.types';
import { totalsFor } from '../commercial/commercial.math';
import { billBalance, billTotal } from './finance.service';
export function financialReport(s: AccountingState, start = '', end = '9999-12-31') {
  const rows = trialBalance(s, start, end);
  const sum = (type: string) => safeSum(rows.filter(r => r.account.type === type).map(r => r.debitCents - r.creditCents));
  const revenueCents = 0 - sum('revenue'), expenseCents = sum('expense');
  const balance = (type: string) => safeSum(rows.filter(r => r.account.type === type).map(r => r.balanceCents));
  const financial = new Set(s.financialAccounts.filter(a => a.type !== 'creditCard').map(a => a.id));
  const flows = s.entries.filter(e => e.date >= start && e.date <= end && e.source !== 'transfer' && e.source !== 'opening' && !e.lines.every(l => financial.has(l.accountId))).flatMap(e => e.lines.filter(l => financial.has(l.accountId)));
  return { rows, revenueCents, expenseCents, profitCents: safeSum([revenueCents, -expenseCents]), assetsCents: balance('asset'), liabilitiesCents: 0 - balance('liability'), equityCents: 0 - balance('equity'), accumulatedProfitCents: -balance('revenue') - balance('expense'),
    cashInCents: safeSum(flows.map(l => l.debitCents)), cashOutCents: safeSum(flows.map(l => l.creditCents)),
    balanced: safeSum(rows.map(r => r.debitCents)) === safeSum(rows.map(r => r.creditCents)),
  };
}
export function taxReport(s: AccountingState, start = '', end = '9999-12-31') {
  const rows = trialBalance(s, start, end);
  const amount = (id: string, credit: boolean) => { const r = rows.find(r => r.account.id === id); return r ? credit ? r.creditCents - r.debitCents : r.debitCents - r.creditCents : 0; };
  const gstBilledCents = amount('gstPayable', true), qstBilledCents = amount('qstPayable', true), gstCreditCents = amount('gstRecoverable', false), qstCreditCents = amount('qstRecoverable', false);
  const bills = s.bills.filter(b => b.status === 'posted' && b.date >= start && b.date <= end);
  return { gstBilledCents, qstBilledCents, gstCreditCents, qstCreditCents,
    gstPurchaseCents: safeSum([...bills.map(b => b.gstCents), ...s.billCredits.filter(c => c.date >= start && c.date <= end).map(c => -s.bills.find(b => b.id === c.billId)!.gstCents)]), qstPurchaseCents: safeSum([...bills.map(b => b.qstCents), ...s.billCredits.filter(c => c.date >= start && c.date <= end).map(c => -s.bills.find(b => b.id === c.billId)!.qstCents)]),
    estimatedCents: safeSum([gstBilledCents, qstBilledCents, -gstCreditCents, -qstCreditCents]) };
}
export function quarterIndex(date: string) { return Number(date.slice(0, 4)) * 4 + Math.floor((Number(date.slice(5, 7)) - 1) / 3); }
export function thresholdReport(s: AccountingState, commercial: CommercialState, asOf: string) {
  const last = quarterIndex(asOf);
  // Invoice face values, not payments. Credits are deliberately not deducted automatically.
  const sales = [...commercial.documents.filter(d => d.kind === 'invoice' && ['issued', 'credited'].includes(d.status) && !s.thresholdExcludedInvoiceIds.includes(d.id)).map(d => ({ date: d.date, amountCents: totalsFor(d).subtotalCents })), ...s.thresholdSales].filter(v => v.date <= asOf);
  const quarters = Array.from({ length: 8 }, (_, i) => {
    const index = last - 7 + i;
    const cents = safeSum(sales.filter(v => quarterIndex(v.date) === index).map(v => v.amountCents));
    const rollingCents = safeSum(sales.filter(v => quarterIndex(v.date) <= index && quarterIndex(v.date) > index - 4).map(v => v.amountCents));
    return { quarter: `${Math.floor(index / 4)} Q${index % 4 + 1}`, cents, rollingCents, exceededQuarter: cents > s.thresholdCents, exceededRolling: rollingCents > s.thresholdCents };
  });
  const months = Array.from({ length: 12 }, (_, i) => {
    const index = Number(asOf.slice(0, 4)) * 12 + Number(asOf.slice(5, 7)) - 12 + i;
    const month = `${Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}`;
    return { month, cents: safeSum(sales.filter(v => v.date.startsWith(month)).map(v => v.amountCents)) };
  });
  return { quarters, months, needsReview: quarters.some(q => q.exceededQuarter || q.exceededRolling) };
}
export function supplierAging(s: AccountingState, today: string) {
  return s.bills.filter(b => b.status === 'posted').map(b => {
    const days = Math.max(0, Math.floor((Date.parse(today) - Date.parse(b.dueDate)) / 86400000));
    return { bill: b, totalCents: billTotal(b), balanceCents: billBalance(s, b), days, bucket: days === 0 ? 'current' : days <= 30 ? '1-30' : days <= 60 ? '31-60' : days <= 90 ? '61-90' : '90+' };
  });
}
export function ledgerRows(s: AccountingState, accountId: string, start = '', end = '9999-12-31') {
  let balanceCents = safeSum(s.entries.filter(e => e.date < start).flatMap(e => e.lines.filter(l => l.accountId === accountId).map(l => l.debitCents - l.creditCents)));
  return s.entries.filter(e => e.date >= start && e.date <= end).sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt)).flatMap(e => e.lines.filter(l => l.accountId === accountId).map(l => {
    balanceCents = safeSum([balanceCents, l.debitCents, -l.creditCents]);
    return { date: e.date, reference: e.reference, description: e.description, debitCents: l.debitCents, creditCents: l.creditCents, balanceCents };
  }));
}

export function taxPeriod(date: string, frequency: AccountingState['taxFrequency']) {
  const year = Number(date.slice(0, 4)), month = Number(date.slice(5, 7));
  const firstMonth = frequency === 'annual' ? 1 : frequency === 'quarterly' ? Math.floor((month - 1) / 3) * 3 + 1 : month;
  const lastMonth = firstMonth + (frequency === 'annual' ? 11 : frequency === 'quarterly' ? 2 : 0);
  return { start: `${year}-${String(firstMonth).padStart(2, '0')}-01`, end: new Date(Date.UTC(year, lastMonth, 0)).toISOString().slice(0, 10) };
}

export function customerStatement(commercial: CommercialState, clientId: string) {
  const invoices = commercial.documents.filter(d => d.kind === 'invoice' && ['issued', 'credited'].includes(d.status) && d.clientId === clientId);
  const payments = commercial.payments.filter(p => invoices.some(d => d.id === p.invoiceId));
  const events = [
    ...invoices.map(d => ({ date: d.date, type: 'invoice', reference: d.number, amountCents: totalsFor(d).totalCents, order: 0 })),
    ...commercial.creditNotes.filter(c => invoices.some(d => d.id === c.invoiceId)).map(c => ({ date: c.date, type: 'creditNote', reference: c.number, amountCents: -c.totalCents, order: 1 })),
    ...payments.map(p => ({ date: p.date, type: 'payment', reference: p.reference || p.id, amountCents: -p.amountCents, order: 2 })),
    ...commercial.refunds.filter(r => payments.some(p => p.id === r.paymentId)).map(r => ({ date: r.date, type: 'refund', reference: r.reference || r.id, amountCents: r.amountCents, order: 3 })),
  ].sort((a, b) => a.date.localeCompare(b.date) || a.order - b.order || a.reference.localeCompare(b.reference));
  let balanceCents = 0;
  return events.map(e => { balanceCents = safeSum([balanceCents, e.amountCents]); return { ...e, balanceCents }; });
}
