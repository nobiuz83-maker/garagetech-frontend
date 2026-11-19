import { z } from 'zod';
import { financeSchema } from './finance.schema';
import { validateFinance, protectFinance } from './finance.integrity';

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => { const d = new Date(v); return !isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === v; });
const cents = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const accountSchema = z.object({ id: z.string().min(1), number: z.string().trim().min(1), name: z.string().trim().min(1), type: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense']), active: z.boolean() });
const lineSchema = z.object({ accountId: z.string(), debitCents: cents, creditCents: cents });
const entrySchema = z.object({ id: z.uuid(), date, reference: z.string().trim().min(1), description: z.string().trim().min(1), source: z.string().trim().min(1), actor: z.string(), createdAt: z.iso.datetime(), reversalOf: z.uuid().optional(), lines: z.array(lineSchema).min(2) });
const periodSchema = z.object({ id: z.uuid(), start: date, end: date, closedAt: z.iso.datetime() });
const schema = z.object({ version: z.literal(1), accounts: z.array(accountSchema), entries: z.array(entrySchema), periods: z.array(periodSchema) }).extend(financeSchema.shape);
export type Account = z.infer<typeof accountSchema>;
export type JournalEntry = z.infer<typeof entrySchema>;
export type AccountingState = z.infer<typeof schema>;
export type EntryInput = Omit<JournalEntry, 'id' | 'createdAt'>;
export const ACCOUNTING_KEY = 'garagetech.accounting.v1';
const seeds: [string, Account['type']][] = [['bank', 'asset'], ['cash', 'asset'], ['receivables', 'asset'], ['inventory', 'asset'], ['equipment', 'asset'], ['gstRecoverable', 'asset'], ['qstRecoverable', 'asset'], ['payables', 'liability'], ['creditCard', 'liability'], ['gstPayable', 'liability'], ['qstPayable', 'liability'], ['capital', 'equity'], ['contributions', 'equity'], ['drawings', 'equity'], ['retainedEarnings', 'equity'], ['mechanics', 'revenue'], ['locksmith', 'revenue'], ['diagnostics', 'revenue'], ['parts', 'revenue'], ['otherRevenue', 'revenue'], ['costOfParts', 'expense'], ['supplies', 'expense'], ['fuel', 'expense'], ['insurance', 'expense'], ['advertising', 'expense'], ['telecommunications', 'expense'], ['software', 'expense'], ['bankFees', 'expense'], ['otherExpense', 'expense']];
export function emptyAccounting(): AccountingState {
  const counts = { asset: 1000, liability: 2000, equity: 3000, revenue: 4000, expense: 5000 };
  return { version: 1, accounts: seeds.map(([id, type]) => ({ id, number: String(counts[type] += 10), name: id, type, active: true })), entries: [], periods: [], ...financeSchema.parse({}) };
}
export function safeSum(values: number[]) {
  const sum = values.reduce((s, n) => s + BigInt(n), 0n);
  if (sum > BigInt(Number.MAX_SAFE_INTEGER) || sum < BigInt(-Number.MAX_SAFE_INTEGER)) throw new Error('invalid');
  return Number(sum);
}
export function validateAccounting(input: unknown): AccountingState {
  const s = schema.parse(input);
  for (const values of [s.accounts.map(a => a.id), s.accounts.map(a => a.number), s.entries.map(e => e.id), s.entries.map(e => e.source + ':' + e.reference), s.periods.map(p => p.id)]) if (new Set(values).size !== values.length) throw new Error('duplicate');
  for (const e of s.entries) {
    if (e.lines.some(l => !s.accounts.some(a => a.id === l.accountId) || (l.debitCents > 0) === (l.creditCents > 0))) throw new Error('invalid');
    if (safeSum(e.lines.map(l => l.debitCents)) !== safeSum(e.lines.map(l => l.creditCents))) throw new Error('unbalanced');
    if (e.reversalOf) {
      const original = s.entries.find(v => v.id === e.reversalOf);
      if (!original || original.id === e.id || s.entries.filter(v => v.reversalOf === original.id).length !== 1 || JSON.stringify(e.lines) !== JSON.stringify(original.lines.map(l => ({ accountId: l.accountId, debitCents: l.creditCents, creditCents: l.debitCents })))) throw new Error('invalid');
    }
  }
  for (const p of s.periods) if (p.start > p.end || s.periods.some(v => v.id !== p.id && v.start <= p.end && v.end >= p.start)) throw new Error('invalid');
  validateFinance(s);
  return s;
}
export interface AccountingRepository { read(): AccountingState; transact<T>(operation: (state: AccountingState) => T): T }
export class LocalAccountingRepository implements AccountingRepository {
  read() { const raw = localStorage.getItem(ACCOUNTING_KEY); return raw === null ? emptyAccounting() : validateAccounting(JSON.parse(raw)); }
  transact<T>(operation: (state: AccountingState) => T): T {
    const before = localStorage.getItem(ACCOUNTING_KEY), state = this.read();
    const original = structuredClone(state);
    const result = operation(state);
    validateAccounting(state);
    if (original.entries.some(e => JSON.stringify(state.entries.find(v => v.id === e.id)) !== JSON.stringify(e)) || original.periods.some(p => JSON.stringify(state.periods.find(v => v.id === p.id)) !== JSON.stringify(p))) throw new Error('immutable');
    for (const e of state.entries.filter(e => !original.entries.some(v => v.id === e.id))) if (original.periods.some(p => p.start <= e.date && p.end >= e.date)) throw new Error('closed');
    if (original.entries.length && original.accounts.some(a => JSON.stringify(a) !== JSON.stringify(state.accounts.find(v => v.id === a.id)))) throw new Error('immutable');
    protectFinance(original, state);
    if (localStorage.getItem(ACCOUNTING_KEY) !== before) throw new Error('concurrentChange');
    localStorage.setItem(ACCOUNTING_KEY, JSON.stringify(state));
    window.dispatchEvent(new Event('accounting-change'));
    return structuredClone(result);
  }
}
export const accountingRepository = new LocalAccountingRepository();
export function appendEntry(s: AccountingState, input: EntryInput) {
  const normalized = entrySchema.omit({ id: true, createdAt: true }).parse(input);
  const existing = s.entries.find(e => e.source === normalized.source && e.reference === normalized.reference);
  if (existing) {
    const { id: _id, createdAt: _at, ...prior } = existing;
    void _id; void _at;
    if (JSON.stringify(prior) !== JSON.stringify(normalized)) throw new Error('duplicate');
    return existing;
  }
  if (s.periods.some(p => p.start <= normalized.date && normalized.date <= p.end)) throw new Error('closed');
  if (normalized.lines.some(l => !s.accounts.find(a => a.id === l.accountId)?.active)) throw new Error('invalid');
  const entry = { ...normalized, id: crypto.randomUUID(), createdAt: new Date().toISOString() };
  s.entries.push(entry); return entry;
}
export function postEntry(input: EntryInput, repository: AccountingRepository = accountingRepository) {
  return repository.transact(s => appendEntry(s, input));
}
export function reverseEntry(id: string, date: string, reference: string, description: string, repository: AccountingRepository = accountingRepository) {
  const original = repository.read().entries.find(e => e.id === id);
  if (!original || original.source !== 'manual') throw new Error('invalid');
  return postEntry({ date, reference, description, source: 'reversal', actor: '', reversalOf: id, lines: original.lines.map(l => ({ accountId: l.accountId, debitCents: l.creditCents, creditCents: l.debitCents })) }, repository);
}
export function closePeriod(start: string, end: string, repository: AccountingRepository = accountingRepository) {
  repository.transact(s => { s.periods.push({ id: crypto.randomUUID(), start, end, closedAt: new Date().toISOString() }); });
}
export function trialBalance(state: AccountingState, start = '', end = '9999-12-31') {
  return state.accounts.map(account => {
    const lines = state.entries.filter(e => e.date <= end).flatMap(e => e.lines.filter(l => l.accountId === account.id).map(l => ({ ...l, date: e.date })));
    const openingCents = safeSum(lines.filter(l => l.date < start).map(l => l.debitCents - l.creditCents));
    const debitCents = safeSum(lines.filter(l => l.date >= start).map(l => l.debitCents));
    const creditCents = safeSum(lines.filter(l => l.date >= start).map(l => l.creditCents));
    return { account, openingCents, debitCents, creditCents, balanceCents: safeSum([openingCents, debitCents, -creditCents]) };
  });
}
