import { useEffect, useState } from 'react';
import { Alert, Button, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { listReceipts, removeReceipt, saveReceipt } from './finance.attachments';
import type { ReceiptFile } from './finance.attachments';
export default function BillAttachments({ billId, onError }: { billId: string; onError: () => void }) {
  const { t } = useTranslation('accounting'); const [files, setFiles] = useState<ReceiptFile[]>([]);
  useEffect(() => { let active = true; listReceipts(billId).then(rows => { if (active) setFiles(rows); }).catch(onError); return () => { active = false; }; }, [billId, onError]);
  const load = () => listReceipts(billId).then(setFiles);
  const input = (id?: string) => <Button component="label">{t(id ? 'replaceReceipt' : 'addReceipt')}<input hidden type="file" accept="application/pdf,image/jpeg,image/png" onChange={e => { const f = e.target.files?.[0]; if (f) saveReceipt(billId, f, id).then(load).catch(onError); e.target.value = ''; }} /></Button>;
  const open = (r: ReceiptFile, download: boolean) => { const url = URL.createObjectURL(r.blob), a = document.createElement('a'); a.href = url; if (download) a.download = r.name; else { a.target = '_blank'; a.rel = 'noopener noreferrer'; } a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); };
  return <Stack spacing={1}><Typography variant="h6">{t('receipts')}</Typography><Alert severity="info">{t('receiptHelp')}</Alert>{input()}{files.map(f => <Stack key={f.id} direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}><Typography>{f.name}</Typography><Button onClick={() => open(f, false)}>{t('view')}</Button><Button onClick={() => open(f, true)}>{t('download')}</Button>{input(f.id)}<Button onClick={() => { if (window.confirm(t('confirmRemoveReceipt'))) removeReceipt(f.id).then(load).catch(onError); }}>{t('remove')}</Button></Stack>)}</Stack>;
}
