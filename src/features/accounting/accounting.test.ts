// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createTestStorage } from '../../test/storage';
import { ACCOUNTING_KEY, accountingRepository as repo, closePeriod, emptyAccounting, postEntry, reverseEntry, trialBalance, validateAccounting } from './accounting';
import type { EntryInput } from './accounting';
const input = (): EntryInput => ({ date: '2026-01-01', reference: 'OPEN-1', source: 'manual', actor: '', description: 'Owner contribution', lines: [{ accountId: 'bank', debitCents: 10000, creditCents: 0 }, { accountId: 'capital', debitCents: 0, creditCents: 10000 }] });
beforeEach(() => vi.stubGlobal('localStorage', createTestStorage()));
afterEach(() => vi.unstubAllGlobals());
it('posts balanced entries once and rejects conflicting duplicate events', () => {
  const first = postEntry(input()); expect(postEntry(input()).id).toBe(first.id);
  expect(() => postEntry({ ...input(), description: 'changed' })).toThrow('duplicate');
  expect(repo.read().entries).toHaveLength(1);
});
it('rejects unbalanced entries without changing storage', () => {
  const entry = input(); entry.lines[0].debitCents++;
  expect(() => postEntry(entry)).toThrow('unbalanced'); expect(localStorage.getItem(ACCOUNTING_KEY)).toBeNull();
});
it('rejects fractional cents, invalid dates, unknown and inactive accounts', () => {
  for (const value of [1.5, -1, Number.MAX_SAFE_INTEGER + 1]) { const e = input(); e.lines[0].debitCents = value; expect(() => postEntry(e)).toThrow(); }
  expect(() => postEntry({ ...input(), date: '2026-02-30' })).toThrow();
  const e = input(); e.lines[0].accountId = 'missing'; expect(() => postEntry(e)).toThrow();
  repo.transact(s => { s.accounts[0].active = false; }); expect(() => postEntry(input())).toThrow();
});
it('preserves entries, closes periods, and permits a documented reversal in an open period', () => {
  const e = postEntry(input()); closePeriod('2026-01-01', '2026-01-31');
  expect(() => postEntry({ ...input(), reference: 'late' })).toThrow('closed');
  expect(() => repo.transact(s => { s.entries[0].description = 'silent edit'; })).toThrow('immutable');
  expect(() => repo.transact(s => { s.entries = []; })).toThrow('immutable');
  expect(() => reverseEntry(e.id, '2026-01-02', 'R1', 'Correction')).toThrow('closed');
  reverseEntry(e.id, '2026-02-01', 'R1', 'Correction');
  expect(trialBalance(repo.read()).every(r => r.balanceCents === 0)).toBe(true);
  expect(() => reverseEntry(e.id, '2026-02-02', 'R2', 'Again')).toThrow();
});
it('computes opening and period movements separately', () => {
  postEntry(input()); const bank = trialBalance(repo.read(), '2026-02-01')[0];
  expect(bank.openingCents).toBe(10000); expect(bank.debitCents).toBe(0); expect(bank.balanceCents).toBe(10000);
});
it('refuses corrupt or future-version storage without overwriting it', () => {
  localStorage.setItem(ACCOUNTING_KEY, '{broken'); expect(() => repo.read()).toThrow();
  expect(() => postEntry(input())).toThrow(); expect(localStorage.getItem(ACCOUNTING_KEY)).toBe('{broken');
  expect(() => validateAccounting({ ...emptyAccounting(), version: 2 })).toThrow();
});
it('rejects overlapping periods and safe-integer overflow', () => {
  closePeriod('2026-01-01', '2026-01-31'); expect(() => closePeriod('2026-01-31', '2026-02-28')).toThrow();
  const e = input(); e.date = '2026-02-01'; e.lines = [...e.lines, ...e.lines].map(l => ({ ...l, debitCents: l.debitCents ? Number.MAX_SAFE_INTEGER : 0, creditCents: l.creditCents ? Number.MAX_SAFE_INTEGER : 0 }));
  expect(() => postEntry(e)).toThrow('invalid');
});
