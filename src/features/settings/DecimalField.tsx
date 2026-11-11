import { useState } from 'react';
import { TextField } from '@mui/material';
export default function DecimalField({ value, onChange, ...props }: { value: number; onChange: (value: number) => void; id?: string; label: string; error?: boolean; helperText?: string; onBlur?: () => void }) {
  const [text, setText] = useState(Number.isFinite(value) ? String(value) : '');
  return <TextField {...props} value={text} slotProps={{ htmlInput: { inputMode: 'decimal' } }} onChange={e => {
    setText(e.target.value);
    const raw = e.target.value.trim().replace(',', '.');
    onChange(/^[+-]?\d+(\.\d+)?$/.test(raw) ? Number(raw) : NaN);
  }} />;
}
