import { useCommerceData } from '../inventory/commerce.hooks';
import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import AddressFields from '../addresses/AddressFields';
import { emptyAddress } from '../addresses/address.utils';
import { getSuppliers, saveSupplier } from './supplier.storage';
import type { Supplier, SupplierInput } from './supplier.types';
import { getProducts } from '../products/product.storage';
import { getInventory } from '../inventory/inventory.storage';
import { CommerceTable, CommerceNotice, ConfirmAction } from '../inventory/CommerceUI';
import { purchaseTotals } from '../purchases/purchase.service';
import { formatCurrency } from '../../app/i18n/formatters';
const read = () => ({ suppliers: getSuppliers(), products: getProducts(), inventory: getInventory() });
const blank = (): SupplierInput => ({ tradeName: '', legalName: '', accountNumber: '', contact: '', phone: '', email: '', website: '', paymentTerms: '', currency: 'CAD', notes: '', active: true });
export default function SuppliersPage() {
  const { t } = useTranslation();
  const store = useCommerceData(read);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<SupplierInput | null>(null);
  const [editing, setEditing] = useState<string>();
  const [detail, setDetail] = useState<Supplier | null>(null);
  const [disable, setDisable] = useState<Supplier | null>(null);
  const filtered = (store.data?.suppliers ?? []).filter(s => [s.tradeName, s.legalName, s.phone, s.email, s.accountNumber].join(' ').toLowerCase().includes(search.toLowerCase()));
  return <Stack spacing={2}>
    <Typography variant="h5">{t('commerce:suppliers')}</Typography>
    <CommerceNotice {...store} onClose={store.clear} />
    <Button variant="contained" onClick={() => {
      setDraft(blank());
      setEditing(undefined);
    }}>{t('commerce:addSupplier')}</Button>
    <TextField label={t('commerce:search')} value={search} onChange={e => setSearch(e.target.value)} />
    <CommerceTable rows={filtered} columns={(['tradeName', 'contact', 'phone', 'email', 'currency', 'paymentTerms'] as const).map(key => ({ key: String(key), label: `commerce:${key}`, value: (s: Supplier) => s[key] })).concat([{ key: 'status', label: 'commerce:status', value: (s: Supplier) => t(`commerce:${s.active ? 'active' : 'inactive'}`) }])} actions={s => <><Button onClick={() => setDetail(s)}>{t('service:details')}</Button><Button onClick={() => {
      setDraft(s);
      setEditing(s.id);
    }}>{t('service:edit')}</Button><Button onClick={() => setDisable(s)}>{t(`commerce:${s.active ? 'deactivate' : 'activate'}`)}</Button></>} />
    <Dialog open={!!draft} onClose={() => setDraft(null)} fullWidth maxWidth="md">
      <DialogTitle>{t(editing ? 'commerce:editSupplier' : 'commerce:addSupplier')}</DialogTitle>
      <DialogContent dividers>{draft && <Stack spacing={2}>
        <CommerceNotice {...store} onClose={store.clear} />{(['tradeName', 'legalName', 'accountNumber', 'contact', 'phone', 'email', 'website', 'paymentTerms', 'currency', 'notes'] as const).map(key => <TextField key={key} required={key === 'tradeName'} label={t(`commerce:${key}`)} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: key === 'currency' ? e.target.value.toUpperCase() : e.target.value })} />)}
        <AddressFields value={draft.address ?? emptyAddress()} onChange={address => setDraft({ ...draft, address })} />
        <FormControlLabel label={t('commerce:active')} control={<Checkbox checked={draft.active} onChange={(_, active) => setDraft({ ...draft, active })} />} />
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setDraft(null)}>{t('common:cancel')}</Button>
        <Button onClick={() => draft && store.run(() => {
          saveSupplier(draft, editing);
          setDraft(null);
        })}>{t('common:save')}</Button>
      </DialogActions>
    </Dialog>
    <Dialog open={!!detail} onClose={() => setDetail(null)} fullWidth maxWidth="md">
      <DialogTitle>{detail?.tradeName}</DialogTitle>
      <DialogContent dividers>{detail && <Stack spacing={2}>
        {(['legalName', 'accountNumber', 'contact', 'phone', 'email', 'website', 'paymentTerms', 'currency', 'notes'] as const).map(key => <Typography key={key}>
          <strong>{t(`commerce:${key}`)}: </strong>{detail[key]}
        </Typography>)}
        <Typography>{detail.address?.formatted}</Typography>
        <Typography variant="h6">{t('commerce:products')}</Typography>{store.data?.products.filter(p => p.primarySupplierId === detail.id).map(p => <Typography key={p.id}>{p.sku} · {p.name}</Typography>)}
        <Typography variant="h6">{t('commerce:purchases')}</Typography>{store.data?.inventory.orders.filter(o => o.supplierId === detail.id).map(o => <Typography key={o.id}>{o.number} · {o.date} · {t(`commerce:${o.status}`)} · {formatCurrency(purchaseTotals(o).totalCents / 100)}</Typography>)}
        <Typography variant="h6">{t('commerce:receipts')}</Typography>{store.data?.inventory.receipts.filter(r => store.data!.inventory.orders.find(o => o.id === r.purchaseId)?.supplierId === detail.id).map(r => <Typography key={r.id}>{r.reference} · {r.date} · {r.lines.reduce((sum, l) => sum + l.quantityUnits, 0) / 1000}</Typography>)}
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setDetail(null)}>{t('common:close')}</Button>
      </DialogActions>
    </Dialog>
    <ConfirmAction error={store.message} open={!!disable} onClose={() => setDisable(null)} onConfirm={() => disable && store.run(() => {
      saveSupplier({ ...disable, active: !disable.active }, disable.id);
      setDisable(null);
    })} />
  </Stack>;
}
