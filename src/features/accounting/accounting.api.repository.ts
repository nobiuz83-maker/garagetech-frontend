import { z } from 'zod';
import { ApiError, requestApi } from '../../app/api/httpClient';
import { workflowHeaders } from '../interventions/intervention.repository';
import type { Account, EntryInput, JournalEntry } from './accounting';

const accountSchema = z.object({
  id: z.string().min(1), number: z.string().min(1), name: z.string().min(1),
  type: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense']), active: z.boolean(),
}).strict();
const journalLineSchema = z.object({
  accountId: z.string().min(1), debitCents: z.number().int().nonnegative().safe(), creditCents: z.number().int().nonnegative().safe(),
}).strict();
const journalEntrySchema = z.object({
  id: z.uuid(), date: z.string(), reference: z.string(), description: z.string(), source: z.string(), actor: z.string(),
  reversalOf: z.uuid().nullable(), createdAt: z.iso.datetime(), lines: z.array(journalLineSchema).min(2),
}).strict();
const accountingPeriodSchema = z.object({
  id: z.uuid(), start: z.string(), end: z.string(), closedAt: z.iso.datetime(),
}).strict();
const journalResponseSchema = z.object({
  data: z.array(journalEntrySchema),
  accounts: z.array(accountSchema),
  periods: z.array(accountingPeriodSchema),
  meta: z.object({ currentPage: z.number().int().positive(), lastPage: z.number().int().positive(), total: z.number().int().nonnegative() }).strict(),
}).strict();
const entryResponseSchema = z.object({ data: journalEntrySchema }).strict();
const periodResponseSchema = z.object({ data: accountingPeriodSchema }).strict();

export interface ApiAccountingJournal {
  accounts: Account[];
  entries: JournalEntry[];
  periods: Array<{ id: string; start: string; end: string; closedAt: string }>;
}

function toJournalEntry(record: z.infer<typeof journalEntrySchema>): JournalEntry {
  const { reversalOf, ...entry } = record;
  return {
    ...entry,
    ...(reversalOf ? { reversalOf } : {}),
  };
}

export async function loadApiAccountingJournal(): Promise<ApiAccountingJournal> {
  const entries: JournalEntry[] = [];
  let expectedTotal: number | undefined;
  let lastPage = 1;
  let page = 1;
  let firstPage: z.infer<typeof journalResponseSchema> | undefined;

  do {
    const parsed = journalResponseSchema.safeParse(await requestApi(
      `/api/v1/accounting/journal?page=${page}`, 'GET', undefined, 'protected', workflowHeaders(),
    ));
    if (!parsed.success || parsed.data.meta.currentPage !== page) throw new ApiError(200, 'api:invalidResponse');
    if (expectedTotal !== undefined && (expectedTotal !== parsed.data.meta.total || lastPage !== parsed.data.meta.lastPage)) {
      throw new ApiError(200, 'api:invalidResponse');
    }
    expectedTotal = parsed.data.meta.total;
    lastPage = parsed.data.meta.lastPage;
    if (page === 1) firstPage = parsed.data;
    entries.push(...parsed.data.data.map(toJournalEntry));
    page += 1;
  } while (page <= lastPage);

  if (entries.length !== expectedTotal || new Set(entries.map((entry) => entry.id)).size !== entries.length) {
    throw new ApiError(200, 'api:invalidResponse');
  }

  if (!firstPage) throw new ApiError(200, 'api:invalidResponse');

  return { accounts: firstPage.accounts, entries, periods: firstPage.periods };
}

export async function postApiJournalEntry(input: EntryInput, entryId: string, idempotencyKey: string): Promise<JournalEntry> {
  if (input.source !== 'manual') throw new ApiError(0, 'api:invalidRequest');
  const parsed = entryResponseSchema.safeParse(await requestApi(
    '/api/v1/accounting/journal',
    'POST',
    {
      id: entryId,
      date: input.date,
      reference: input.reference,
      description: input.description,
      source: input.source,
      lines: input.lines,
    },
    'protected',
    workflowHeaders(idempotencyKey),
  ));
  if (!parsed.success || parsed.data.data.id !== entryId) throw new ApiError(200, 'api:invalidResponse');

  return toJournalEntry(parsed.data.data);
}

export async function closeApiAccountingPeriod(
  start: string,
  end: string,
  periodId: string,
  idempotencyKey: string,
): Promise<ApiAccountingJournal['periods'][number]> {
  const parsed = periodResponseSchema.safeParse(await requestApi(
    '/api/v1/accounting/periods',
    'POST',
    { id: periodId, start, end },
    'protected',
    workflowHeaders(idempotencyKey),
  ));
  if (!parsed.success || parsed.data.data.id !== periodId) throw new ApiError(200, 'api:invalidResponse');

  return parsed.data.data;
}
