import { accountingRepository, validateAccounting } from './accounting';
import type { AccountingRepository } from './accounting';
export function exportAccountingBackup(repository: AccountingRepository = accountingRepository) { return JSON.stringify({ format: 'garagetech-accounting', version: 1, exportedAt: new Date().toISOString(), state: repository.read() }, null, 2); }
export function importAccountingBackup(raw: string, repository: AccountingRepository = accountingRepository) {
  const input = JSON.parse(raw);
  if (input.format !== 'garagetech-accounting' || input.version !== 1) throw new Error('invalid');
  const incoming = validateAccounting(input.state);
  // Additive merge only, with exact matches required for existing records.
  repository.transact(s => {
    const hasData = s.entries.length || s.bills.length || s.trips.length || s.odometers.length || s.thresholdSales.length;
    if (hasData && (s.taxFrequency !== incoming.taxFrequency || s.thresholdCents !== incoming.thresholdCents)) throw new Error('importConflict');
    s.taxFrequency = incoming.taxFrequency; s.thresholdCents = incoming.thresholdCents;
    for (const key of ['accounts', 'entries', 'periods', 'bills', 'billPayments', 'billCredits', 'financialAccounts', 'transfers', 'trips', 'odometers', 'thresholdSales'] as const) {
      const target = s[key] as { id: string }[];
      for (const row of incoming[key]) {
        const prior = target.find(r => r.id === row.id);
        if (prior && JSON.stringify(prior) !== JSON.stringify(row)) throw new Error('importConflict');
        if (!prior) target.push(structuredClone(row));
      }
    }
    for (const [id, account] of Object.entries(incoming.paymentAccounts)) {
      if (s.paymentAccounts[id] && s.paymentAccounts[id] !== account) throw new Error('importConflict');
      s.paymentAccounts[id] = account;
    }
    s.thresholdExcludedInvoiceIds = [...new Set([...s.thresholdExcludedInvoiceIds, ...incoming.thresholdExcludedInvoiceIds])];
  });
}
