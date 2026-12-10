import { useEffect, useState } from 'react';
import { Alert, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../app/api/httpClient';
import { completeWorkflowOperation, prepareWorkflowOperation } from '../../app/api/pendingWorkflowOperation';
import { getErrorKey } from '../../app/i18n/errors';
import { formatCurrency } from '../../app/i18n/formatters';
import { cancelApiPurchase, createApiLocation, loadApiLocations, loadApiPurchases, loadApiSupplierReturns, receiveApiPurchase, saveApiPurchase, saveApiSupplierReturn } from './purchase.repository';
import type { ApiPurchaseOrder } from './purchase.repository';
import type { PurchaseLine, StockLocation, SupplierReturn } from '../inventory/inventory.types';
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
  status: 'draft' | 'ordered';
}

interface ReceiptDraft {
  purchaseId: string;
  reference: string;
  date: string;
  locationId: string;
  lines: Array<{ lineId: string; quantityUnits: number; unitCostCents: number }>;
}

type SupplierReturnDraft = Omit<SupplierReturn, 'id'> & { id?: string };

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
    status: 'draft',
  };
}

export default function ServerPurchasesPage() {
  const { t } = useTranslation();
  const [purchases, setPurchases] = useState<ApiPurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [products, setProducts] = useState<ServerProduct[]>([]);
  const [locations, setLocations] = useState<StockLocation[]>([]);
  const [supplierReturns, setSupplierReturns] = useState<SupplierReturn[]>([]);
  const [activeTab, setActiveTab] = useState(0);
  const [draft, setDraft] = useState<PurchaseDraft | null>(null);
  const [editingPurchase, setEditingPurchase] = useState<ApiPurchaseOrder | null>(null);
  const [receiptDraft, setReceiptDraft] = useState<ReceiptDraft | null>(null);
  const [returnDraft, setReturnDraft] = useState<SupplierReturnDraft | null>(null);
  const [purchaseToCancel, setPurchaseToCancel] = useState<ApiPurchaseOrder | null>(null);
  const [newLocationName, setNewLocationName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function refresh(): Promise<void> {
    const [loadedPurchases, loadedSuppliers, loadedProducts, loadedLocations, loadedReturns] = await Promise.all([
      loadApiPurchases(),
      loadApiSuppliers(),
      loadServerProducts(),
      loadApiLocations(),
      loadApiSupplierReturns(),
    ]);
    setPurchases(loadedPurchases);
    setSuppliers(loadedSuppliers);
    setProducts(loadedProducts);
    setLocations(loadedLocations);
    setSupplierReturns(loadedReturns);
  }

  useEffect(() => {
    let active = true;
    Promise.all([loadApiPurchases(), loadApiSuppliers(), loadServerProducts(), loadApiLocations(), loadApiSupplierReturns()])
      .then(([loadedPurchases, loadedSuppliers, loadedProducts, loadedLocations, loadedReturns]) => {
        if (!active) return;
        setPurchases(loadedPurchases);
        setSuppliers(loadedSuppliers);
        setProducts(loadedProducts);
        setLocations(loadedLocations);
        setSupplierReturns(loadedReturns);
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
      status: draft.status,
    };
    try {
      purchaseTotals(operationPayload);
      if (!operationPayload.supplierId || operationPayload.lines.length === 0 || operationPayload.lines.some((line) => !Number.isSafeInteger(line.quantityUnits) || line.quantityUnits <= 0)) {
        throw new Error('purchaseInvalid');
      }
      const operationName = editingPurchase ? `inventory.purchase.order:${editingPurchase.id}` : 'inventory.purchase.order:create';
      const pending = await prepareWorkflowOperation(operationName, JSON.stringify(operationPayload), editingPurchase?.id);
      const body = { id: pending.id, ...operationPayload };
      await saveApiPurchase(body, pending.key, editingPurchase?.version);
      completeWorkflowOperation(operationName);
      setDraft(null);
      setEditingPurchase(null);
      await refresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) {
        completeWorkflowOperation(editingPurchase ? `inventory.purchase.order:${editingPurchase.id}` : 'inventory.purchase.order:create');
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

  async function cancelPurchase(): Promise<void> {
    if (!purchaseToCancel || busy) return;
    setBusy(true);
    setError('');
    const operationName = `inventory.purchase.cancel:${purchaseToCancel.id}`;
    const operationPayload = JSON.stringify({ purchaseId: purchaseToCancel.id });
    try {
      const pending = await prepareWorkflowOperation(operationName, operationPayload);
      await cancelApiPurchase(purchaseToCancel.id, pending.key);
      completeWorkflowOperation(operationName);
      setPurchaseToCancel(null);
      await refresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) {
        completeWorkflowOperation(operationName);
      }
      setError(getErrorKey(cause, 'api:requestFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function saveSupplierReturn(): Promise<void> {
    if (!returnDraft || busy) return;
    setBusy(true);
    setError('');
    const { id: existingId, ...operationPayload } = returnDraft;
    const operationName = existingId ? `inventory.supplier-return:${existingId}` : 'inventory.supplier-return:create';
    try {
      if (!operationPayload.number.trim() || !operationPayload.receiptId || !operationPayload.productId
        || !Number.isSafeInteger(operationPayload.quantityUnits) || operationPayload.quantityUnits <= 0
        || !Number.isSafeInteger(operationPayload.creditCents) || operationPayload.creditCents < 0
        || (operationPayload.status !== 'draft' && !operationPayload.locationId)) {
        throw new Error('purchaseInvalid');
      }
      const pending = await prepareWorkflowOperation(operationName, JSON.stringify(operationPayload), existingId);
      const record: SupplierReturn = { id: pending.id, ...operationPayload };
      await saveApiSupplierReturn(record, pending.key);
      completeWorkflowOperation(operationName);
      setReturnDraft(null);
      await refresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) {
        completeWorkflowOperation(operationName);
      }
      setError(getErrorKey(cause, cause instanceof Error ? cause.message : 'api:requestFailed'));
    } finally {
      setBusy(false);
    }
  }

  function openNewSupplierReturn(): void {
    const selectedReceipt = purchases.flatMap((purchase) => purchase.receipts)[0];
    const selectedPurchase = purchases.find((purchase) => purchase.id === selectedReceipt?.purchaseId);
    const selectedReceiptLine = selectedReceipt?.lines.find((receiptLine) => selectedPurchase?.lines.some((line) => line.id === receiptLine.lineId));
    const selectedProductId = selectedPurchase?.lines.find((line) => line.id === selectedReceiptLine?.lineId)?.productId ?? '';
    setReturnDraft({
      number: `RET-${Date.now()}`,
      receiptId: selectedReceipt?.id ?? '',
      productId: selectedProductId,
      quantityUnits: 1000,
      reason: '',
      status: 'draft',
      creditCents: 0,
      locationId: locations.find((location) => location.active)?.id ?? '',
    });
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
    <Tabs value={activeTab} onChange={(_, tabIndex: number) => setActiveTab(tabIndex)}>
      <Tab label={t('commerce:orders')} />
      <Tab label={t('commerce:receipts')} />
      <Tab label={t('commerce:supplierReturns')} />
    </Tabs>
    {activeTab === 0 && <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
      <Button variant="contained" disabled={busy || suppliers.length === 0 || products.length === 0} onClick={() => { setEditingPurchase(null); setDraft(emptyPurchaseDraft()); }}>
        {t('commerce:addOrder')}
      </Button>
      <TextField size="small" label={t('commerce:location')} value={newLocationName} onChange={(event) => setNewLocationName(event.target.value)} />
      <Button variant="outlined" disabled={busy || !newLocationName.trim()} onClick={() => void addLocation()}>{t('commerce:addLocation')}</Button>
    </Stack>}
    {activeTab === 0 && purchases.map((purchase) => {
      const supplier = suppliers.find((record) => record.id === purchase.supplierId);
      const canReceive = ['ordered', 'partiallyReceived'].includes(purchase.status);
      return <Card key={purchase.id} variant="outlined"><CardContent>
        <Stack spacing={1}>
          <Typography variant="h6">{purchase.number} · {supplier?.tradeName ?? purchase.supplierId}</Typography>
          <Typography>{purchase.date} · {t(`commerce:${purchase.status}`)} · {formatCurrency(purchaseTotals(purchase).totalCents / 100)}</Typography>
          {purchase.status === 'draft' && <Button disabled={busy} onClick={() => {
            setEditingPurchase(purchase);
            setDraft({
              supplierId: purchase.supplierId,
              date: purchase.date,
              expectedDate: purchase.expectedDate,
              lines: purchase.lines,
              shippingCents: purchase.shippingCents,
              taxesCents: purchase.taxesCents,
              notes: purchase.notes,
              acquisitionAllocation: purchase.acquisitionAllocation,
              status: 'draft',
            });
          }}>{t('service:edit')}</Button>}
          {purchase.lines.map((line) => {
            const product = products.find((record) => record.id === line.productId);
            const receivedUnits = purchase.receipts.flatMap((receipt) => receipt.lines)
              .filter((receiptLine) => receiptLine.lineId === line.id)
              .reduce((sum, receiptLine) => sum + receiptLine.quantityUnits, 0);
            return <Typography key={line.id}>{product?.sku ?? line.productId} · {receivedUnits / 1000} / {line.quantityUnits / 1000}</Typography>;
          })}
          {canReceive && <Button disabled={busy || locations.length === 0} onClick={() => openReceipt(purchase)}>{t('commerce:receive')}</Button>}
          {!['cancelled', 'received'].includes(purchase.status) && <Button color="warning" disabled={busy} onClick={() => setPurchaseToCancel(purchase)}>{t('commerce:cancelOrder')}</Button>}
        </Stack>
      </CardContent></Card>;
    })}
    {activeTab === 1 && purchases.flatMap((purchase) => purchase.receipts.map((receipt) => (
      <Card key={receipt.id} variant="outlined"><CardContent>
        <Typography variant="h6">{receipt.reference}</Typography>
        <Typography>{purchase.number} · {receipt.date} · {receipt.lines.reduce((total, line) => total + line.quantityUnits, 0) / 1000} {t('commerce:quantity')}</Typography>
      </CardContent></Card>
    )))}
    {activeTab === 2 && <Stack spacing={1}>
      <Button disabled={busy || purchases.every((purchase) => purchase.receipts.length === 0)} onClick={openNewSupplierReturn}>{t('commerce:addReturn')}</Button>
      {supplierReturns.map((supplierReturn) => {
        const receipt = purchases.flatMap((purchase) => purchase.receipts).find((record) => record.id === supplierReturn.receiptId);
        const product = products.find((record) => record.id === supplierReturn.productId);
        return <Card key={supplierReturn.id} variant="outlined"><CardContent>
          <Stack spacing={1}>
            <Typography variant="h6">{supplierReturn.number} · {product?.sku ?? supplierReturn.productId}</Typography>
            <Typography>{receipt?.reference ?? supplierReturn.receiptId} · {supplierReturn.quantityUnits / 1000} · {t(`commerce:${supplierReturn.status}`)} · {formatCurrency(supplierReturn.creditCents / 100)}</Typography>
            {supplierReturn.status !== 'credited' && <Button disabled={busy} onClick={() => setReturnDraft(supplierReturn.status === 'sent' ? { ...supplierReturn, status: 'credited' } : supplierReturn)}>
              {supplierReturn.status === 'sent' ? t('commerce:credited') : t('service:edit')}
            </Button>}
          </Stack>
        </CardContent></Card>;
      })}
    </Stack>}

    <Dialog open={purchaseToCancel !== null} onClose={() => !busy && setPurchaseToCancel(null)}>
      <DialogTitle>{t('commerce:cancelOrder')}</DialogTitle>
      <DialogContent>{purchaseToCancel?.number}</DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={() => setPurchaseToCancel(null)}>{t('common:cancel')}</Button>
        <Button color="warning" disabled={busy} onClick={() => void cancelPurchase()}>{t('commerce:cancelOrder')}</Button>
      </DialogActions>
    </Dialog>

    <Dialog open={returnDraft !== null} onClose={() => !busy && setReturnDraft(null)} fullWidth>
      <DialogTitle>{t('commerce:supplierReturns')}</DialogTitle>
      <DialogContent dividers>{returnDraft && <Stack spacing={2} sx={{ pt: 1 }}>
        <TextField required label={t('commerce:number')} value={returnDraft.number} onChange={(event) => setReturnDraft({ ...returnDraft, number: event.target.value })} />
        <TextField required select label={t('commerce:receipt')} value={returnDraft.receiptId} onChange={(event) => {
          const receipt = purchases.flatMap((purchase) => purchase.receipts).find((record) => record.id === event.target.value);
          const purchase = purchases.find((record) => record.id === receipt?.purchaseId);
          const receiptLine = receipt?.lines.find((line) => purchase?.lines.some((purchaseLine) => purchaseLine.id === line.lineId));
          const productId = purchase?.lines.find((line) => line.id === receiptLine?.lineId)?.productId ?? '';
          setReturnDraft({ ...returnDraft, receiptId: event.target.value, productId });
        }}>
          {purchases.flatMap((purchase) => purchase.receipts.map((receipt) => <MenuItem key={receipt.id} value={receipt.id}>{receipt.reference}</MenuItem>))}
        </TextField>
        <TextField required select label={t('commerce:product')} value={returnDraft.productId} onChange={(event) => setReturnDraft({ ...returnDraft, productId: event.target.value })}>
          {(() => {
            const receipt = purchases.flatMap((purchase) => purchase.receipts).find((record) => record.id === returnDraft.receiptId);
            const purchase = purchases.find((record) => record.id === receipt?.purchaseId);
            return purchase?.lines.filter((line) => receipt?.lines.some((receiptLine) => receiptLine.lineId === line.id)).map((line) => {
              const product = products.find((record) => record.id === line.productId);
              return <MenuItem key={line.productId} value={line.productId}>{product?.sku ?? line.productId} · {product?.nameFr ?? ''}</MenuItem>;
            });
          })()}
        </TextField>
        <QuantityField label={t('commerce:quantity')} valueUnits={returnDraft.quantityUnits} onChange={(quantityUnits) => setReturnDraft({ ...returnDraft, quantityUnits })} />
        <TextField label={t('commerce:reason')} value={returnDraft.reason} onChange={(event) => setReturnDraft({ ...returnDraft, reason: event.target.value })} />
        <MoneyField label={t('commerce:credit')} value={returnDraft.creditCents} onChange={(creditCents) => setReturnDraft({ ...returnDraft, creditCents: creditCents ?? 0 })} />
        <TextField select label={t('commerce:status')} value={returnDraft.status} onChange={(event) => setReturnDraft({ ...returnDraft, status: event.target.value as SupplierReturn['status'] })}>
          {(['draft', 'sent', 'credited'] as const).map((status) => <MenuItem key={status} value={status}>{t(`commerce:${status}`)}</MenuItem>)}
        </TextField>
        {returnDraft.status !== 'draft' && <TextField required select label={t('commerce:location')} value={returnDraft.locationId} onChange={(event) => setReturnDraft({ ...returnDraft, locationId: event.target.value })}>
          {locations.filter((location) => location.active).map((location) => <MenuItem key={location.id} value={location.id}>{location.name}</MenuItem>)}
        </TextField>}
      </Stack>}</DialogContent>
      <DialogActions>
        <Button disabled={busy} onClick={() => setReturnDraft(null)}>{t('common:cancel')}</Button>
        <Button disabled={busy} onClick={() => void saveSupplierReturn()}>{t('common:save')}</Button>
      </DialogActions>
    </Dialog>

    <Dialog open={draft !== null} onClose={() => setDraft(null)} fullWidth maxWidth="md">
      <DialogTitle>{t('commerce:addOrder')}</DialogTitle>
      <DialogContent dividers>{draft && <Stack spacing={2} sx={{ pt: 1 }}>
        <TextField required select label={t('commerce:supplier')} value={draft.supplierId} onChange={(event) => setDraft({ ...draft, supplierId: event.target.value })}>
          {suppliers.filter((supplier) => supplier.active).map((supplier) => <MenuItem key={supplier.id} value={supplier.id}>{supplier.tradeName}</MenuItem>)}
        </TextField>
        <TextField required type="date" label={t('commerce:date')} value={draft.date} onChange={(event) => setDraft({ ...draft, date: event.target.value })} />
        <TextField type="date" label={t('commerce:expectedDate')} value={draft.expectedDate} onChange={(event) => setDraft({ ...draft, expectedDate: event.target.value })} />
        <TextField select label={t('commerce:status')} value={draft.status} onChange={(event) => setDraft({ ...draft, status: event.target.value as PurchaseDraft['status'] })}>
          <MenuItem value="draft">{t('commerce:draft')}</MenuItem><MenuItem value="ordered">{t('commerce:ordered')}</MenuItem>
        </TextField>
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
        <Button disabled={busy} onClick={() => { setDraft(null); setEditingPurchase(null); }}>{t('common:cancel')}</Button>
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
