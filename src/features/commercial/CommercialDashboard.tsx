import { useState } from 'react';
import { Alert, Box, Button, Card, CardContent, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { commercialRepository, invoiceBalance } from './commercial.repository';
import { totalsFor } from './commercial.math';
import { formatCurrency } from '../../app/i18n/formatters';
import { sumCents } from '../settings/money';
import { exportCommercialBackup, importCommercialBackup } from './commercial.backup';
import { commercialService } from './commercial.service';
export default function CommercialDashboard() {
  const { t } = useTranslation('commercial');

  const [period, setPeriod] = useState('month'), [start, setStart] = useState(''), [end, setEnd] = useState(''), [error, setError] = useState(''), [revision, setRevision] = useState(0);

  void revision;

  let state;

  try {
    state = commercialRepository.read();
  } catch {
    return <Alert severity="error">{t('errors.commercialStorage')}</Alert>;
  }

  const today = new Date(), iso = (d: Date) => d.toLocaleDateString('en-CA'), now = iso(today);

  const from = period === 'today' ? now : period === 'week' ? iso(new Date(today.getFullYear(), today.getMonth(), today.getDate() - ((today.getDay() + 6) % 7))) : period === 'month' ? `${now.slice(0, 7)}-01` : period === 'year' ? `${now.slice(0, 4)}-01-01` : start;

  const to = period === 'custom' ? end : now, inPeriod = (date: string) => (!from || date >= from) && (!to || date <= to);

  const docs = state.documents.filter(d => inPeriod(d.date)), estimates = docs.filter(d => d.kind === 'estimate'), invoices = docs.filter(d => d.kind === 'invoice' && d.status !== 'draft' && d.status !== 'cancelled');

  const values: Record<string, string | number> = { estimatesCreated: estimates.length, estimatesApproved: estimates.filter(d => d.status === 'approved').length, acceptance: `${estimates.length ? Math.round(estimates.filter(d => d.status === 'approved').length / estimates.length * 100) : 0} %`, workOrdersOpen: docs.filter(d => d.kind === 'workOrder' && !['completed', 'invoiced', 'cancelled'].includes(d.status)).length, workOrdersCompleted: docs.filter(d => d.kind === 'workOrder' && ['completed', 'invoiced'].includes(d.status)).length, invoicesIssued: invoices.length, invoicesUnpaid: invoices.filter(d => invoiceBalance(state, d.id).balanceCents > 0).length, receivables: formatCurrency(sumCents(state.documents.filter(d => d.kind === 'invoice' && d.status !== 'draft' && d.status !== 'cancelled').map(d => Math.max(0, invoiceBalance(state, d.id).balanceCents))) / 100), paymentsReceived: formatCurrency((sumCents(state.payments.filter(p => inPeriod(p.date)).map(p => p.amountCents)) - sumCents(state.refunds.filter(r => inPeriod(r.date)).map(r => r.amountCents))) / 100), sales: formatCurrency(sumCents(invoices.map(d => totalsFor(d).subtotalCents)) / 100), taxes: formatCurrency(sumCents(invoices.map(d => sumCents([totalsFor(d).gstCents, totalsFor(d).qstCents]))) / 100) };

  return <Stack spacing={2} sx={{ mt: 3 }}>

    <Typography variant="h5">{t('dashboard')}</Typography>

    <Alert severity="info">{t('dashboardHint')}</Alert>{error && <Alert severity="error">{t(`errors.${error}`, { defaultValue: t('errors.operationFailed') })}</Alert>}

    <TextField select label={t('period')} value={period} onChange={e => setPeriod(e.target.value)}>{['today', 'week', 'month', 'year', 'custom'].map(p => <MenuItem key={p} value={p}>{t(p)}</MenuItem>)}</TextField>{period === 'custom' && <Stack direction="row" spacing={1}>

      <TextField type="date" label={t('from')} slotProps={{ inputLabel: { shrink: true } }} value={start} onChange={e => setStart(e.target.value)} />

      <TextField type="date" label={t('to')} slotProps={{ inputLabel: { shrink: true } }} value={end} onChange={e => setEnd(e.target.value)} />

    </Stack>}

    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)', lg: 'repeat(4,1fr)' }, gap: 2 }}>{Object.entries(values).map(([k, v]) => <Card key={k}>

      <CardContent>

        <Typography>{t(`metrics.${k}`)}</Typography>

        <Typography variant="h5">{v}</Typography>

      </CardContent>

    </Card>)}</Box>

    <Typography variant="h6">{t('numbering')}</Typography>

    <Alert severity="info">{t('numberingHint')}</Alert>

    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>{(['estimate', 'workOrder', 'invoice', 'creditNote'] as const).map(k => <TextField key={`${k}-${revision}`} label={t(k)} defaultValue={state.prefixes[k]} onBlur={e => {
      try {
        commercialService.configurePrefixes({ ...commercialRepository.read().prefixes, [k]: e.target.value.trim().toUpperCase() });

        setError('');
      } catch {
        setError('prefixInvalid');
      }
    }} />)}</Stack>

    <Stack direction="row" spacing={1}>

      <Button onClick={() => {
        const url = URL.createObjectURL(new Blob([exportCommercialBackup()], { type: 'application/json' }));

        const a = document.createElement('a');

        a.href = url;

        a.download = `vicartech-commercial-${now}.json`;

        a.click();

        URL.revokeObjectURL(url);
      }}>{t('export')}</Button>

      <Button component="label">
        {t('import')}

        <input hidden type="file" accept="application/json" onChange={async e => {
          try {
            const file = e.target.files?.[0];

            if (file && window.confirm(t('importHint'))) {
              importCommercialBackup(await file.text());

              setRevision(n => n + 1);

              setError('');
            }
          } catch (err) {
            setError((err as Error).message);
          }
        }} />

      </Button>

    </Stack>

  </Stack>;
}
