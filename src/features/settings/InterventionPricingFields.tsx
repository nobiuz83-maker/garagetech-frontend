import { Alert, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import ServiceAutocomplete from '../catalog/ServiceAutocomplete';
import type { InterventionInput } from '../service/service.types';
import { applyServicePricing } from './interventionPricing';
import MoneyField from './MoneyField';
import { formatCurrency } from '../../app/i18n/formatters';
import { hourlyCents } from './money';
export default function InterventionPricingFields({ value, onChange, onError }: {
  value: InterventionInput; onChange: (input: InterventionInput) => void; onError: () => void;
}) {
  const { t } = useTranslation();
  const pricing = value.pricing;
  let estimated: number | null = null;
  try {
    if (pricing) estimated = pricing.method === 'fixed' ? pricing.fixedPriceCents : pricing.method === 'estimate' ? pricing.manualPriceCents : hourlyCents(pricing.appliedHourlyRateCents, pricing.estimatedMinutes);
  } catch { /* Invalid draft is reported on save. */ }
  return <Stack spacing={2}>
    <ServiceAutocomplete required={false} serviceId={value.serviceId} onChange={service => {
      if (service?.id === value.serviceId) return;
      try {
        onChange(service ? applyServicePricing(value, service.id) : { ...value, serviceId: undefined, pricing: undefined, actualMinutes: undefined });
      }
      catch {
        onError();
      }
    }} />
    {pricing && <>
      <Typography>{t('settings:historicalService')}: {pricing.serviceName}</Typography>
      <Typography>{t('settings:method')}: {t(`settings:${pricing.method}`)}</Typography>
      <Typography>{t('settings:estimatedMinutes')}: {pricing.estimatedMinutes}</Typography>
      <Typography>{t('settings:estimatedLabor')}: {estimated === null ? t('settings:pendingEstimate') : formatCurrency(estimated / 100)}</Typography>
      {pricing.method === 'estimate' && pricing.manualPriceCents === null && <Alert severity="info">{t('settings:estimateHint')}</Alert>}
      {pricing.method === 'hourly' && <MoneyField key={`${value.serviceId}-rate`} label={t('settings:appliedRate')} value={pricing.appliedHourlyRateCents} onChange={amount => onChange({ ...value, hourlyRate: (amount ?? NaN) / 100, pricing: { ...pricing, appliedHourlyRateCents: amount ?? NaN } })} />}
      {pricing.method === 'fixed' && <MoneyField key={`${value.serviceId}-fixed`} label={t('settings:appliedFixedPrice')} value={pricing.fixedPriceCents} onChange={amount => onChange({ ...value, pricing: { ...pricing, fixedPriceCents: amount ?? NaN } })} />}
      {pricing.method === 'estimate' && <MoneyField key={`${value.serviceId}-manual`} label={t('settings:manualPrice')} value={pricing.manualPriceCents} nullable onChange={amount => onChange({ ...value, pricing: { ...pricing, manualPriceCents: amount } })} />}
      <TextField label={t('settings:actualMinutes')} type="number" value={Number.isFinite(value.actualMinutes) ? value.actualMinutes : ''} slotProps={{ htmlInput: { min: 0, step: 1 } }} onChange={e => {
        const actualMinutes = e.target.value === '' ? NaN : Number(e.target.value);
        onChange({ ...value, actualMinutes, laborHours: actualMinutes / 60 });
      }} />
      <Alert severity="info">{t('settings:snapshotHint')}</Alert>
    </>}
  </Stack>;
}
