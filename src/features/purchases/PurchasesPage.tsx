import { useCommerceData } from '../inventory/commerce.hooks';
import { useEffect, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getInventory } from '../inventory/inventory.storage';
import { getProducts } from '../products/product.storage';
import { getSuppliers } from '../suppliers/supplier.storage';
import { savePurchase, receivePurchase, cancelPurchase, saveSupplierReturn, purchaseTotals } from './purchase.service';
import type { PurchaseOrder, PurchaseReceipt, SupplierReturn } from '../inventory/inventory.types';
import { CommerceTable, CommerceNotice, ConfirmAction } from '../inventory/CommerceUI';
import MoneyField from '../settings/MoneyField';
import QuantityField from '../inventory/QuantityField';
import { dateKey } from '../appointments/calendar.utils';
import { formatCurrency } from '../../app/i18n/formatters';
import { focusFirstInvalidField } from '../../app/forms/fieldValidation';
import { isInterventionApiEnabled } from '../interventions/intervention.repository';
import ServerPurchasesPage from './ServerPurchasesPage';
const read = () => ({ state: getInventory(), products: getProducts(), suppliers: getSuppliers() });
type OrderDraft = Omit<PurchaseOrder, 'id' | 'number' | 'createdAt' | 'updatedAt'>;
type ReceiptDraft = Omit<PurchaseReceipt, 'id' | 'lines'> & { lines: Omit<PurchaseReceipt['lines'][number], 'allocatedShippingCents'>[] };
export default function PurchasesPage() {
  return isInterventionApiEnabled ? <ServerPurchasesPage /> : <LocalPurchasesPage />;
}

