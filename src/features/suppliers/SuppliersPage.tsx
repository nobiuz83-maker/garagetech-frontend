import { useCommerceData } from '../inventory/commerce.hooks';
import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, FormControlLabel, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import AddressFields from '../addresses/AddressFields';
import { emptyAddress } from '../addresses/address.utils';
import { validateAddress } from '../addresses/address.utils';
import { supplierInputSchema } from './supplier.storage';
import { importLocalSuppliers, loadApiSuppliers, saveApiSupplier } from './supplier.repository';
import type { Supplier, SupplierInput } from './supplier.types';
import { getProducts } from '../products/product.storage';
import { getInventory } from '../inventory/inventory.storage';
import { CommerceTable, CommerceNotice, ConfirmAction } from '../inventory/CommerceUI';
import { commerceMessage } from '../inventory/commerce.hooks';
import { purchaseTotals } from '../purchases/purchase.service';
import { formatCurrency } from '../../app/i18n/formatters';
import { focusFirstInvalidField } from '../../app/forms/fieldValidation';
const read = () => ({ products: getProducts(), inventory: getInventory() });
const blank = (): SupplierInput => ({ tradeName: '', legalName: '', accountNumber: '', contact: '', phone: '', email: '', website: '', paymentTerms: '', currency: 'CAD', notes: '', active: true });
export default function SuppliersPage() {
  const { t } = useTranslation();
  const store = useCommerceData(read);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [supplierMessage, setSupplierMessage] = useState('');
  const [supplierBusy, setSupplierBusy] = useState(false);
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<SupplierInput | null>(null);
  const [editing, setEditing] = useState<string>();
  const [detail, setDetail] = useState<Supplier | null>(null);
  const [disable, setDisable] = useState<Supplier | null>(null);
  const [confirmLocalImport, setConfirmLocalImport] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [addressError, setAddressError] = useState('');
  useEffect(() => {
    let active = true;
    loadApiSuppliers().then(loadedSuppliers => {
      if (active) setSuppliers(loadedSuppliers);
    }).catch(error => {
      if (active) setSupplierMessage(commerceMessage(error));
    });
    return () => { active = false; };
  }, []);
  const validation = draft ? supplierInputSchema.safeParse(draft) : null;
  const fieldError = (fieldName: string) => submitted && validation && !validation.success && validation.error.issues.some(issue => issue.path.join('.') === fieldName);
  const fieldHelperText = (fieldName: string) => fieldError(fieldName) ? t('validation:serverField') : undefined;
  const addressIssues = validation && !validation.success ? validation.error.issues.filter(issue => issue.path[0] === 'address') : [];
  const addressFieldValidation = {
    hasError: (fieldName: string) => addressError === 'postalInvalid' && fieldName === 'postalCode'
      || addressError === 'addressInvalid' && fieldName === ''
      || submitted && addressIssues.some(issue => issue.path.at(-1) === fieldName),
    error: (fieldName: string) => addressError === 'postalInvalid' && fieldName === 'postalCode'
      ? t('addresses:postalInvalid')
      : addressError === 'addressInvalid' && fieldName === ''
        ? t('addresses:addressInvalid')
        : submitted && addressIssues.some(issue => issue.path.at(-1) === fieldName) ? t('validation:serverField') : undefined,
    onBlur: () => undefined,
  };
  useEffect(() => { if (validationAttempt > 0 && validation && !validation.success) focusFirstInvalidField(); }, [validation, validationAttempt]);
  const filtered = suppliers.filter(s => [s.tradeName, s.legalName, s.phone, s.email, s.accountNumber].join(' ').toLowerCase().includes(search.toLowerCase()));
  async function persistSupplier(input: SupplierInput, supplierId?: string, version?: number): Promise<void> {
    if (supplierBusy) return;
    setSupplierBusy(true);
    setSupplierMessage('');
    try {
      const savedSupplier = await saveApiSupplier(input, supplierId, version);
      setSuppliers(currentSuppliers => supplierId
        ? currentSuppliers.map(supplier => supplier.id === supplierId ? savedSupplier : supplier)
        : [...currentSuppliers, savedSupplier]);
      setSupplierMessage('commerce:saved');
      setDraft(null);
      setDisable(null);
    } catch (error) {
      setSupplierMessage(commerceMessage(error));
    } finally {
      setSupplierBusy(false);
    }
  }
  async function importSuppliers(): Promise<void> {
    if (supplierBusy) return;
    setSupplierBusy(true);
    setSupplierMessage('');
    try {
      await importLocalSuppliers();
      setSuppliers(await loadApiSuppliers());
      setSupplierMessage('commerce:supplierImportComplete');
    } catch (error) {
      setSupplierMessage(commerceMessage(error));
    } finally {
      setSupplierBusy(false);
      setConfirmLocalImport(false);
    }
  }
  return <Stack spacing={2}>
    <Typography variant="h5">{t('commerce:suppliers')}</Typography>
    {supplierMessage && <Alert severity={supplierMessage === 'commerce:saved' ? 'success' : 'error'} onClose={() => setSupplierMessage('')}>{t(supplierMessage)}</Alert>}
    <CommerceNotice {...store} onClose={store.clear} />
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
    <Button variant="contained" onClick={() => {
      setDraft(blank());
      setEditing(undefined);
      setSubmitted(false);
      setAddressError('');
    }}>{t('commerce:addSupplier')}</Button>
    <Button variant="outlined" disabled={supplierBusy} onClick={() => setConfirmLocalImport(true)}>{t('commerce:importLocalSuppliers')}</Button>
    </Stack>
    <TextField label={t('commerce:search')} value={search} onChange={e => setSearch(e.target.value)} />
    <CommerceTable rows={filtered} columns={(['tradeName', 'contact', 'phone', 'email', 'currency', 'paymentTerms'] as const).map(key => ({ key: String(key), label: `commerce:${key}`, value: (s: Supplier) => s[key] })).concat([{ key: 'status', label: 'commerce:status', value: (s: Supplier) => t(`commerce:${s.active ? 'active' : 'inactive'}`) }])} actions={s => <><Button onClick={() => setDetail(s)}>{t('service:details')}</Button><Button onClick={() => {
      setDraft(s);
      setEditing(s.id);
      setSubmitted(false);
      setAddressError('');
    }}>{t('service:edit')}</Button><Button onClick={() => setDisable(s)}>{t(`commerce:${s.active ? 'deactivate' : 'activate'}`)}</Button></>} />
    <Dialog open={!!draft} onClose={() => setDraft(null)} fullWidth maxWidth="md">
      <DialogTitle>{t(editing ? 'commerce:editSupplier' : 'commerce:addSupplier')}</DialogTitle>
      <DialogContent dividers>{draft && <Stack spacing={2}>
        <CommerceNotice {...store} onClose={store.clear} />{(['tradeName', 'legalName', 'accountNumber', 'contact', 'phone', 'email', 'website', 'paymentTerms', 'currency', 'notes'] as const).map(key => <TextField key={key} required={key === 'tradeName'} label={t(`commerce:${key}`)} value={draft[key]} error={Boolean(fieldError(key))} helperText={fieldHelperText(key)} onChange={e => setDraft({ ...draft, [key]: key === 'currency' ? e.target.value.toUpperCase() : e.target.value })} />)}
        <AddressFields fieldValidation={addressFieldValidation} value={draft.address ?? emptyAddress()} onChange={address => { setDraft({ ...draft, address }); setAddressError(''); }} />
        <FormControlLabel label={t('commerce:active')} control={<Checkbox checked={draft.active} onChange={(_, active) => setDraft({ ...draft, active })} />} />
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setDraft(null)} disabled={supplierBusy}>{t('common:cancel')}</Button>
        <Button disabled={supplierBusy} onClick={() => {
          if (!draft) return;
          setSubmitted(true);
          setValidationAttempt(attempt => attempt + 1);
          if (!supplierInputSchema.safeParse(draft).success) return;
          try {
            validateAddress(draft.address);
            setAddressError('');
          } catch (cause) {
            const issueCode = cause instanceof Error ? cause.message : 'addressInvalid';
            if (['postalInvalid', 'addressInvalid', 'addressConfirmation'].includes(issueCode)) {
              setAddressError(issueCode);
              if (issueCode !== 'addressConfirmation') focusFirstInvalidField();
              return;
            }
            throw cause;
          }
          void persistSupplier(draft, editing, editing ? suppliers.find(supplier => supplier.id === editing)?.version : undefined);
        }}>{t('common:save')}</Button>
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
    <ConfirmAction error={supplierMessage} open={!!disable} onClose={() => setDisable(null)} onConfirm={() => disable && void persistSupplier({ ...disable, active: !disable.active }, disable.id, disable.version)} />
    <Dialog open={confirmLocalImport} onClose={() => setConfirmLocalImport(false)}>
      <DialogTitle>{t('commerce:importLocalSuppliers')}</DialogTitle>
      <DialogContent><DialogContentText>{t('commerce:supplierImportConfirm')}</DialogContentText></DialogContent>
      <DialogActions>
        <Button disabled={supplierBusy} onClick={() => setConfirmLocalImport(false)}>{t('common:cancel')}</Button>
        <Button disabled={supplierBusy} onClick={() => void importSuppliers()}>{t('commerce:importLocalSuppliers')}</Button>
      </DialogActions>
    </Dialog>
  </Stack>;
}
