import { useEffect, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../app/api/httpClient';
import { completeWorkflowOperation, prepareWorkflowOperation } from '../../app/api/pendingWorkflowOperation';
import { getErrorKey } from '../../app/i18n/errors';
import { formatCurrency } from '../../app/i18n/formatters';
import { units } from '../inventory/inventory.math';
import { adjustServerStock, loadServerMovements, loadServerProducts, saveServerProduct } from '../inventory/inventory.repository';
import type { ServerMovement, ServerProduct } from '../inventory/inventory.repository';
import MoneyField from '../settings/MoneyField';

interface ProductDraft { sku: string; nameFr: string; nameEn: string; purchasePriceCents: number | null; salePriceCents: number | null }
const emptyProduct = (): ProductDraft => ({ sku: '', nameFr: '', nameEn: '', purchasePriceCents: 0, salePriceCents: 0 });

export default function ServerProductsPage() {
  const { t, i18n } = useTranslation();
  const [products, setProducts] = useState<ServerProduct[]>([]);
  const [draft, setDraft] = useState<ProductDraft | null>(null);
  const [editing, setEditing] = useState<ServerProduct | null>(null);
  const [selected, setSelected] = useState<ServerProduct | null>(null);
  const [movements, setMovements] = useState<ServerMovement[]>([]);
  const [quantity, setQuantity] = useState('');
  const [direction, setDirection] = useState('increase');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    loadServerProducts().then(result => { if (active) setProducts(result); }).catch((cause: unknown) => { if (active) setError(getErrorKey(cause, 'api:requestFailed')); });
    return () => { active = false; };
  }, []);

  async function run(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError('');
    try { await operation(); } catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      setError(message === 'pendingOperation' ? 'commercial:pendingOperation' : getErrorKey(cause, 'api:requestFailed'));
    } finally { setBusy(false); }
  }

  async function saveProduct() {
    if (!draft || draft.purchasePriceCents === null || draft.salePriceCents === null) throw new Error('Invalid product.');
    const content = { sku: draft.sku.trim(), nameFr: draft.nameFr.trim(), nameEn: draft.nameEn.trim() || null,
      purchasePriceCents: draft.purchasePriceCents, salePriceCents: draft.salePriceCents, ...(editing ? { version: editing.version } : {}) };
    const pending = await prepareWorkflowOperation('inventory.product', JSON.stringify(content), editing?.id);
    let saved = false;
    try {
      await saveServerProduct({ ...content, id: pending.id }, pending.key); saved = true;
      setProducts(await loadServerProducts()); completeWorkflowOperation('inventory.product'); setDraft(null); setEditing(null);
    } catch (cause) {
      if (!saved && cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) completeWorkflowOperation('inventory.product');
      throw cause;
    }
  }

  async function showProduct(product: ServerProduct) {
    setMovements(await loadServerMovements(product.id)); setSelected(product); setQuantity(''); setReason('');
  }

  async function adjustStock() {
    if (!selected || !reason.trim()) throw new Error('A reason is required.');
    const quantityUnits = units(quantity);
    if (!quantityUnits) throw new Error('A positive quantity is required.');
    const quantityDeltaUnits = direction === 'increase' ? quantityUnits : -quantityUnits;
    const content = { productId: selected.id, quantityDeltaUnits, reason: reason.trim() };
    const pending = await prepareWorkflowOperation('inventory.adjustment', JSON.stringify(content));
    let saved = false;
    try {
      await adjustServerStock(selected.id, pending.id, quantityDeltaUnits, content.reason, pending.key); saved = true;
      const [updatedProducts, updatedMovements] = await Promise.all([loadServerProducts(), loadServerMovements(selected.id)]);
      setProducts(updatedProducts); setMovements(updatedMovements); setSelected(updatedProducts.find(product => product.id === selected.id) ?? null);
      setQuantity(''); setReason(''); completeWorkflowOperation('inventory.adjustment');
    } catch (cause) {
      if (!saved && cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) completeWorkflowOperation('inventory.adjustment');
      throw cause;
    }
  }

  return <Stack spacing={2}>
    <Typography variant="h5">{t('commerce:products')}</Typography>
    <Alert severity="info">{t('commerce:serverInventorySource')}</Alert>
    {error && <Alert severity="error">{t(error)}</Alert>}
    <Button variant="contained" onClick={() => { setEditing(null); setDraft(emptyProduct()); }}>{t('commerce:addProduct')}</Button>
    {products.map(product => <Stack key={product.id} direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ alignItems: 'center' }}>
      <Typography sx={{ flexGrow: 1 }}>{product.sku} · {i18n.resolvedLanguage?.startsWith('en') ? product.nameEn || product.nameFr : product.nameFr} · {formatCurrency(product.salePriceCents / 100)} · {t('commerce:available')}: {product.availableUnits / 1000}</Typography>
      <Button onClick={() => { setEditing(product); setDraft({ sku: product.sku, nameFr: product.nameFr, nameEn: product.nameEn ?? '', purchasePriceCents: product.purchasePriceCents, salePriceCents: product.salePriceCents }); }}>{t('service:edit')}</Button>
      <Button onClick={() => void run(() => showProduct(product))}>{t('commerce:movements')}</Button>
    </Stack>)}
    <Dialog open={!!draft} onClose={() => setDraft(null)} fullWidth>
      <DialogTitle>{t(editing ? 'service:edit' : 'commerce:addProduct')}</DialogTitle>
      <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>{draft && <>
        <TextField label={t('commerce:sku')} value={draft.sku} onChange={event => setDraft({ ...draft, sku: event.target.value })} />
        <TextField label={t('commerce:serverNameFr')} value={draft.nameFr} onChange={event => setDraft({ ...draft, nameFr: event.target.value })} />
        <TextField label={t('commerce:serverNameEn')} value={draft.nameEn} onChange={event => setDraft({ ...draft, nameEn: event.target.value })} />
        <MoneyField label={t('commerce:purchasePriceCents')} value={draft.purchasePriceCents} onChange={value => setDraft({ ...draft, purchasePriceCents: value })} />
        <MoneyField label={t('commerce:salePriceCents')} value={draft.salePriceCents} onChange={value => setDraft({ ...draft, salePriceCents: value })} />
      </>}</Stack></DialogContent>
      <DialogActions><Button onClick={() => setDraft(null)}>{t('common:cancel')}</Button><Button disabled={busy} onClick={() => void run(saveProduct)}>{t('common:save')}</Button></DialogActions>
    </Dialog>
    <Dialog open={!!selected} onClose={() => setSelected(null)} fullWidth>
      <DialogTitle>{t('commerce:movements')} · {selected?.sku}</DialogTitle>
      <DialogContent><Stack spacing={2} sx={{ pt: 1 }}>
        <Typography>{t('commerce:available')}: {(selected?.availableUnits ?? 0) / 1000}</Typography>
        {movements.map(movement => <Typography key={movement.id}>{movement.occurredAt} · {movement.quantityDeltaUnits / 1000} · {movement.reason}</Typography>)}
        <TextField select label={t('commerce:serverDirection')} value={direction} onChange={event => setDirection(event.target.value)}>
          <MenuItem value="increase">{t('commerce:serverIncrease')}</MenuItem><MenuItem value="decrease">{t('commerce:serverDecrease')}</MenuItem>
        </TextField>
        <TextField label={t('commerce:quantity')} value={quantity} onChange={event => setQuantity(event.target.value)} />
        <TextField label={t('commerce:reason')} value={reason} onChange={event => setReason(event.target.value)} />
      </Stack></DialogContent>
      <DialogActions><Button onClick={() => setSelected(null)}>{t('common:close')}</Button><Button disabled={busy || !quantity || !reason.trim()} onClick={() => void run(adjustStock)}>{t('commerce:serverAdjust')}</Button></DialogActions>
    </Dialog>
  </Stack>;
}
