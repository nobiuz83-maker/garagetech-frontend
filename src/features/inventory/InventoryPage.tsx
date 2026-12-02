import { useCommerceData } from './commerce.hooks';
import { useEffect, useState } from 'react';
import { Alert, Box, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getInventory } from './inventory.storage';
import { stockFor, adjustStock, transferStock, saveLocation, adjustBy } from './inventory.service';
import { getProducts, getProductCategories } from '../products/product.storage';
import { getSuppliers } from '../suppliers/supplier.storage';
import { inventoryAlerts, inventoryReport, csvExport, downloadFile } from './inventory.reports';
import type { ReportName } from './inventory.reports';
import { exportInventoryBackup, importInventoryBackup } from './inventory.backup';
import { CommerceTable, CommerceNotice, ConfirmAction } from './CommerceUI';
import { formatCurrency } from '../../app/i18n/formatters';
import { focusFirstInvalidField } from '../../app/forms/fieldValidation';
const read = () => ({ state: getInventory(), products: getProducts(), categories: getProductCategories(), suppliers: getSuppliers(), alerts: inventoryAlerts() });
export default function InventoryPage({ initialTab = 0 }: { initialTab?: number }) {
  const { t, i18n } = useTranslation();
  const store = useCommerceData(read);
  const [tab, setTab] = useState(initialTab);
  const [action, setAction] = useState<{ type: 'count' | 'transfer' | 'positiveAdjustment' | 'negativeAdjustment'; productId: string; source: string; destination: string; quantity: string; reason: string } | null>(null);
  const [location, setLocation] = useState<{ id?: string; name: string; active: boolean } | null>(null);
  const [confirm, setConfirm] = useState<'stock' | 'import' | null>(null);
  const [backup, setBackup] = useState('');
  const [report, setReport] = useState<ReportName>('valuation');
  const [filters, setFilters] = useState({ from: '', to: '', categoryId: '', supplierId: '' });
  const [search, setSearch] = useState('');
  const [submittedAction, setSubmittedAction] = useState(false);
  const [submittedLocation, setSubmittedLocation] = useState(false);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const data = store.data;
  const actionFieldError = (fieldName: 'source' | 'destination' | 'quantity' | 'reason') => {
    if (!submittedAction || !action) return false;
    if (fieldName === 'source') return !action.source || !data?.state.locations.some(stockLocation => stockLocation.id === action.source && stockLocation.active);
    if (fieldName === 'destination') return action.type === 'transfer' && (!action.destination || action.destination === action.source || !data?.state.locations.some(stockLocation => stockLocation.id === action.destination && stockLocation.active));
    if (fieldName === 'reason') return action.type !== 'count' && !action.reason.trim();
    const quantity = Number(action.quantity);
    return !Number.isFinite(quantity) || quantity < 0 || action.type !== 'count' && quantity === 0;
  };
  const locationNameError = submittedLocation && Boolean(location) && !location!.name.trim();
  useEffect(() => { if (validationAttempt > 0) focusFirstInvalidField(); }, [validationAttempt]);
  function openStockAction(nextAction: NonNullable<typeof action>): void {
    setSubmittedAction(false);
    setAction(nextAction);
  }
  function closeStockAction(): void {
    setSubmittedAction(false);
    setAction(null);
  }
  function openLocationEditor(nextLocation: NonNullable<typeof location>): void {
    setSubmittedLocation(false);
    setLocation(nextLocation);
  }
  function closeLocationEditor(): void {
    setSubmittedLocation(false);
    setLocation(null);
  }
  function requestStockConfirmation(): void {
    if (!action) return;
    setSubmittedAction(true);
    setValidationAttempt(attempt => attempt + 1);
    if (['source', 'destination', 'quantity', 'reason'].some(fieldName => actionFieldError(fieldName as 'source' | 'destination' | 'quantity' | 'reason'))) return;
    setConfirm('stock');
  }
  const products = data?.products ?? [];
  const locationName = (id: string) => data?.state.locations.find(l => l.id === id)?.name ?? '';
  let rows: ReturnType<typeof inventoryReport> = [];
  let reportError = '';
  try {
    rows = inventoryReport(report, filters);
  } catch {
    reportError = 'commerceStorage';
  }
  const reorder = products.filter(p => p.active && p.kind !== 'nonStocked' && stockFor(p.id).availableUnits <= p.minimumQuantity * 1000);
  const stats = { active: products.filter(p => p.active).length, inStock: products.filter(p => stockFor(p.id).physicalUnits > 0).length, valuation: products.reduce((sum, p) => sum + BigInt(stockFor(p.id).valueCents), 0n), outOfStock: data?.alerts.filter(a => a.type === 'outOfStock').length ?? 0, belowMinimum: data?.alerts.filter(a => a.type === 'belowMinimum').length ?? 0, pendingOrders: data?.state.orders.filter(o => ['ordered', 'partiallyReceived'].includes(o.status)).length ?? 0, reserved: products.filter(p => stockFor(p.id).reservedUnits > 0).length };
  return <Stack spacing={2}>
    <Typography variant="h5">{t('commerce:inventory')}</Typography>
    <CommerceNotice {...store} onClose={store.clear} />
    <Tabs value={tab} onChange={(_, v: number) => setTab(v)} variant="scrollable">{['overview', 'stock', 'movements', 'locations', 'reports', 'backup'].map(k => <Tab key={k} label={t(`commerce:${k}`)} />)}</Tabs>
    {tab === 0 && <><Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3,1fr)' }, gap: 2 }}>{Object.entries(stats).map(([key, value]) => <Card key={key} variant="outlined">
      <CardContent>
        <Typography>{t(`commerce:${key}`)}</Typography>
        <Typography variant="h5">{key === 'valuation' ? formatCurrency(Number(value) / 100) : String(value)}</Typography>
      </CardContent>
    </Card>)}</Box>{data?.alerts.map((a, i) => <Alert key={i} severity="warning">{t(`commerce:${a.type}`)} · {a.reference}</Alert>)}<Button onClick={() => downloadFile('reorder.csv', csvExport(reorder.map(p => ({ sku: p.sku, name: p.name, available: stockFor(p.id).availableUnits / 1000, ordered: stockFor(p.id).orderedUnits / 1000, minimum: p.minimumQuantity }))), 'text/csv;charset=utf-8')}>{t('commerce:reorderList')}</Button><Typography>{t('commerce:noAutomaticOrders')}</Typography><Typography variant="h6">{t('commerce:recentMovements')}</Typography>{data?.state.movements.slice(-5).reverse().map(m=><Typography key={m.id}>{m.timestamp} · {products.find(p=>p.id===m.productId)?.name} · {t(`commerce:${m.type}`)} · {m.quantityUnits/1000}</Typography>)}</>}
    {tab === 1 && <><TextField label={t('commerce:search')} value={search} onChange={e => setSearch(e.target.value)} /><CommerceTable rows={products.filter(p => p.kind !== 'nonStocked' && `${p.sku} ${p.name}`.toLowerCase().includes(search.toLowerCase()))} columns={[{ key: 'sku', label: 'commerce:sku', value: p => p.sku }, { key: 'name', label: 'commerce:name', value: p => p.name }, ...(['physicalUnits', 'reservedUnits', 'availableUnits', 'orderedUnits'] as const).map(key => ({ key, label: `commerce:${key}`, value: (p: typeof products[number]) => stockFor(p.id)[key] / 1000 })), { key: 'average', label: 'commerce:averageCost', value: p => stockFor(p.id).averageCostCents, render: p => formatCurrency(stockFor(p.id).averageCostCents / 100) }, { key: 'value', label: 'commerce:valuation', value: p => stockFor(p.id).valueCents, render: p => formatCurrency(stockFor(p.id).valueCents / 100) }]} actions={p => <><Button onClick={() => openStockAction({ type: 'count', productId: p.id, source: data?.state.locations[0]?.id ?? '', destination: '', quantity: String(stockFor(p.id, undefined, data?.state.locations[0]?.id).physicalUnits / 1000), reason: '' })}>{t('commerce:count')}</Button>{(['positiveAdjustment', 'negativeAdjustment'] as const).map(type => <Button key={type} onClick={() => openStockAction({ type, productId: p.id, source: data?.state.locations[0]?.id ?? '', destination: '', quantity: '1', reason: '' })}>{t(`commerce:${type}`)}</Button>)}<Button onClick={() => openStockAction({ type: 'transfer', productId: p.id, source: data?.state.locations[0]?.id ?? '', destination: data?.state.locations[1]?.id ?? '', quantity: '1', reason: '' })}>{t('commerce:transfer')}</Button></>} /></>}
    {tab === 2 && <CommerceTable rows={[...(data?.state.movements ?? [])].reverse()} columns={[{ key: 'date', label: 'commerce:date', value: m => m.timestamp }, { key: 'product', label: 'commerce:name', value: m => products.find(p => p.id === m.productId)?.name ?? m.productId }, { key: 'type', label: 'commerce:type', value: m => t(`commerce:${m.type}`) }, { key: 'quantity', label: 'commerce:quantity', value: m => m.quantityUnits / 1000 }, { key: 'location', label: 'commerce:location', value: m => locationName(m.locationId) }, { key: 'ref', label: 'commerce:reference', value: m => m.documentId }, { key: 'reason', label: 'commerce:reason', value: m => m.reason }, { key: 'actor', label: 'commerce:actor', value: m => m.actor }]} />}
    {tab === 3 && <><Button onClick={() => openLocationEditor({ name: '', active: true })}>{t('commerce:addLocation')}</Button><Alert severity="info">{t('commerce:locationHint')}</Alert><CommerceTable rows={data?.state.locations ?? []} columns={[{ key: 'name', label: 'commerce:name', value: l => l.name }, { key: 'active', label: 'commerce:status', value: l => t(`commerce:${l.active ? 'active' : 'inactive'}`) }]} actions={l => <Button onClick={() => openLocationEditor(l)}>{t('service:edit')}</Button>} /></>}
    {tab === 4 && <><TextField select label={t('commerce:reports')} value={report} onChange={e => setReport(e.target.value as ReportName)}>{['valuation', 'outOfStock', 'belowMinimum', 'movements', 'supplierPurchases', 'interventionConsumption', 'mostUsed', 'noMovement', 'counts'].map(k => <MenuItem key={k} value={k}>{t(`commerce:${k}`)}</MenuItem>)}</TextField>{(['from', 'to'] as const).map(k => <TextField key={k} label={t(`commerce:${k}`)} type="date" slotProps={{ inputLabel: { shrink: true } }} value={filters[k]} onChange={e => setFilters({ ...filters, [k]: e.target.value })} />)}<TextField select label={t('commerce:categoryId')} value={filters.categoryId} onChange={e => setFilters({ ...filters, categoryId: e.target.value })}>
      <MenuItem value="">{t('commerce:all')}</MenuItem>{data?.categories.map(c => <MenuItem key={c.id} value={c.id}>{i18n.resolvedLanguage?.startsWith('en') ? c.nameEn : c.nameFr}</MenuItem>)}
    </TextField><TextField select label={t('commerce:supplier')} value={filters.supplierId} onChange={e => setFilters({ ...filters, supplierId: e.target.value })}>
        <MenuItem value="">{t('commerce:all')}</MenuItem>{data?.suppliers.map(s => <MenuItem key={s.id} value={s.id}>{s.tradeName}</MenuItem>)}
      </TextField><Alert severity="info">{t('commerce:reportHint')}</Alert>{reportError && <Alert severity="error">{t(`commerce:${reportError}`)}</Alert>}<Button onClick={() => downloadFile(`${report}.csv`, csvExport(rows.map(row => ({ [t('commerce:reference')]: row.reference, [t('commerce:name')]: row.name, [t('commerce:date')]: row.date, [t('commerce:quantity')]: row.quantity, [t('commerce:amountCents')]: row.amountCents }))), 'text/csv;charset=utf-8')}>{t('commerce:exportCsv')}</Button><CommerceTable rows={rows.map((r, i) => ({ ...r, id: String(i) }))} columns={[{ key: 'reference', label: 'commerce:reference', value: r => r.reference }, { key: 'name', label: 'commerce:name', value: r => r.name }, { key: 'date', label: 'commerce:date', value: r => r.date }, { key: 'quantity', label: 'commerce:quantity', value: r => r.quantity }, { key: 'amount', label: 'commerce:amount', value: r => r.amountCents, render: r => formatCurrency(r.amountCents / 100) }]} /></>}
    {tab === 5 && <><Alert severity="info">{t('commerce:backupHint')}</Alert><Button onClick={() => store.run(() => downloadFile('vicartech-inventory.json', exportInventoryBackup(), 'application/json'))}>{t('commerce:exportBackup')}</Button><Button component="label">
      {t('commerce:importBackup')}
      <input hidden type="file" accept="application/json" onChange={e => {
        const f = e.target.files?.[0];
        if (!f) return;
        const reader = new FileReader();
        reader.onload = () => {
          setBackup(String(reader.result));
          setConfirm('import');
        };
        reader.readAsText(f);
      }} />
    </Button></>}
    <Dialog open={!!action} onClose={closeStockAction} fullWidth>
      <DialogTitle>{t(`commerce:${action?.type ?? 'count'}`)}</DialogTitle>
      <DialogContent dividers>{action && <Stack spacing={2}>
        <CommerceNotice {...store} onClose={store.clear} />
        <TextField required select label={t('commerce:sourceLocation')} value={action.source} error={actionFieldError('source')} helperText={actionFieldError('source') ? t('validation:required') : undefined} onChange={e => setAction({ ...action, source: e.target.value, quantity: action.type === 'count' ? String(stockFor(action.productId, undefined, e.target.value).physicalUnits / 1000) : action.quantity })}>{data?.state.locations.map(l => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}</TextField>{action.type === 'transfer' && <TextField required select label={t('commerce:destinationLocation')} value={action.destination} error={actionFieldError('destination')} helperText={actionFieldError('destination') ? t('validation:serverField') : undefined} onChange={e => setAction({ ...action, destination: e.target.value })}>{data?.state.locations.filter(l => l.active).map(l => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}</TextField>}
        <TextField required label={t(action.type === 'count' ? 'commerce:countedQuantity' : 'commerce:quantity')} value={action.quantity} error={actionFieldError('quantity')} helperText={actionFieldError('quantity') ? t('commerce:quantityInvalid') : undefined} onChange={e => setAction({ ...action, quantity: e.target.value })} />
        <TextField required={action.type !== 'count'} label={t('commerce:reason')} value={action.reason} error={actionFieldError('reason')} helperText={actionFieldError('reason') ? t('validation:required') : undefined} onChange={e => setAction({ ...action, reason: e.target.value })} />{action.type === 'count' && <><Typography>{t('commerce:theoretical')}: {stockFor(action.productId, undefined, action.source).physicalUnits / 1000}</Typography><Typography>{t('commerce:difference')}: {Number(action.quantity) - stockFor(action.productId, undefined, action.source).physicalUnits / 1000}</Typography><Typography>{t('commerce:differenceValue')}: {formatCurrency((Number(action.quantity) - stockFor(action.productId, undefined, action.source).physicalUnits / 1000) * stockFor(action.productId).averageCostCents / 100)}</Typography></>}
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={closeStockAction}>{t('common:cancel')}</Button>
        <Button onClick={requestStockConfirmation}>{t('commerce:apply')}</Button>
      </DialogActions>
    </Dialog>
    <Dialog open={!!location} onClose={closeLocationEditor} fullWidth>
      <DialogTitle>{t('commerce:locations')}</DialogTitle>
      <DialogContent>{location && <Stack spacing={2} sx={{ mt: 1 }}>
        <TextField required label={t('commerce:name')} value={location.name} error={locationNameError} helperText={locationNameError ? t('validation:required') : undefined} onChange={e => setLocation({ ...location, name: e.target.value })} />
        <TextField select label={t('commerce:status')} value={String(location.active)} onChange={e => setLocation({ ...location, active: e.target.value === 'true' })}>{[true, false].map(v => <MenuItem key={String(v)} value={String(v)}>{t(`commerce:${v ? 'active' : 'inactive'}`)}</MenuItem>)}</TextField>
        <CommerceNotice {...store} onClose={store.clear} />
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={closeLocationEditor}>{t('common:cancel')}</Button>
        <Button onClick={() => {
          if (!location) return;
          setSubmittedLocation(true);
          if (!location.name.trim()) { setValidationAttempt(attempt => attempt + 1); return; }
          store.run(() => {
          saveLocation(location.name, location.id, location.active);
          setLocation(null);
          });
        }}>{t('common:save')}</Button>
      </DialogActions>
    </Dialog>
    <ConfirmAction error={store.message} open={!!confirm} onClose={() => setConfirm(null)} onConfirm={() => store.run(() => {
      if (confirm === 'import') importInventoryBackup(backup, true); else if (action) {
        if (action.type === 'count') adjustStock(action.productId, action.source, Number(action.quantity), action.reason, true); else if (action.type === 'transfer') transferStock(action.productId, action.source, action.destination, Number(action.quantity), action.reason); else adjustBy(action.productId, action.source, Number(action.quantity), action.type, action.reason);
        setAction(null);
      }
      setConfirm(null);
    })} />
  </Stack>;
}
