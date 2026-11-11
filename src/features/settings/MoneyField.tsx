import { useState } from 'react';
import { TextField } from '@mui/material';
import { toCents } from './money';
export default function MoneyField({ label, value, onChange, nullable = false, disabled = false, helperText, error, id, onBlur, deferValidation = false }: {
  label: string; value: number | null; onChange: (value: number | null) => void; nullable?: boolean; disabled?: boolean; helperText?: string; error?: boolean; id?: string; onBlur?: () => void; deferValidation?: boolean;
}) {
  const [text, setText] = useState(value === null ? '' : Number.isFinite(value) ? Number.isSafeInteger(value)?(value / 100).toFixed(2):String(value / 100) : '');
  const [invalid, setInvalid] = useState(false);
  return <TextField disabled={disabled} label={label} value={text} id={id} onBlur={onBlur} error={error ?? (!deferValidation && invalid)} helperText={helperText}
    slotProps={{ htmlInput: { inputMode: 'decimal' } }} onChange={event => {
      const next = event.target.value;
      setText(next);
      try {
        const amount = !next.trim() && nullable ? null : toCents(next.replace(',', '.'));
        setInvalid(false);
        onChange(amount);
      } catch {
        setInvalid(true);
        try { onChange(/^-[0-9]+([.,][0-9]{1,2})?$/.test(next) ? -toCents(next.slice(1).replace(',', '.')) : NaN); } catch { onChange(NaN); }
      }
    }} />;
}
