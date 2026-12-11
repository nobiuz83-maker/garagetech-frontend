import FinanceWorkspace from './FinanceWorkspace';
import { financeTabs } from './finance.tabs';
import type { FinanceTab } from './finance.tabs';
import { useEffect, useState } from 'react';
import { Alert, Box, Button, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { accountingRepository, closePeriod, postEntry, reverseEntry, trialBalance } from './accounting';
import type { AccountingState } from './accounting';
import { focusFirstInvalidField } from '../../app/forms/fieldValidation';
import ServerAccountingJournalPage from './ServerAccountingJournalPage';

export default function AccountingPage() {
  if (import.meta.env.VITE_WORKFLOW_API === 'true') return <ServerAccountingJournalPage />;
  return <LocalAccountingPage />;
}

function LocalAccountingPage() {
  const { t, i18n } = useTranslation('accounting');
  const [state, setState] = useState<AccountingState | null>(null);
  const [error, setError] = useState(false);
  const [tab, setTab] = useState('overview');
  const [start, setStart] = useState(''); const [end, setEnd] = useState('');
  const [date, setDate] = useState(''); const [reference, setReference] = useState('');
  const [description, setDescription] = useState(''); const [amount, setAmount] = useState('');
  const [debit, setDebit] = useState('bank'); const [credit, setCredit] = useState('capital');
  const [journalSubmitted, setJournalSubmitted] = useState(false);
  const journalFieldErrors = {
    date: !date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)),
    reference: !reference.trim(),
    description: !description.trim(),
    amount: !/^\d+$/.test(amount) || !Number.isSafeInteger(Number(amount)) || Number(amount) <= 0,
    debit: debit === credit,
    credit: debit === credit,
  };
  useEffect(() => { if (journalSubmitted && Object.values(journalFieldErrors).some(Boolean)) focusFirstInvalidField(); }, [journalSubmitted, date, reference, description, amount, debit, credit]);
  useEffect(() => {
    const load = () => { try { setState(accountingRepository.read()); setError(false); } catch { setError(true); } };
    load(); window.addEventListener('accounting-change', load); window.addEventListener('storage', load);
    return () => { window.removeEventListener('accounting-change', load); window.removeEventListener('storage', load); };
  }, []);
  const run = (action: () => void) => { try { action(); setError(false); } catch { setError(true); } };
  const money = (n: number) => new Intl.NumberFormat(i18n.language, { style: 'currency', currency: 'CAD' }).format(n / 100);
  const name = (id: string) => t(`accounts.${id}`, { defaultValue: state?.accounts.find(a => a.id === id)?.name ?? id });
  const fieldDate = (label: string, value: string, change: (v: string) => void) => <TextField type="date" label={t(label)} value={value} onChange={e => change(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />;
  return <Stack spacing={3}>
    <Typography variant="h4">{t('title')}</Typography>
    <Alert severity="info">{t('scope')}</Alert><Alert severity="warning">{t('local')}</Alert>
    {error && <Alert severity="error">{t('error')}</Alert>}
    <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1 }}>{[...financeTabs, 'journal', 'ledger', 'chart', 'periods'].map(v => <Button key={v} variant={tab === v ? 'contained' : 'outlined'} onClick={() => setTab(v)}>{t(v)}</Button>)}</Stack>
    {financeTabs.includes(tab as FinanceTab) ? <FinanceWorkspace key={tab} tab={tab as FinanceTab} /> : state && <>
      <Stack direction="row" sx={{ flexWrap: "wrap", gap: 2 }}>{fieldDate('start', start, setStart)}{fieldDate('end', end, setEnd)}</Stack>
      {tab === 'journal' && <>
        <Box component="form" noValidate onSubmit={e => { e.preventDefault(); setJournalSubmitted(true); if (Object.values(journalFieldErrors).some(Boolean)) return; run(() => {
          if (!/^\d+$/.test(amount) || !Number.isSafeInteger(Number(amount)) || Number(amount) <= 0 || debit === credit) throw new Error('invalid');
          postEntry({ date, reference, description, source: 'manual', actor: '', lines: [{ accountId: debit, debitCents: Number(amount), creditCents: 0 }, { accountId: credit, debitCents: 0, creditCents: Number(amount) }] });
          setReference(''); setDescription(''); setAmount('');
        }); }}>
          <Stack spacing={2}>
            <TextField required type="date" label={t('date')} error={journalSubmitted && journalFieldErrors.date} helperText={journalSubmitted && journalFieldErrors.date ? t('validation:required') : undefined} value={date} onChange={e => setDate(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
            <TextField required label={t('reference')} error={journalSubmitted && journalFieldErrors.reference} helperText={journalSubmitted && journalFieldErrors.reference ? t('validation:required') : undefined} value={reference} onChange={e => setReference(e.target.value)} />
            <TextField required label={t('description')} error={journalSubmitted && journalFieldErrors.description} helperText={journalSubmitted && journalFieldErrors.description ? t('validation:required') : undefined} value={description} onChange={e => setDescription(e.target.value)} />
            <TextField required label={t('cents')} error={journalSubmitted && journalFieldErrors.amount} helperText={journalSubmitted && journalFieldErrors.amount ? t('validation:amount') : undefined} value={amount} onChange={e => setAmount(e.target.value)} slotProps={{ htmlInput: { inputMode: 'numeric' } }} />
            {([{ label: 'debit', value: debit, change: setDebit }, { label: 'credit', value: credit, change: setCredit }]).map(f => <TextField key={f.label} select label={t(f.label)} error={journalSubmitted && journalFieldErrors[f.label as 'debit' | 'credit']} helperText={journalSubmitted && journalFieldErrors[f.label as 'debit' | 'credit'] ? t('validation:serverField') : undefined} value={f.value} onChange={e => f.change(e.target.value)}>{state.accounts.filter(a => a.active).map(a => <MenuItem key={a.id} value={a.id}>{a.number} — {name(a.id)}</MenuItem>)}</TextField>)}
            <Button type="submit" variant="contained">{t('post')}</Button>
          </Stack>
        </Box>
        {state.entries.filter(e => (!start || e.date >= start) && (!end || e.date <= end)).map(e => <Paper key={e.id} sx={{ p: 2 }}><Typography>{e.date} · {e.reference} · {e.description}</Typography>{e.lines.map((l, i) => <Typography key={i}>{name(l.accountId)} · {t('debit')}: {money(l.debitCents)} · {t('credit')}: {money(l.creditCents)}</Typography>)}<Button disabled={e.source !== 'manual' || !date || !reference || !description || state.entries.some(v => v.reversalOf === e.id)} onClick={() => run(() => { reverseEntry(e.id, date, reference, description); })}>{t('reverse')}</Button></Paper>)}
      </>}
      {(tab === 'ledger' || tab === 'chart') && <TableContainer component={Paper}><Table><TableHead><TableRow>{['account', 'opening', 'debit', 'credit', 'balance'].map(k => <TableCell key={k}>{t(k)}</TableCell>)}</TableRow></TableHead><TableBody>{trialBalance(state, start, end || undefined).map(r => <TableRow key={r.account.id}><TableCell>{r.account.number} — {name(r.account.id)}</TableCell>{[r.openingCents, r.debitCents, r.creditCents, r.balanceCents].map((v, i) => <TableCell key={i}>{money(v)}</TableCell>)}</TableRow>)}</TableBody></Table></TableContainer>}
      {tab === 'periods' && <><Alert severity="info">{t('periodHelp')}</Alert><Button disabled={!start || !end} onClick={() => { if (window.confirm(t('confirmClose'))) run(() => closePeriod(start, end)); }}>{t('close')}</Button>{state.periods.map(p => <Typography key={p.id}>{p.start} — {p.end} · {t('closed')}</Typography>)}</>}
    </>}
  </Stack>;
}