function LocalPurchasesPage() {
  const { t } = useTranslation();
  const store = useCommerceData(read);
  const data = store.data;
  const [tab, setTab] = useState(0);
  const [draft, setDraft] = useState<OrderDraft | null>(null);
  const [editing, setEditing] = useState<string>();
  const [receipt, setReceipt] = useState<ReceiptDraft | null>(null);
  const [returnDraft, setReturnDraft] = useState<SupplierReturn | null>(null);
  const [confirm, setConfirm] = useState<'receive' | 'return' | string | null>(null);
  const [search, setSearch] = useState('');
  const [submittedOrder, setSubmittedOrder] = useState(false);
  const [submittedReceipt, setSubmittedReceipt] = useState(false);
  const [submittedReturn, setSubmittedReturn] = useState(false);
  const [orderValidationAttempt, setOrderValidationAttempt] = useState(0);
  const isValidDate = (date: string) => /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
  const orderFieldError = (fieldName: string) => {
    if (!submittedOrder || !draft) return false;
    if (fieldName === 'supplierId') return !draft.supplierId || !data?.suppliers.some(supplier => supplier.id === draft.supplierId && supplier.active);
    if (fieldName === 'date') return !isValidDate(draft.date);
    if (fieldName === 'expectedDate') return Boolean(draft.expectedDate) && (!isValidDate(draft.expectedDate) || draft.expectedDate < draft.date);
    if (fieldName === 'lines') return draft.lines.length === 0;
    const lineMatch = fieldName.match(/^lines\.(\d+)\.(productId|quantityUnits|unitPriceCents|discountCents)$/);
    if (!lineMatch) return false;
    const line = draft.lines[Number(lineMatch[1])];
    if (!line) return false;
    if (lineMatch[2] === 'productId') return !line.productId || !data?.products.some(product => product.id === line.productId && product.active);
    if (lineMatch[2] === 'quantityUnits') return !Number.isSafeInteger(line.quantityUnits) || line.quantityUnits <= 0;
    if (lineMatch[2] === 'unitPriceCents') return !Number.isSafeInteger(line.unitPriceCents) || line.unitPriceCents < 0;
    return !Number.isSafeInteger(line.discountCents) || line.discountCents < 0 || line.discountCents > line.quantityUnits * line.unitPriceCents / 1000;
  };
  const orderFieldHelperText = (fieldName: string) => orderFieldError(fieldName) ? t('validation:serverField') : undefined;
  const receiptFieldError = (fieldName: string) => {
    if (!submittedReceipt || !receipt) return false;
    if (fieldName === 'reference') return !receipt.reference.trim() || Boolean(data?.state.receipts.some(existingReceipt => existingReceipt.reference.toLowerCase() === receipt.reference.trim().toLowerCase()));
    if (fieldName === 'date') return !isValidDate(receipt.date);
    if (fieldName === 'locationId') return !data?.state.locations.some(location => location.id === receipt.locationId && location.active);
    if (fieldName === 'lines') return !receipt.lines.some(line => Number.isSafeInteger(line.quantityUnits) && line.quantityUnits > 0);
    const lineMatch = fieldName.match(/^lines\.(\d+)\.(quantityUnits|unitCostCents)$/);
    if (!lineMatch) return false;
    const line = receipt.lines[Number(lineMatch[1])];
    if (!line) return false;
    return lineMatch[2] === 'quantityUnits'
      ? !Number.isSafeInteger(line.quantityUnits) || line.quantityUnits <= 0
      : !Number.isSafeInteger(line.unitCostCents) || line.unitCostCents < 0;
  };
  const returnFieldError = (fieldName: string) => {
    if (!submittedReturn || !returnDraft) return false;
    if (fieldName === 'number') return !returnDraft.number.trim() || Boolean(data?.state.returns.some(existingReturn => existingReturn.id !== returnDraft.id && existingReturn.number === returnDraft.number));
    if (fieldName === 'receiptId') return !data?.state.receipts.some(existingReceipt => existingReceipt.id === returnDraft.receiptId);
    if (fieldName === 'productId') return !returnDraft.productId || !data?.products.some(product => product.id === returnDraft.productId);
    if (fieldName === 'quantityUnits') return !Number.isSafeInteger(returnDraft.quantityUnits) || returnDraft.quantityUnits <= 0;
    if (fieldName === 'creditCents') return !Number.isSafeInteger(returnDraft.creditCents) || returnDraft.creditCents < 0;
    if (fieldName === 'locationId') return returnDraft.status !== 'draft' && !data?.state.locations.some(location => location.id === returnDraft.locationId && location.active);
    return false;
  };
  const requiredHelperText = (invalid: boolean) => invalid ? t('validation:required') : undefined;
  useEffect(() => {
    if (orderValidationAttempt > 0 && draft && ['supplierId', 'date', 'expectedDate', 'lines', ...draft.lines.flatMap((_, index) => [`lines.${index}.productId`, `lines.${index}.quantityUnits`, `lines.${index}.unitPriceCents`, `lines.${index}.discountCents`])].some(orderFieldError)) focusFirstInvalidField();
  }, [orderValidationAttempt]);
  useEffect(() => {
    if (submittedReceipt && receipt && ['reference', 'date', 'locationId', 'lines', ...receipt.lines.flatMap((_, index) => [`lines.${index}.quantityUnits`, `lines.${index}.unitCostCents`])].some(receiptFieldError)) focusFirstInvalidField();
  }, [submittedReceipt, receipt]);
  useEffect(() => {
    if (submittedReturn && returnDraft && ['number', 'receiptId', 'productId', 'quantityUnits', 'creditCents', 'locationId'].some(returnFieldError)) focusFirstInvalidField();
  }, [submittedReturn, returnDraft]);
  let preview: number | null = null;
  try {
    if (draft) preview = purchaseTotals(draft).totalCents;
  } catch {/* Invalid drafts are reported on save. */ }
  const productName = (id: string) => data?.products.find(p => p.id === id)?.name ?? id;
  function newReturn() {
    setReturnDraft({ id: '', number: `RET-${Date.now()}`, receiptId: data?.state.receipts[0]?.id ?? '', productId: '', quantityUnits: 1000, reason: '', status: 'draft', creditCents: 0, locationId: data?.state.locations[0]?.id ?? '' });
  }
  return <Stack spacing={2}>
    <Typography variant="h5">{t('commerce:purchases')}</Typography>
    <CommerceNotice {...store} onClose={store.clear} />
    <Tabs value={tab} onChange={(_, v: number) => setTab(v)}>{['orders', 'receipts', 'supplierReturns'].map(k => <Tab key={k} label={t(`commerce:${k}`)} />)}</Tabs>
    {tab === 0 && <><Button variant="contained" onClick={() => {
      setDraft({ supplierId: '', date: dateKey(new Date()), expectedDate: '', lines: [], shippingCents: 0, taxesCents: 0, notes: '', status: 'draft', acquisitionAllocation: 'value' });
      setEditing(undefined);
      setSubmittedOrder(false);
    }}>{t('commerce:addOrder')}</Button><TextField label={t('commerce:search')} value={search} onChange={e => setSearch(e.target.value)} /><CommerceTable rows={(data?.state.orders ?? []).filter(o => `${o.number} ${data?.suppliers.find(s => s.id === o.supplierId)?.tradeName}`.toLowerCase().includes(search.toLowerCase()))} columns={[{ key: 'number', label: 'commerce:number', value: o => o.number }, { key: 'supplier', label: 'commerce:supplier', value: o => data?.suppliers.find(s => s.id === o.supplierId)?.tradeName ?? '' }, { key: 'date', label: 'commerce:date', value: o => o.date }, { key: 'expected', label: 'commerce:expectedDate', value: o => o.expectedDate }, { key: 'status', label: 'commerce:status', value: o => t(`commerce:${o.status}`) }, { key: 'total', label: 'commerce:total', value: o => purchaseTotals(o).totalCents, render: o => formatCurrency(purchaseTotals(o).totalCents / 100) }]} actions={o => <><Button onClick={() => {
      setDraft(o);
      setEditing(o.id);
      setSubmittedOrder(false);
    }}>{t(o.status === 'draft' ? 'service:edit' : 'service:details')}</Button>{['ordered', 'partiallyReceived'].includes(o.status) && <Button onClick={() => {
        setReceipt({ purchaseId: o.id, reference: '', date: dateKey(new Date()), locationId: data!.state.locations.find(l => l.active)?.id ?? '', lines: o.lines.map(l => ({ lineId: l.id, quantityUnits: l.quantityUnits - data!.state.receipts.filter(r => r.purchaseId === o.id).flatMap(r => r.lines.filter(rl => rl.lineId === l.id)).reduce((sum, r) => sum + r.quantityUnits, 0), unitCostCents: l.unitPriceCents })).filter(l => l.quantityUnits > 0) });
        setSubmittedReceipt(false);
    }}>{t('commerce:receive')}</Button>}{!['cancelled', 'received'].includes(o.status) && <Button onClick={() => setConfirm(o.id)}>{t('commerce:cancelOrder')}</Button>}</>} /></>}
    {tab === 1 && <CommerceTable rows={data?.state.receipts ?? []} columns={[{ key: 'reference', label: 'commerce:reference', value: r => r.reference }, { key: 'date', label: 'commerce:date', value: r => r.date }, { key: 'order', label: 'commerce:orders', value: r => data?.state.orders.find(o => o.id === r.purchaseId)?.number ?? '' }, { key: 'quantity', label: 'commerce:quantity', value: r => r.lines.reduce((sum, l) => sum + l.quantityUnits, 0) / 1000 }]} />}
    {tab === 2 && <><Button onClick={() => { newReturn(); setSubmittedReturn(false); }}>{t('commerce:addReturn')}</Button><CommerceTable rows={data?.state.returns ?? []} columns={[{ key: 'number', label: 'commerce:number', value: r => r.number }, { key: 'product', label: 'commerce:name', value: r => productName(r.productId) }, { key: 'qty', label: 'commerce:quantity', value: r => r.quantityUnits / 1000 }, { key: 'status', label: 'commerce:status', value: r => t(`commerce:${r.status}`) }, { key: 'credit', label: 'commerce:credit', value: r => r.creditCents, render: r => formatCurrency(r.creditCents / 100) }]} actions={r => <Button disabled={r.status === 'credited'} onClick={() => { setReturnDraft(r); setSubmittedReturn(false); }}>{t('service:edit')}</Button>} /></>}
    <Dialog open={!!draft} onClose={() => setDraft(null)} fullWidth maxWidth="md">
      <DialogTitle>{t('commerce:orders')}</DialogTitle>
      <DialogContent dividers>{draft && <Stack spacing={2}>
        <CommerceNotice {...store} onClose={store.clear} />{editing && data?.state.orders.find(o => o.id === editing)?.status !== 'draft' && <Alert severity="info">{t('commerce:purchaseLocked')}</Alert>}
        <TextField required select label={t('commerce:supplier')} value={draft.supplierId} error={orderFieldError('supplierId')} helperText={orderFieldHelperText('supplierId')} onChange={e => setDraft({ ...draft, supplierId: e.target.value })}>{data?.suppliers.filter(s => s.active || s.id === draft.supplierId).map(s => <MenuItem key={s.id} value={s.id}>{s.tradeName}</MenuItem>)}</TextField>{(['date', 'expectedDate'] as const).map(k => <TextField key={k} required={k === 'date'} error={orderFieldError(k)} helperText={orderFieldHelperText(k)} type="date" label={t(`commerce:${k}`)} slotProps={{ inputLabel: { shrink: true } }} value={draft[k]} onChange={e => setDraft({ ...draft, [k]: e.target.value })} />)}
        {draft.lines.map((line, index) => <Stack key={line.id} spacing={1}>
          <TextField required select label={t('commerce:product')} value={line.productId} error={orderFieldError(`lines.${index}.productId`)} helperText={orderFieldHelperText(`lines.${index}.productId`)} onChange={e => {
            const p = data?.products.find(p => p.id === e.target.value);
            setDraft({ ...draft, lines: draft.lines.map((l, j) => j === index ? { ...l, productId: e.target.value, unitPriceCents: p?.purchasePriceCents ?? 0 } : l) });
          }}>{data?.products.filter(p => p.active || p.id === line.productId).map(p => <MenuItem key={p.id} value={p.id}>{p.sku} · {p.name}</MenuItem>)}</TextField>
          <QuantityField required label={t('commerce:quantity')} valueUnits={line.quantityUnits} error={orderFieldError(`lines.${index}.quantityUnits`)} helperText={orderFieldHelperText(`lines.${index}.quantityUnits`)} onChange={quantityUnits => setDraft({ ...draft, lines: draft.lines.map((l,j) => j===index ? { ...l, quantityUnits } : l) })} />
          <MoneyField required key={`order-${line.id}-${line.productId}`} label={t('commerce:unitCost')} value={line.unitPriceCents} error={orderFieldError(`lines.${index}.unitPriceCents`)} helperText={orderFieldHelperText(`lines.${index}.unitPriceCents`)} onChange={v => setDraft({ ...draft, lines: draft.lines.map((l, j) => j === index ? { ...l, unitPriceCents: v ?? NaN } : l) })} />
          <MoneyField label={t('commerce:discount')} value={line.discountCents} error={orderFieldError(`lines.${index}.discountCents`)} helperText={orderFieldHelperText(`lines.${index}.discountCents`)} onChange={v => setDraft({ ...draft, lines: draft.lines.map((l, j) => j === index ? { ...l, discountCents: v ?? NaN } : l) })} />
          <Button onClick={() => setDraft({ ...draft, lines: draft.lines.filter(l => l.id !== line.id) })}>{t('common:delete')}</Button>
        </Stack>)}
        <Button aria-invalid={orderFieldError('lines') ? 'true' : undefined} onClick={() => setDraft({ ...draft, lines: [...draft.lines, { id: crypto.randomUUID(), productId: '', quantityUnits: 1000, unitPriceCents: 0, discountCents: 0 }] })}>{t('commerce:addLine')}</Button>{orderFieldError('lines') && <Alert severity="error">{t('validation:required')}</Alert>}
        <Typography>{t('commerce:total')}: {preview === null ? '—' : formatCurrency(preview / 100)}</Typography>
        <MoneyField label={t('commerce:shipping')} value={draft.shippingCents} onChange={v => setDraft({ ...draft, shippingCents: v ?? NaN })} />
        <MoneyField label={t('commerce:taxes')} value={draft.taxesCents} onChange={v => setDraft({ ...draft, taxesCents: v ?? NaN })} />
        <Alert severity="info">{t('commerce:taxManual')}</Alert>
        <TextField select label={t('commerce:allocation')} value={draft.acquisitionAllocation} onChange={e => setDraft({ ...draft, acquisitionAllocation: e.target.value as 'value' | 'quantity' })}>{['value', 'quantity'].map(k => <MenuItem key={k} value={k}>{t(`commerce:${k}`)}</MenuItem>)}</TextField>
        <TextField label={t('commerce:notes')} value={draft.notes} onChange={e => setDraft({ ...draft, notes: e.target.value })} />
        <TextField select label={t('commerce:status')} value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value as 'draft' | 'ordered' })}>{[...new Set(['draft', 'ordered', draft.status])].map(k => <MenuItem key={k} value={k}>{t(`commerce:${k}`)}</MenuItem>)}</TextField>
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setDraft(null)}>{t('common:close')}</Button>
        <Button disabled={!!editing && data?.state.orders.find(o => o.id === editing)?.status !== 'draft'} onClick={() => {
          if (!draft) return;
          setSubmittedOrder(true);
          setOrderValidationAttempt(attempt => attempt + 1);
          const orderHasValidationErrors = ['supplierId', 'date', 'expectedDate', 'lines', ...draft.lines.flatMap((_, index) => [`lines.${index}.productId`, `lines.${index}.quantityUnits`, `lines.${index}.unitPriceCents`, `lines.${index}.discountCents`])].some(orderFieldError);
          if (orderHasValidationErrors) return;
          store.run(() => {
          savePurchase(draft, editing);
          setDraft(null);
          });
        }}>{t('common:save')}</Button>
      </DialogActions>
    </Dialog>
    <Dialog open={!!receipt} onClose={() => setReceipt(null)} fullWidth>
      <DialogTitle>{t('commerce:receive')}</DialogTitle>
      <DialogContent dividers>{receipt && <Stack spacing={2}>
        <CommerceNotice {...store} onClose={store.clear} />
        <TextField required label={t('commerce:reference')} value={receipt.reference} error={receiptFieldError('reference')} helperText={requiredHelperText(receiptFieldError('reference'))} onChange={e => setReceipt({ ...receipt, reference: e.target.value })} />
        <TextField required type="date" label={t('commerce:date')} error={receiptFieldError('date')} helperText={requiredHelperText(receiptFieldError('date'))} slotProps={{ inputLabel: { shrink: true } }} value={receipt.date} onChange={e => setReceipt({ ...receipt, date: e.target.value })} />
        <TextField required select label={t('commerce:location')} value={receipt.locationId} error={receiptFieldError('locationId')} helperText={requiredHelperText(receiptFieldError('locationId'))} onChange={e => setReceipt({ ...receipt, locationId: e.target.value })}>{data?.state.locations.filter(l => l.active).map(l => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}</TextField>{receipt.lines.map((line, index) => <Stack spacing={1} key={line.lineId}>
          <Typography>{productName(data?.state.orders.find(o => o.id === receipt.purchaseId)?.lines.find(l => l.id === line.lineId)?.productId ?? '')}</Typography>
          <QuantityField required label={t('commerce:receivedQuantity')} valueUnits={line.quantityUnits} error={receiptFieldError(`lines.${index}.quantityUnits`)} helperText={requiredHelperText(receiptFieldError(`lines.${index}.quantityUnits`))} onChange={quantityUnits => setReceipt({ ...receipt, lines: receipt.lines.map((l,j) => j===index ? { ...l, quantityUnits } : l) })} />
          <MoneyField required label={t('commerce:actualCost')} value={line.unitCostCents} error={receiptFieldError(`lines.${index}.unitCostCents`)} helperText={requiredHelperText(receiptFieldError(`lines.${index}.unitCostCents`))} onChange={v => setReceipt({ ...receipt, lines: receipt.lines.map((l, j) => j === index ? { ...l, unitCostCents: v ?? NaN } : l) })} />
        </Stack>)}
        {receiptFieldError('lines') && <Alert severity="error">{t('validation:required')}</Alert>}
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setReceipt(null)}>{t('common:cancel')}</Button>
        <Button onClick={() => { setSubmittedReceipt(true); if (['reference', 'date', 'locationId', 'lines', ...receipt!.lines.flatMap((_, index) => [`lines.${index}.quantityUnits`, `lines.${index}.unitCostCents`])].some(receiptFieldError)) return; setConfirm('receive'); }}>{t('commerce:receive')}</Button>
      </DialogActions>
    </Dialog>
    <Dialog open={!!returnDraft} onClose={() => setReturnDraft(null)} fullWidth>
      <DialogTitle>{t('commerce:supplierReturns')}</DialogTitle>
      <DialogContent dividers>{returnDraft && <Stack spacing={2}>
        <CommerceNotice {...store} onClose={store.clear} />
        <TextField required label={t('commerce:number')} value={returnDraft.number} error={returnFieldError('number')} helperText={requiredHelperText(returnFieldError('number'))} onChange={e => setReturnDraft({ ...returnDraft, number: e.target.value })} />
        <TextField required select label={t('commerce:receipt')} value={returnDraft.receiptId} error={returnFieldError('receiptId')} helperText={requiredHelperText(returnFieldError('receiptId'))} onChange={e => setReturnDraft({ ...returnDraft, receiptId: e.target.value, productId: '' })}>{data?.state.receipts.map(r => <MenuItem key={r.id} value={r.id}>{r.reference}</MenuItem>)}</TextField>
        <TextField required select label={t('commerce:product')} value={returnDraft.productId} error={returnFieldError('productId')} helperText={requiredHelperText(returnFieldError('productId'))} onChange={e => setReturnDraft({ ...returnDraft, productId: e.target.value })}>{data?.products.filter(p => data.state.receipts.find(r => r.id === returnDraft.receiptId)?.lines.some(l => data.state.orders.find(o => o.id === data.state.receipts.find(r => r.id === returnDraft.receiptId)?.purchaseId)?.lines.find(ol => ol.id === l.lineId)?.productId === p.id)).map(p => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}</TextField>
        <QuantityField required label={t('commerce:quantity')} valueUnits={returnDraft.quantityUnits} error={returnFieldError('quantityUnits')} helperText={requiredHelperText(returnFieldError('quantityUnits'))} onChange={quantityUnits => setReturnDraft({ ...returnDraft, quantityUnits })} />
        <TextField label={t('commerce:reason')} value={returnDraft.reason} onChange={e => setReturnDraft({ ...returnDraft, reason: e.target.value })} />
        <MoneyField required label={t('commerce:credit')} value={returnDraft.creditCents} error={returnFieldError('creditCents')} helperText={requiredHelperText(returnFieldError('creditCents'))} onChange={v => setReturnDraft({ ...returnDraft, creditCents: v ?? NaN })} />
        <TextField select label={t('commerce:status')} value={returnDraft.status} onChange={e => setReturnDraft({ ...returnDraft, status: e.target.value as SupplierReturn['status'] })}>{['draft', 'sent', 'credited'].map(k => <MenuItem key={k} value={k}>{t(`commerce:${k}`)}</MenuItem>)}</TextField>
        <TextField required={returnDraft.status !== 'draft'} select label={t('commerce:location')} value={returnDraft.locationId} error={returnFieldError('locationId')} helperText={requiredHelperText(returnFieldError('locationId'))} onChange={e => setReturnDraft({ ...returnDraft, locationId: e.target.value })}>{data?.state.locations.filter(location => location.active || location.id === returnDraft.locationId).map(l => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}</TextField>
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setReturnDraft(null)}>{t('common:cancel')}</Button>
        <Button onClick={() => { setSubmittedReturn(true); if (['number', 'receiptId', 'productId', 'quantityUnits', 'creditCents', 'locationId'].some(returnFieldError)) return; setConfirm('return'); }}>{t('common:save')}</Button>
      </DialogActions>
    </Dialog>
    <ConfirmAction error={store.message} open={!!confirm} onClose={() => setConfirm(null)} onConfirm={() => store.run(() => {
      if (confirm === 'receive' && receipt) {
        receivePurchase({ ...receipt, lines: receipt.lines.filter(l => l.quantityUnits > 0) });
        setReceipt(null);
      } else if (confirm === 'return' && returnDraft) {
        saveSupplierReturn({ ...returnDraft, quantity: returnDraft.quantityUnits / 1000 }, returnDraft.id || undefined);
        setReturnDraft(null);
      } else if (confirm) cancelPurchase(confirm);
      setConfirm(null);
    })} />
  </Stack>;
}
