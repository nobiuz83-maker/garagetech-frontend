import { useState } from 'react';
import { Box, Button, MenuItem, Stack, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
export interface FinanceField { key: string; type?: 'date' | 'number' | 'text'; options?: { value: string; label: string }[]; optional?: boolean; initial?: string }
export default function FinanceForm({ fields, submit, onSubmit }: { fields: FinanceField[]; submit: string; onSubmit: (values: Record<string, string>) => void }) {
  const { t } = useTranslation('accounting');
  const [values, setValues] = useState<Record<string, string>>({});
  return <Box component="form" onSubmit={e => { e.preventDefault(); onSubmit(Object.fromEntries(fields.map(f => [f.key, values[f.key] ?? f.initial ?? '']))); }}>
    <Stack sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
      {fields.map(f => <TextField key={f.key} fullWidth required={!f.optional} label={t(f.key)} type={f.type ?? 'text'} select={!!f.options} value={values[f.key] ?? f.initial ?? ''} onChange={e => setValues(v => ({ ...v, [f.key]: e.target.value }))} slotProps={{ inputLabel: { shrink: f.type === 'date' || !!f.options ? true : undefined }, htmlInput: f.type === 'number' ? { min: 0, step: 'any' } : undefined }}>{f.options?.map(o => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}</TextField>)}
      <Button type="submit" variant="contained">{t(submit)}</Button>
    </Stack>
  </Box>;
}
