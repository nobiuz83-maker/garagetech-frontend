import { useEffect, useState } from 'react';
import { Box, Button, MenuItem, Stack, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { focusFirstInvalidField } from '../../app/forms/fieldValidation';
export interface FinanceField { key: string; type?: 'date' | 'number' | 'text'; options?: { value: string; label: string }[]; optional?: boolean; initial?: string }
export default function FinanceForm({ fields, submit, onSubmit }: { fields: FinanceField[]; submit: string; onSubmit: (values: Record<string, string>) => void }) {
  const { t } = useTranslation('accounting');
  const [values, setValues] = useState<Record<string, string>>({});
  const [submitted, setSubmitted] = useState(false);
  const resolvedValues = Object.fromEntries(fields.map(field => [field.key, values[field.key] ?? field.initial ?? '']));
  const fieldErrors = Object.fromEntries(fields.filter(field => !field.optional && !resolvedValues[field.key].trim()).map(field => [field.key, t('validation:required')]));
  useEffect(() => { if (submitted && Object.keys(fieldErrors).length) focusFirstInvalidField(); }, [submitted, fieldErrors]);
  return <Box component="form" noValidate onSubmit={event => { event.preventDefault(); setSubmitted(true); if (Object.keys(fieldErrors).length) return; onSubmit(resolvedValues); }}>
    <Stack sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
      {fields.map(field => <TextField key={field.key} fullWidth required={!field.optional} error={submitted && !!fieldErrors[field.key]} helperText={submitted ? fieldErrors[field.key] : undefined} label={t(field.key)} type={field.type ?? 'text'} select={!!field.options} value={resolvedValues[field.key]} onChange={event => { setValues(currentValues => ({ ...currentValues, [field.key]: event.target.value })); }} slotProps={{ inputLabel: { shrink: field.type === 'date' || !!field.options ? true : undefined }, htmlInput: { ...(field.type === 'number' ? { min: 0, step: 'any' } : {}), 'aria-invalid': submitted && !!fieldErrors[field.key] } }}>{field.options?.map(option => <MenuItem key={option.value} value={option.value}>{option.label}</MenuItem>)}</TextField>)}
      <Button type="submit" variant="contained">{t(submit)}</Button>
    </Stack>
  </Box>;
}
