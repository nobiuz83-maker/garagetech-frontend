import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, MenuItem, Stack, Tab, Tabs, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getErrorKey } from '../../app/i18n/errors';
import { completeWorkflowOperation, prepareWorkflowOperation } from '../../app/api/pendingWorkflowOperation';
import { ApiError } from '../../app/api/httpClient';
import { formatCurrency } from '../../app/i18n/formatters';
import { closeApiAccountingPeriod, loadApiAccountingJournal, postApiJournalEntry } from './accounting.api.repository';
import type { ApiAccountingJournal } from './accounting.api.repository';
import { safeSum } from './accounting';
import type { Account, EntryInput } from './accounting';
import ServerAccountingBillsPage from './ServerAccountingBillsPage';

type AccountingTab = 'journal' | 'bills' | 'periods' | 'reports';

export default function ServerAccountingJournalPage() {
  const { t } = useTranslation('accounting');
  const [tab, setTab] = useState<AccountingTab>('journal');
  const [journal, setJournal] = useState<ApiAccountingJournal | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [date, setDate] = useState(new Date().toLocaleDateString('en-CA'));
  const [reference, setReference] = useState('');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [debitAccountId, setDebitAccountId] = useState('bank');
  const [creditAccountId, setCreditAccountId] = useState('otherRevenue');
  const [periodStart, setPeriodStart] = useState('');
  const [periodEnd, setPeriodEnd] = useState('');

  async function refreshJournal(): Promise<void> {
    setJournal(await loadApiAccountingJournal());
  }

  useEffect(() => {
    let active = true;
    loadApiAccountingJournal().then((loadedJournal) => {
      if (active) setJournal(loadedJournal);
    }).catch((cause: unknown) => {
      if (active) setError(getErrorKey(cause, 'api:requestFailed'));
    });
    return () => { active = false; };
  }, []);

  const accountsById = useMemo(
    () => new Map((journal?.accounts ?? []).map((account) => [account.id, account])),
    [journal?.accounts],
  );
  const reportRows = useMemo(() => buildTrialBalance(journal?.accounts ?? [], journal?.entries ?? []), [journal]);

  async function run(operation: () => Promise<void>): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await operation();
      await refreshJournal();
    } catch (cause) {
      setError(getErrorKey(cause, 'api:requestFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function saveJournalEntry(): Promise<void> {
    const amountCents = Number(amount);
    if (!date || !reference.trim() || !description.trim() || !Number.isSafeInteger(amountCents) || amountCents <= 0 || debitAccountId === creditAccountId) {
      setError('accounting:error');
      return;
    }
    const entry: EntryInput = {
      date,
      reference: reference.trim(),
      description: description.trim(),
      source: 'manual',
      actor: '',
      lines: [
        { accountId: debitAccountId, debitCents: amountCents, creditCents: 0 },
        { accountId: creditAccountId, debitCents: 0, creditCents: amountCents },
      ],
    };
    const operationName = 'accounting-journal-entry';
    await run(async () => {
      const pending = await prepareWorkflowOperation(operationName, JSON.stringify(entry));
      try {
        await postApiJournalEntry(entry, pending.id, pending.key);
        completeWorkflowOperation(operationName);
        setReference('');
        setDescription('');
        setAmount('');
      } catch (cause) {
        if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) {
          completeWorkflowOperation(operationName);
        }
        throw cause;
      }
    });
  }

  async function closePeriod(): Promise<void> {
    if (!periodStart || !periodEnd || periodEnd < periodStart) {
      setError('accounting:error');
      return;
    }
    const period = { start: periodStart, end: periodEnd };
    const operationName = 'accounting-period-close';
    await run(async () => {
      const pending = await prepareWorkflowOperation(operationName, JSON.stringify(period));
      try {
        await closeApiAccountingPeriod(periodStart, periodEnd, pending.id, pending.key);
        completeWorkflowOperation(operationName);
      } catch (cause) {
        if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) {
          completeWorkflowOperation(operationName);
        }
        throw cause;
      }
    });
  }

  if (!journal) {
    return <Stack spacing={2}>
      <Typography variant="h4">{t('title')}</Typography>
      {error && <Alert severity="error">{t(error)}</Alert>}
    </Stack>;
  }

  return <Stack spacing={2}>
    <Typography variant="h4">{t('title')}</Typography>
    <Alert severity="info">{t('serverJournalSource')}</Alert>
    {error && <Alert severity="error">{t(error, { defaultValue: t('error') })}</Alert>}
    <Tabs value={tab} onChange={(_, selectedTab: AccountingTab) => setTab(selectedTab)}>
      <Tab value="journal" label={t('journal')} />
      <Tab value="bills" label={t('expenses')} />
      <Tab value="periods" label={t('periods')} />
      <Tab value="reports" label={t('ledger')} />
    </Tabs>

    {tab === 'journal' && <>
      <Stack spacing={2} component="form" onSubmit={(event) => { event.preventDefault(); void saveJournalEntry(); }}>
        <TextField required type="date" label={t('date')} value={date} onChange={(event) => setDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField required label={t('reference')} value={reference} onChange={(event) => setReference(event.target.value)} />
        <TextField required label={t('description')} value={description} onChange={(event) => setDescription(event.target.value)} />
        <TextField required select label={t('debit')} value={debitAccountId} onChange={(event) => setDebitAccountId(event.target.value)}>
          {journal.accounts.filter((account) => account.active).map((account) => <MenuItem key={account.id} value={account.id}>{account.number} — {accountName(account, t)}</MenuItem>)}
        </TextField>
        <TextField required select label={t('credit')} value={creditAccountId} onChange={(event) => setCreditAccountId(event.target.value)}>
          {journal.accounts.filter((account) => account.active).map((account) => <MenuItem key={account.id} value={account.id}>{account.number} — {accountName(account, t)}</MenuItem>)}
        </TextField>
        <TextField required label={t('cents')} value={amount} onChange={(event) => setAmount(event.target.value)} slotProps={{ htmlInput: { inputMode: 'numeric' } }} />
        <Button type="submit" variant="contained" disabled={busy}>{t('post')}</Button>
      </Stack>
      <Table>
        <TableHead><TableRow>{['date', 'reference', 'description', 'account', 'debit', 'credit'].map((column) => <TableCell key={column}>{t(column)}</TableCell>)}</TableRow></TableHead>
        <TableBody>{journal.entries.flatMap((entry) => entry.lines.map((line, lineIndex) => <TableRow key={`${entry.id}:${lineIndex}`}>
          <TableCell>{entry.date}</TableCell><TableCell>{entry.reference}</TableCell><TableCell>{entry.description}</TableCell>
          <TableCell>{accountName(accountsById.get(line.accountId), t)}</TableCell>
          <TableCell>{formatCurrency(line.debitCents / 100)}</TableCell>
          <TableCell>{formatCurrency(line.creditCents / 100)}</TableCell>
        </TableRow>))}</TableBody>
      </Table>
    </>}

    {tab === 'bills' && <ServerAccountingBillsPage onChanged={refreshJournal} />}

    {tab === 'periods' && <>
      <Alert severity="info">{t('periodHelp')}</Alert>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <TextField required type="date" label={t('start')} value={periodStart} onChange={(event) => setPeriodStart(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField required type="date" label={t('end')} value={periodEnd} onChange={(event) => setPeriodEnd(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        <Button disabled={busy} onClick={() => void closePeriod()}>{t('close')}</Button>
      </Stack>
      {journal.periods.map((period) => <Typography key={period.id}>{period.start} — {period.end} · {t('closed')}</Typography>)}
    </>}

    {tab === 'reports' && <Table>
      <TableHead><TableRow>{['account', 'debit', 'credit', 'balance'].map((column) => <TableCell key={column}>{t(column)}</TableCell>)}</TableRow></TableHead>
      <TableBody>{reportRows.map((row) => <TableRow key={row.account.id}>
        <TableCell>{row.account.number} — {accountName(row.account, t)}</TableCell>
        <TableCell>{formatCurrency(row.debitCents / 100)}</TableCell>
        <TableCell>{formatCurrency(row.creditCents / 100)}</TableCell>
        <TableCell>{formatCurrency(row.balanceCents / 100)}</TableCell>
      </TableRow>)}</TableBody>
    </Table>}
  </Stack>;
}

function accountName(account: Account | undefined, translate: (key: string, options?: { defaultValue?: string }) => string): string {
  if (!account) return '';
  return translate(`accounts.${account.id}`, { defaultValue: account.name });
}

function buildTrialBalance(accounts: Account[], entries: ApiAccountingJournal['entries']): Array<{
  account: Account; debitCents: number; creditCents: number; balanceCents: number;
}> {
  return accounts.map((account) => {
    const lines = entries.flatMap((entry) => entry.lines.filter((line) => line.accountId === account.id));
    const debitCents = safeSum(lines.map((line) => line.debitCents));
    const creditCents = safeSum(lines.map((line) => line.creditCents));
    return { account, debitCents, creditCents, balanceCents: safeSum([debitCents, -creditCents]) };
  });
}
