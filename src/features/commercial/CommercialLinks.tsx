import { Alert, Button, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { commercialRepository, invoiceBalance } from './commercial.repository';
import { formatCurrency } from '../../app/i18n/formatters';
export default function CommercialLinks({ clientId, vehicleId, appointmentId, interventionId }: { clientId?: string; vehicleId?: string; appointmentId?: string; interventionId?: string }) {
  const { t } = useTranslation('commercial');

  const filters = new URLSearchParams(Object.entries({ clientId, vehicleId, appointmentId, interventionId }).filter((p): p is [string, string] => !!p[1]));

  let state;

  try {
    state = commercialRepository.read();
  } catch {
    return <Alert severity="error">{t('errors.commercialStorage')}</Alert>;
  }

  const docs = state.documents.filter(d => (!clientId || d.clientId === clientId) && (!vehicleId || d.vehicleId === vehicleId) && (!appointmentId || d.appointmentId === appointmentId) && (!interventionId || d.interventionId === interventionId));

  const balance = docs.filter(d => d.kind === 'invoice' && d.status !== 'draft' && d.status !== 'cancelled').reduce((n, d) => n + BigInt(Math.max(0, invoiceBalance(state, d.id).balanceCents)), 0n);

  return <Stack spacing={1} sx={{ mt: 2 }}>

    <Typography>{t('commercialHistory')} · {t('balance')}: {formatCurrency(Number(balance) / 100)}</Typography>

    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>{[['estimate', 'estimates'], ['workOrder', 'work-orders'], ['invoice', 'invoices'], ['payments', 'payments']].map(([kind, path]) => <Button size="small" key={kind} href={`/${path}?${filters}`}>{t(kind)}</Button>)}</Stack>
    {(appointmentId || interventionId) && <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>{[['createEstimate', 'estimates'], ['createWorkOrder', 'work-orders'], ['createInvoice', 'invoices']].map(([key, path]) => <Button key={key} href={`/${path}?source=${interventionId ? 'intervention' : 'appointment'}&sourceId=${interventionId || appointmentId}`}>{t(key)}</Button>)}</Stack>}

  </Stack>;
}
