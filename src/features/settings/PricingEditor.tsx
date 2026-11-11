import { useState } from 'react';
import { Alert, Button, MenuItem, Stack, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import MoneyField from './MoneyField';
import { validateServicePrice } from './settings.validation';
import type { ServicePricing } from './settings.types';
export default function PricingEditor({ value, onChange, submitted = false }: { value: ServicePricing; onChange: (price: ServicePricing) => void; submitted?: boolean }) {
  const { t } = useTranslation();
  const [touched, setTouched] = useState<string[]>([]);
  const issues = validateServicePrice(value);
  const id = (path: string) => `price-${value.serviceId}-${path}`;
  const field = (path: string, hint?: string) => {
    const issue = (submitted || touched.includes(path)) ? issues.find(i => i.path === path) : undefined;
    return { id: id(path), error: !!issue, helperText: issue ? t(`settingsValidation:${issue.key}`) : hint, onBlur: () => setTouched(old => old.includes(path) ? old : [...old, path]) };
  };
  return <Stack spacing={2}>
    {submitted && issues.length > 0 && <Alert severity="error">{t('settingsValidation:pricingSummary')}{issues.map(issue => <Button key={issue.path} onClick={() => document.getElementById(id(issue.path))?.focus()}>{t(`settings:${issue.path === 'fixedPriceCents' ? 'fixedPrice' : issue.path === 'hourlyRateCents' ? 'specificRate' : issue.path}`)} : {t(`settingsValidation:${issue.key}`)}</Button>)}</Alert>}
    <TextField {...field('method')} select label={t('settings:method')} value={value.method} onChange={e => onChange({ ...value, method: e.target.value as ServicePricing['method'] })}>
      {['fixed', 'hourly', 'estimate'].map(method => <MenuItem value={method} key={method}>{t(`settings:${method}`)}</MenuItem>)}
    </TextField>
    {(value.method === 'fixed' || issues.some(i => i.path === 'fixedPriceCents')) && <MoneyField {...field('fixedPriceCents')} deferValidation label={t('settings:fixedPrice')} value={value.fixedPriceCents} onChange={amount => onChange({ ...value, fixedPriceCents: amount ?? NaN })} />}
    {(value.method === 'hourly' || issues.some(i => i.path === 'hourlyRateCents')) && <MoneyField {...field('hourlyRateCents', t('settings:inheritRate'))} deferValidation label={t('settings:specificRate')} value={value.hourlyRateCents} nullable onChange={amount => onChange({ ...value, hourlyRateCents: amount })} />}
    <TextField {...field('estimatedMinutes')} label={t('settings:estimatedMinutes')} type="number" value={Number.isFinite(value.estimatedMinutes) ? value.estimatedMinutes : ''} slotProps={{ htmlInput: { min: 1, max: 1439, step: 1 } }} onChange={e => onChange({ ...value, estimatedMinutes: e.target.value === '' ? NaN : Number(e.target.value) })} />
  </Stack>;
}
