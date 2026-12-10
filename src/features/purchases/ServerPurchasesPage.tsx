import { useEffect, useState } from 'react';
import { Alert, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../app/api/httpClient';
import { completeWorkflowOperation, prepareWorkflowOperation } from '../../app/api/pendingWorkflowOperation';
import { getErrorKey } from '../../app/i18n/errors';
import { formatCurrency } from '../../app/i18n/formatters';
import { createApiLocation, loadApiLocations, loadApiPurchases, receiveApiPurchase, saveApiPurchase } from './purchase.repository';
import type { ApiPurchaseOrder } from './purchase.repository';
import type { PurchaseLine, StockLocation } from '../inventory/inventory.types';
import { loadApiSuppliers } from '../suppliers/supplier.repository';
import type { Supplier } from '../suppliers/supplier.types';
import { loadServerProducts } from '../inventory/inventory.repository';
import type { ServerProduct } from '../inventory/inventory.repository';
import MoneyField from '../settings/MoneyField';
import QuantityField from '../inventory/QuantityField';
import { purchaseTotals } from './purchase.service';

interface PurchaseDraft {
  supplierId: string;
  date: string;
  expectedDate: string;
  lines: PurchaseLine[];
  shippingCents: number;
  taxesCents: number;
  notes: string;
  acquisitionAllocation: 'value' | 'quantity';
}

interface ReceiptDraft {
  purchaseId: string;
  reference: string;
  date: string;
  locationId: string;
  lines: Array<{ lineId: string; quantityUnits: number; unitCostCents: number }>;
}

function emptyPurchaseDraft(): PurchaseDraft {
  return {
    supplierId: '',
    date: new Date().toISOString().slice(0, 10),
    expectedDate: '',
    lines: [{ id: crypto.randomUUID(), productId: '', quantityUnits: 1000, unitPriceCents: 0, discountCents: 0 }],
    shippingCents: 0,
    taxesCents: 0,
    notes: '',
    acquisitionAllocation: 'value',
  };
}

export default function ServerPurchasesPage() {
  const { t } = useTranslation();
  const [purchases, setPurchases] = useState<ApiPurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<ServerProduct[]>([]);
  const [locations, setLocations] = useState<StockLocation[]>([]);
  const [draft, setDraft] = useState<PurchaseDraft | null>(null);
  const [receiptDraft, setReceiptDraft] = useState<ReceiptDraft | null>(null);
  const [newLocationName, setNewLocationName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function refresh(): Promise<void> {
    const [loadedPurchases, loadedSuppliers, loadedProducts, loadedLocations] = await Promise.all([
      loadApiPurchases(),
      loadApiSuppliers(),
      loadServerProducts(),
      loadApiLocations(),
    ]);
    setPurchases(loadedPurchases);
    setSuppliers(loadedSuppliers);
    setProducts(loadedProducts);
    setLocations(loadedLocations);
  }

  useEffect(() => {
    let active = true;
    Promise.all([loadApiPurchases(), loadApiSuppliers(), loadServerProducts(), loadApiLocations()])
      .then(([loadedPurchases, loadedSuppliers, loadedProducts, loadedLocations]) => {
        if (!active) return;
        setPurchases(loadedPurchases);
        setSuppliers(loadedSuppliers);
        setProducts(loadedProducts);
        setLocations(loadedLocations);
      })
      .catch((cause: unknown) => {
        if (active) setError(getErrorKey(cause, 'api:requestFailed'));
      });
    return () => { active = false; };
  }, []);

  async function savePurchaseDraft(): Promise<void> {
    if (!draft || busy) return;
    setBusy(true);
    setError('');
    const operationPayload = {
      ...draft,
      expectedDate: draft.expectedDate || null,
      lines: draft.lines.filter((line) => line.productId),
      status: 'ordered' as const,
    };
    try {
      purchaseTotals(operationPayload);
      if (!operationPayload.supplierId || operationPayload.lines.length === 0 || operationPayload.lines.some((line) => !Number.isSafeInteger(line.quantityUnits) || line.quantityUnits <= 0)) {
        throw new Error('purchaseInvalid');
      }
      const pending = await prepareWorkflowOperation('inventory.purchase.order', JSON.stringify(operationPayload));
      const body = { id: pending.id, ...operationPayload };
      await saveApiPurchase(body, pending.key);
      completeWorkflowOperation('inventory.purchase.order');
      setDraft(null);
      await refresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) {
        completeWorkflowOperation('inventory.purchase.order');
      }
      setError(getErrorKey(cause, cause instanceof Error ? cause.message : 'api:requestFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function saveReceipt(): Promise<void> {
    if (!receiptDraft || busy) return;
    setBusy(true);
    setError('');
    const operationPayload = {
      ...receiptDraft,
      lines: receiptDraft.lines.filter((line) => line.quantityUnits > 0),
    };
    try {
      if (!operationPayload.reference.trim() || !operationPayload.locationId || operationPayload.lines.length === 0) throw new Error('purchaseInvalid');
      const pending = await prepareWorkflowOperation('inventory.purchase.receipt', JSON.stringify(operationPayload));
      const body = { id: pending.id, ...operationPayload };
      await receiveApiPurchase(receiptDraft.purchaseId, body, pending.key);
      completeWorkflowOperation('inventory.purchase.receipt');
      setReceiptDraft(null);
      await refresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) {
        completeWorkflowOperation('inventory.purchase.receipt');
      }
      setError(getErrorKey(cause, cause instanceof Error ? cause.message : 'api:requestFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function addLocation(): Promise<void> {
    if (!newLocationName.trim() || busy) return;
    setBusy(true);
    setError('');
    const locationDetails = { name: newLocationName.trim(), active: true };
    try {
      const pending = await prepareWorkflowOperation('inventory.location.create', JSON.stringify(locationDetails));
      const location: StockLocation = { id: pending.id, ...locationDetails };
      await createApiLocation(location, pending.key);
      completeWorkflowOperation('inventory.location.create');
      setNewLocationName('');
      setLocations(await loadApiLocations());
    } catch (cause) {
      setError(getErrorKey(cause, 'api:requestFailed'));
    } finally {
      setBusy(false);
    }
  }

  function openReceipt(purchase: ApiPurchaseOrder): void {
    const receiptQuantityByLine = new Map<string, number>();
    for (const receipt of purchase.receipts) {
      for (const line of receipt.lines) {
        receiptQuantityByLine.set(line.lineId, (receiptQuantityByLine.get(line.lineId) ?? 0) + line.quantityUnits);
      }
    }
    setReceiptDraft({
      purchaseId: purchase.id,
      reference: '',
      date: new Date().toISOString().slice(0, 10),
      locationId: locations.find((location) => location.active)?.id ?? '',
      lines: purchase.lines.map((line) => ({
        lineId: line.id,
        quantityUnits: Math.max(0, line.quantityUnits - (receiptQuantityByLine.get(line.id) ?? 0)),
        unitCostCents: line.unitPriceCents,
      })),
    });
  }

  return <Stack spacing={2}>
      <Typography variant="h5">{t('commerce:purchases')}</Typography>
    <Alert severity="info">{t('commerce:serverPurchaseSource')}</Alert>
    {error && <Alert severity="error">{t(error)}</Alert>}
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
      <Button variant="contained" disabled={busy || suppliers.length === 0 || products.length === 0} onClick={() => setDraft(emptyPurchaseDraft())}>
        {t('commerce:addOrder')}
      </Button>
      <TextField size="small" label={t('commerce:location')} value={newLocationName} onChange={(event) => setNewLocationName(event.target.value)} />
      <Button variant="outlined" disabled={busy || !newLocationName.trim()} onClick={() => void addLocation()}>{t('commerce:addLocation')}</Button>
    </Stack>
    {purchases.map((purchase) => {
      const supplier = suppliers.find((record) => record.id === purchase.supplierId);
      const canReceive = ['ordered', 'partiallyReceived'].includes(purchase.status);
      return <Card key={purchase.id} variant="outlined"><CardContent>
        <Stack spacing={1}>
          <Typography variant="h6">{purchase.number} · {supplier?.tradeName ?? purchase.supplierId}</Typography>
          <Typography>{purchase.date} · {t(`commerce:${purchase.status}`)} · {formatCurrency(purchaseTotals(purchase).totalCents / 100)}</Typography>
          {purchase.lines.map((line) => {
            const product = products.find((record) => record.id === line.productId);
            const receivedUnits = purchase.receipts.flatMap((receipt) => receipt.lines)
              .filter((receiptLine) => receiptLine.lineId === line.id)
              .reduce((sum, receiptLine) => sum + receiptLine.quantityUnits, 0);
            return <Typography key={line.id}>{product?.sku ?? line.productId} · {receivedUnits / 1000} / {line.quantityUnits / 1000}</Typography>;
          })}
          {canReceive && <Button disabled={busy || locations.length === 0} onClick={() => openReceipt(purchase)}>{t('commerce:receive')}</Button>}
        </Stack>
      </CardContent></Card>;
    })}

    <Dialog open={draft !== null} onClose={() => setDraft(null)} fullWidth maxWidth="md">
      <DialogTitle>{t('commerce:addOrder')}</DialogTitle>
      <DialogContent dividers>{draft && <Stack spacing={2} sx={{ pt: 1 }}>
        <TextField required select label={t('commerce:supplier')} value={draft.supplierId} onChange={(event) => setDraft({ ...draft, supplierId: event.target.value })}>
          {suppliers.filter((supplier) => supplier.active).map((supplier) => <MenuItem key={supplier.id} value={supplier.id}>{supplier.tradeName}</MenuItem>)}
        </TextField>
        <TextField required type="date" label={t('commerce:date')} value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} />
        <TextField type="date" label={t('commerce:expectedDate')} value={draft.expectedDate} onChange={(event) => setDraft({ ...draft, expectedDate: event.target.value })} />
        {draft.lines.map((line) => <Stack key={line.id} spacing={1}>
          <TextField required select label={t('commerce:product')} value={line.productId} onChange={(event) => {
            const selectedProduct = products.find((product) => product.id === event.target.value);
            setDraft({ ...draft, lines: draft.lines.map((currentLine) => currentLine.id === line.id
              ? { ...currentLine, productId: event.target.value, unitPriceCents: selectedProduct?.purchasePriceCents ?? 0 }
              : currentLine) });
          }}>
            {products.map((product) => <MenuItem key={product.id} value={product.id}>{product.sku} · {product.nameFr}</MenuItem>)}
          </TextField>
          <QuantityField label={t('commerce:quantity')} valueUnits={line.quantityUnits} onChange={(quantityUnits) => setDraft({ ...draft, lines: draft.lines.map((currentLine) => currentLine.id === line.id ? { ...currentLine, quantityUnits } : currentLine) })} />
          <MoneyField label={t('commerce:unitCost')} value={line.unitPriceCents} onChange={(unitPriceCents) => setDraft({ ...draft, lines: draft.lines.map((currentLine) => currentLine.id === line.id ? { ...currentLine, unitPriceCents: unitPriceCents ?? 0 } : currentLine) })} />
          <MoneyField label={t('commerce:discount')} value={line.discountCents} onChange={(discountCents) => setDraft({ ...draft, lines: draft.lines.map((currentLine) => currentLine.id === line.id ? { ...currentLine, discountCents: discountCents ?? 0 } : currentLine) })} />
        </Stack>)}
        <Button onClick={() => setDraft({ ...draft, lines: [...draft.lines, { id: crypto.randomUUID(), productId: '', quantityUnits: 1000, unitPriceCents: 0, discountCents: 0 }] })}>{t('commerce:addLine')}</Button>
        <MoneyField label={t('commerce:shipping')} value={draft.shippingCents} onChange={(shippingCents) => setDraft({ ...draft, shippingCents: shippingCents ?? 0 })} />
        <MoneyField label={t('commerce:taxes')} value={draft.taxesCents} onChange={(taxesCents) => setDraft({ ...draft, taxesCents: taxesCents ?? 0 })} />
        <TextField select label={t('commerce:allocation')} value={draft.acquisitionAllocation} onChange={(event) => setDraft({ ...draft, acquisitionAllocation: event.target.value as PurchaseDraft['acquisitionAllocation'] })}>
          <MenuItem value="value">{t('commerce:value')}</MenuItem><MenuItem value="quantity">{t('commerce:byQuantity')}</MenuItem>
        </TextField>
        <TextField label={t('commerce:notes')} multiline value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
      </Stack>}</DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={() => setDraft(null)}>{t('common:cancel')}</Button>
        <Button disabled={busy} onClick={() => void savePurchaseDraft()}>{t('common:save')}</Button>
      </DialogActions>
    </Dialog>

    <Dialog open={receiptDraft !== null} onClose={() => setReceiptDraft(null)} fullWidth maxWidth="md">
      <DialogTitle>{t('commerce:receive')}</DialogTitle>
      <DialogContent dividers>{receiptDraft && <Stack spacing={2} sx={{ pt: 1 }}>
        <TextField required label={t('commerce:reference')} value={receiptDraft.reference} onChange={(event) => setReceiptDraft({ ...receiptDraft, reference: event.target.value })} />
        <TextField required type="date" label={t('commerce:date')} value={receiptDraft.date} onChange={(event) => setReceiptDraft({ ...receiptDraft, date: event.target.value })} />
        <TextField required select label={t('commerce:location')} value={receiptDraft.locationId} onChange={(event) => setReceiptDraft({ ...receiptDraft, locationId: event.target.value })}>
          {locations.filter((location) => location.active).map((location) => <MenuItem key={location.id} value={location.id}>{location.name}</MenuItem>)}
        </TextField>
        {receiptDraft.lines.map((line) => <Stack key={line.lineId} direction={{ xs: 'column', sm: 'row' }} spacing={1}>
          <QuantityField label={t('commerce:quantity')} valueUnits={line.quantityUnits} onChange={(quantityUnits) => setReceiptDraft({ ...receiptDraft, lines: receiptDraft.lines.map((currentLine) => currentLine.lineId === line.lineId ? { ...currentLine, quantityUnits } : currentLine) })} />
          <MoneyField label={t('commerce:unitCost')} value={line.unitCostCents} onChange={(unitCostCents) => setReceiptDraft({ ...receiptDraft, lines: receiptDraft.lines.map((currentLine) => currentLine.lineId === line.lineId ? { ...currentLine, unitCostCents: unitCostCents ?? 0 } : currentLine) })} />
        </Stack>)}
      </Stack>}</DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={() => setReceiptDraft(null)}>{t('common:cancel')}</Button>
        <Button disabled={busy || !locations.length} onClick={() => void saveReceipt()}>{t('commerce:receive')}</Button>
      </DialogActions>
    </Dialog>
  </Stack>;
}
