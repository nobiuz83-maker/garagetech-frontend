import QuantityField from '../inventory/QuantityField';
import { useCommerceData } from '../inventory/commerce.hooks';
import { useState } from 'react';
import { Alert, Autocomplete, Button, Checkbox, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getProducts } from './product.storage';
import { productCompatibility } from './product.compatibility';
import { getVehicles } from '../vehicles/vehicle.storage';
import { getInventory, mergedInterventions } from '../inventory/inventory.storage';
import { stockFor, interventionStock, reservationUnits, consumedUnits } from '../inventory/inventory.service';
import { CommerceNotice, ConfirmAction } from '../inventory/CommerceUI';
import type { InterventionInput } from '../service/service.types';
import MoneyField from '../settings/MoneyField';
import { formatCurrency } from '../../app/i18n/formatters';
const read = () => ({ products: getProducts(), inventory: getInventory() });
export default function InterventionProducts({ value, interventionId, onChange, onStockChanged }: { value: InterventionInput; interventionId?: string; onChange: (draft: InterventionInput) => void; onStockChanged: () => void }) {
  const { t } = useTranslation();
  const store = useCommerceData(read);
  const [compatible, setCompatible] = useState(false);
  const [location, setLocation] = useState('');
  const [pending, setPending] = useState<{ lineId: string; action: 'reserve' | 'consume' | 'release' | 'return'; locationId: string } | null>(null);
  const vehicle = getVehicles().find(v => v.id === value.vehicleId);
  const state = store.data?.inventory;
  const products = (store.data?.products ?? []).filter(p => p.active && (!compatible || vehicle && productCompatibility(p, vehicle) === 'verified'));
  return <Stack spacing={2}>
    <Typography variant="h6">{t('commerce:usedParts')}</Typography>
    <CommerceNotice {...store} onClose={store.clear} />
    <FormControlLabel label={t('commerce:compatibleOnly')} control={<Checkbox checked={compatible} onChange={(_, v) => setCompatible(v)} />} />
    <Alert severity="info">{t('commerce:compatibilityHint')}</Alert>
    <Autocomplete options={products} value={null} getOptionLabel={p => `${p.sku} · ${p.name} · ${t(`commerce:${vehicle ? productCompatibility(p, vehicle) : 'unverified'}`)}`} isOptionEqualToValue={(a, b) => a.id === b.id} noOptionsText={t('commerce:empty')} onChange={(_, product) => {
      if (!product) return;
      const stock = stockFor(product.id);
      onChange({ ...value, parts: [...value.parts, { id: crypto.randomUUID(), productId: product.id, productSku: product.sku, name: product.name, quantity: 1, unitPrice: product.salePriceCents / 100, appliedCostCents: stock.physicalUnits ? stock.averageCostCents : product.purchasePriceCents, discountCents: 0, priceReason: '' }] });
    }} renderInput={params => <TextField {...params} label={t('commerce:searchProduct')} />} />
    <TextField select label={t('commerce:location')} value={location || state?.locations.find(l => l.active)?.id || ''} onChange={e => setLocation(e.target.value)}>{state?.locations.filter(l => l.active).map(l => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}</TextField>
    {value.parts.filter(part => part.productId).map(part => {
      const product = store.data?.products.find(p => p.id === part.productId);
      const reserved = state && interventionId ? reservationUnits(state, interventionId, part.id) : 0;
      const consumed = state && interventionId ? consumedUnits(state, interventionId, part.id) : 0;
      const locked = !!reserved || !!consumed;
      const stored = interventionId ? mergedInterventions().find(i => i.id === interventionId)?.parts.find(p => p.id === part.id) : undefined;
      const saved = stored && stored.quantity === part.quantity && stored.unitPrice === part.unitPrice && stored.productId === part.productId;
      const lineLocation = state?.movements.find(m => m.interventionId === interventionId && m.lineId === part.id && ['reservation', 'consumption'].includes(m.type))?.locationId || location || state?.locations.find(l => l.active)?.id || '';
      const update = (changes: Partial<typeof part>) => onChange({ ...value, parts: value.parts.map(p => p.id === part.id ? { ...p, ...changes } : p) });
      return <Stack key={part.id} spacing={1} sx={{ p: 2, border: 1, borderColor: 'divider' }}>
        <Typography>{part.productSku} · {part.name}</Typography>
        <Typography>{t('commerce:available')}: {stockFor(part.productId!).availableUnits / 1000} · {t('commerce:salePriceCents')}: {formatCurrency(part.unitPrice)} · {t('commerce:reserved')}: {reserved / 1000} · {t('commerce:consumed')}: {consumed / 1000}</Typography>
        <QuantityField label={t('commerce:quantity')} disabled={locked} valueUnits={Math.round(part.quantity*1000)} onChange={valueUnits => update({ quantity: valueUnits/1000 })} />
        <MoneyField disabled={locked} label={t('commerce:appliedPrice')} value={Math.round(part.unitPrice * 100)} onChange={v => {
          if (!locked) update({ unitPrice: (v ?? NaN) / 100 });
        }} />
        <TextField label={t('commerce:priceReason')} value={part.priceReason ?? ''} onChange={e => update({ priceReason: e.target.value })} />
        <MoneyField disabled={locked} label={t('commerce:discount')} value={part.discountCents ?? 0} onChange={v => update({ discountCents: v ?? NaN })} />
        <Button disabled={locked} onClick={() => onChange({ ...value, parts: value.parts.filter(p => p.id !== part.id) })}>{t('common:delete')}</Button>
        {!saved && <Typography variant="caption">{t('commerce:saveBeforeStock')}</Typography>}{product?.kind !== 'nonStocked' && <Stack direction="row" sx={{ flexWrap: 'wrap' }}>{(['reserve', 'consume', 'release', 'return'] as const).map(action => <Button key={action} disabled={!saved || ((action === 'reserve' || action === 'consume') && ['cancelled', 'completed'].includes(value.status)) || (action === 'reserve' && (locked)) || (action === 'consume' && !!consumed) || (action === 'release' && !reserved) || (action === 'return' && !consumed)} onClick={() => setPending({ lineId: part.id, action, locationId: lineLocation })}>{t(`commerce:${action}`)}</Button>)}</Stack>}
      </Stack>;
    })}
    <ConfirmAction error={store.message} open={!!pending} onClose={() => setPending(null)} onConfirm={() => pending && interventionId && store.run(() => {
      interventionStock(interventionId, pending.lineId, pending.action, pending.locationId);
      const saved = mergedInterventions().find(i => i.id === interventionId)!;
      onChange({ ...value, parts: saved.parts });
      onStockChanged();
      setPending(null);
    })} />
  </Stack>;
}
