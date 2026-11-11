import { useCommerceData } from '../inventory/commerce.hooks';
import { useState } from 'react';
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
const read = () => ({ state: getInventory(), products: getProducts(), suppliers: getSuppliers() });
type OrderDraft = Omit<PurchaseOrder, 'id' | 'number' | 'createdAt' | 'updatedAt'>;
type ReceiptDraft = Omit<PurchaseReceipt, 'id' | 'lines'> & { lines: Omit<PurchaseReceipt['lines'][number], 'allocatedShippingCents'>[] };
export default function PurchasesPage() {
  const { t } = useTranslation();
  const store = useCommerceData(read);
  const [tab, setTab] = useState(0);
  const [draft, setDraft] = useState<OrderDraft | null>(null);
  const [editing, setEditing] = useState<string>();
  const [receipt, setReceipt] = useState<ReceiptDraft | null>(null);
  const [returnDraft, setReturnDraft] = useState<SupplierReturn | null>(null);
  const [confirm, setConfirm] = useState<'receive' | 'return' | string | null>(null);
  const [search, setSearch] = useState('');
  let preview: number | null = null;
  try {
    if (draft) preview = purchaseTotals(draft).totalCents;
  } catch {/* Invalid drafts are reported on save. */ }
  const data = store.data;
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
    }}>{t('commerce:addOrder')}</Button><TextField label={t('commerce:search')} value={search} onChange={e => setSearch(e.target.value)} /><CommerceTable rows={(data?.state.orders ?? []).filter(o => `${o.number} ${data?.suppliers.find(s => s.id === o.supplierId)?.tradeName}`.toLowerCase().includes(search.toLowerCase()))} columns={[{ key: 'number', label: 'commerce:number', value: o => o.number }, { key: 'supplier', label: 'commerce:supplier', value: o => data?.suppliers.find(s => s.id === o.supplierId)?.tradeName ?? '' }, { key: 'date', label: 'commerce:date', value: o => o.date }, { key: 'expected', label: 'commerce:expectedDate', value: o => o.expectedDate }, { key: 'status', label: 'commerce:status', value: o => t(`commerce:${o.status}`) }, { key: 'total', label: 'commerce:total', value: o => purchaseTotals(o).totalCents, render: o => formatCurrency(purchaseTotals(o).totalCents / 100) }]} actions={o => <><Button onClick={() => {
      setDraft(o);
      setEditing(o.id);
    }}>{t(o.status === 'draft' ? 'service:edit' : 'service:details')}</Button>{['ordered', 'partiallyReceived'].includes(o.status) && <Button onClick={() => {
      setReceipt({ purchaseId: o.id, reference: '', date: dateKey(new Date()), locationId: data!.state.locations.find(l => l.active)?.id ?? '', lines: o.lines.map(l => ({ lineId: l.id, quantityUnits: l.quantityUnits - data!.state.receipts.filter(r => r.purchaseId === o.id).flatMap(r => r.lines.filter(rl => rl.lineId === l.id)).reduce((sum, r) => sum + r.quantityUnits, 0), unitCostCents: l.unitPriceCents })).filter(l => l.quantityUnits > 0) });
    }}>{t('commerce:receive')}</Button>}{!['cancelled', 'received'].includes(o.status) && <Button onClick={() => setConfirm(o.id)}>{t('commerce:cancelOrder')}</Button>}</>} /></>}
    {tab === 1 && <CommerceTable rows={data?.state.receipts ?? []} columns={[{ key: 'reference', label: 'commerce:reference', value: r => r.reference }, { key: 'date', label: 'commerce:date', value: r => r.date }, { key: 'order', label: 'commerce:orders', value: r => data?.state.orders.find(o => o.id === r.purchaseId)?.number ?? '' }, { key: 'quantity', label: 'commerce:quantity', value: r => r.lines.reduce((sum, l) => sum + l.quantityUnits, 0) / 1000 }]} />}
    {tab === 2 && <><Button onClick={newReturn}>{t('commerce:addReturn')}</Button><CommerceTable rows={data?.state.returns ?? []} columns={[{ key: 'number', label: 'commerce:number', value: r => r.number }, { key: 'product', label: 'commerce:name', value: r => productName(r.productId) }, { key: 'qty', label: 'commerce:quantity', value: r => r.quantityUnits / 1000 }, { key: 'status', label: 'commerce:status', value: r => t(`commerce:${r.status}`) }, { key: 'credit', label: 'commerce:credit', value: r => r.creditCents, render: r => formatCurrency(r.creditCents / 100) }]} actions={r => <Button disabled={r.status === 'credited'} onClick={() => setReturnDraft(r)}>{t('service:edit')}</Button>} /></>}
    <Dialog open={!!draft} onClose={() => setDraft(null)} fullWidth maxWidth="md">
      <DialogTitle>{t('commerce:orders')}</DialogTitle>
      <DialogContent dividers>{draft && <Stack spacing={2}>
        <CommerceNotice {...store} onClose={store.clear} />{editing && data?.state.orders.find(o => o.id === editing)?.status !== 'draft' && <Alert severity="info">{t('commerce:purchaseLocked')}</Alert>}
        <TextField select label={t('commerce:supplier')} value={draft.supplierId} onChange={e => setDraft({ ...draft, supplierId: e.target.value })}>{data?.suppliers.filter(s => s.active || s.id === draft.supplierId).map(s => <MenuItem key={s.id} value={s.id}>{s.tradeName}</MenuItem>)}</TextField>{(['date', 'expectedDate'] as const).map(k => <TextField key={k} type="date" label={t(`commerce:${k}`)} slotProps={{ inputLabel: { shrink: true } }} value={draft[k]} onChange={e => setDraft({ ...draft, [k]: e.target.value })} />)}
        {draft.lines.map((line, index) => <Stack key={line.id} spacing={1}>
          <TextField select label={t('commerce:product')} value={line.productId} onChange={e => {
            const p = data?.products.find(p => p.id === e.target.value);
            setDraft({ ...draft, lines: draft.lines.map((l, j) => j === index ? { ...l, productId: e.target.value, unitPriceCents: p?.purchasePriceCents ?? 0 } : l) });
          }}>{data?.products.filter(p => p.active || p.id === line.productId).map(p => <MenuItem key={p.id} value={p.id}>{p.sku} · {p.name}</MenuItem>)}</TextField>
          <QuantityField label={t('commerce:quantity')} valueUnits={line.quantityUnits} onChange={quantityUnits => setDraft({ ...draft, lines: draft.lines.map((l,j) => j===index ? { ...l, quantityUnits } : l) })} />
          <MoneyField key={`order-${line.id}-${line.productId}`} label={t('commerce:unitCost')} value={line.unitPriceCents} onChange={v => setDraft({ ...draft, lines: draft.lines.map((l, j) => j === index ? { ...l, unitPriceCents: v ?? NaN } : l) })} />
          <MoneyField label={t('commerce:discount')} value={line.discountCents} onChange={v => setDraft({ ...draft, lines: draft.lines.map((l, j) => j === index ? { ...l, discountCents: v ?? NaN } : l) })} />
          <Button onClick={() => setDraft({ ...draft, lines: draft.lines.filter(l => l.id !== line.id) })}>{t('common:delete')}</Button>
        </Stack>)}
        <Button onClick={() => setDraft({ ...draft, lines: [...draft.lines, { id: crypto.randomUUID(), productId: '', quantityUnits: 1000, unitPriceCents: 0, discountCents: 0 }] })}>{t('commerce:addLine')}</Button>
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
        <Button disabled={!!editing && data?.state.orders.find(o => o.id === editing)?.status !== 'draft'} onClick={() => draft && store.run(() => {
          savePurchase(draft, editing);
          setDraft(null);
        })}>{t('common:save')}</Button>
      </DialogActions>
    </Dialog>
    <Dialog open={!!receipt} onClose={() => setReceipt(null)} fullWidth>
      <DialogTitle>{t('commerce:receive')}</DialogTitle>
      <DialogContent dividers>{receipt && <Stack spacing={2}>
        <CommerceNotice {...store} onClose={store.clear} />
        <TextField label={t('commerce:reference')} value={receipt.reference} onChange={e => setReceipt({ ...receipt, reference: e.target.value })} />
        <TextField type="date" label={t('commerce:date')} slotProps={{ inputLabel: { shrink: true } }} value={receipt.date} onChange={e => setReceipt({ ...receipt, date: e.target.value })} />
        <TextField select label={t('commerce:location')} value={receipt.locationId} onChange={e => setReceipt({ ...receipt, locationId: e.target.value })}>{data?.state.locations.filter(l => l.active).map(l => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}</TextField>{receipt.lines.map((line, index) => <Stack spacing={1} key={line.lineId}>
          <Typography>{productName(data?.state.orders.find(o => o.id === receipt.purchaseId)?.lines.find(l => l.id === line.lineId)?.productId ?? '')}</Typography>
          <QuantityField label={t('commerce:receivedQuantity')} valueUnits={line.quantityUnits} onChange={quantityUnits => setReceipt({ ...receipt, lines: receipt.lines.map((l,j) => j===index ? { ...l, quantityUnits } : l) })} />
          <MoneyField label={t('commerce:actualCost')} value={line.unitCostCents} onChange={v => setReceipt({ ...receipt, lines: receipt.lines.map((l, j) => j === index ? { ...l, unitCostCents: v ?? NaN } : l) })} />
        </Stack>)}
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setReceipt(null)}>{t('common:cancel')}</Button>
        <Button onClick={() => setConfirm('receive')}>{t('commerce:receive')}</Button>
      </DialogActions>
    </Dialog>
    <Dialog open={!!returnDraft} onClose={() => setReturnDraft(null)} fullWidth>
      <DialogTitle>{t('commerce:supplierReturns')}</DialogTitle>
      <DialogContent dividers>{returnDraft && <Stack spacing={2}>
        <CommerceNotice {...store} onClose={store.clear} />
        <TextField label={t('commerce:number')} value={returnDraft.number} onChange={e => setReturnDraft({ ...returnDraft, number: e.target.value })} />
        <TextField select label={t('commerce:receipt')} value={returnDraft.receiptId} onChange={e => setReturnDraft({ ...returnDraft, receiptId: e.target.value, productId: '' })}>{data?.state.receipts.map(r => <MenuItem key={r.id} value={r.id}>{r.reference}</MenuItem>)}</TextField>
        <TextField select label={t('commerce:product')} value={returnDraft.productId} onChange={e => setReturnDraft({ ...returnDraft, productId: e.target.value })}>{data?.products.filter(p => data.state.receipts.find(r => r.id === returnDraft.receiptId)?.lines.some(l => data.state.orders.find(o => o.id === data.state.receipts.find(r => r.id === returnDraft.receiptId)?.purchaseId)?.lines.find(ol => ol.id === l.lineId)?.productId === p.id)).map(p => <MenuItem key={p.id} value={p.id}>{p.name}</MenuItem>)}</TextField>
        <QuantityField label={t('commerce:quantity')} valueUnits={returnDraft.quantityUnits} onChange={quantityUnits => setReturnDraft({ ...returnDraft, quantityUnits })} />
        <TextField label={t('commerce:reason')} value={returnDraft.reason} onChange={e => setReturnDraft({ ...returnDraft, reason: e.target.value })} />
        <MoneyField label={t('commerce:credit')} value={returnDraft.creditCents} onChange={v => setReturnDraft({ ...returnDraft, creditCents: v ?? NaN })} />
        <TextField select label={t('commerce:status')} value={returnDraft.status} onChange={e => setReturnDraft({ ...returnDraft, status: e.target.value as SupplierReturn['status'] })}>{['draft', 'sent', 'credited'].map(k => <MenuItem key={k} value={k}>{t(`commerce:${k}`)}</MenuItem>)}</TextField>
        <TextField select label={t('commerce:location')} value={returnDraft.locationId} onChange={e => setReturnDraft({ ...returnDraft, locationId: e.target.value })}>{data?.state.locations.map(l => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}</TextField>
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setReturnDraft(null)}>{t('common:cancel')}</Button>
        <Button onClick={() => setConfirm('return')}>{t('common:save')}</Button>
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
