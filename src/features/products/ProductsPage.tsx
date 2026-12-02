import { getInventory } from '../inventory/inventory.storage';
import { useCommerceData } from '../inventory/commerce.hooks';
import { useEffect, useState } from 'react';
import { Alert, Box, Button, Checkbox, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getProducts, getProductCategories, generateProductSku, saveProduct, saveProductCategory, setProductActive } from './product.storage';
import type { Product, ProductInput, ProductCategory } from './product.types';
import { getSuppliers } from '../suppliers/supplier.storage';
import { stockFor } from '../inventory/inventory.service';
import { CommerceTable, CommerceNotice, ConfirmAction } from '../inventory/CommerceUI';
import { margins, saleFromMarkup } from '../inventory/inventory.math';
import { formatCurrency, formatNumber } from '../../app/i18n/formatters';
import MoneyField from '../settings/MoneyField';
import { isInterventionApiEnabled } from '../interventions/intervention.repository';
import ServerProductsPage from './ServerProductsPage';
import { productInputSchema } from './product.validation';
import { focusFirstInvalidField } from '../../app/forms/fieldValidation';
const read = () => ({ products: getProducts(), categories: getProductCategories(), suppliers: getSuppliers(), inventory: getInventory() });
function empty(): ProductInput {
  return { sku: generateProductSku(), name: '', description: '', categoryId: getProductCategories().find(c => c.active && !c.parentId)?.id ?? '', subcategoryId: '', brand: '', manufacturerPartNumber: '', oemReference: '', alternativeReferences: [], barcode: '', primarySupplierId: '', unit: 'unit', kind: 'stocked', purchasePriceCents: 0, salePriceCents: 0, currency: 'CAD', minimumQuantity: 0, location: '', photo: '', notes: '', active: true, locksmith: { transponderType: '', radioFrequency: '', bladeType: '', fccId: '', icReference: '', buttonCount: null, remoteType: '', manufacturerCompatibility: '', compatibleYears: '', xhorseReference: '', autelReference: '' }, compatibilities: [] };
}

export default function ProductsPage() {
  if (isInterventionApiEnabled) return <ServerProductsPage />;
  return <LocalProductsPage />;
}

function LocalProductsPage() {
  const { t, i18n } = useTranslation();
  const english = i18n.resolvedLanguage?.startsWith('en');
  const store = useCommerceData(read);
  const [draft, setDraft] = useState<ProductInput | null>(null);
  const [editing, setEditing] = useState<string>();
  const [detail, setDetail] = useState<Product | null>(null);
  const [disable, setDisable] = useState<Product | null>(null);
  const [categoryDraft, setCategoryDraft] = useState<ProductCategory | null>(null);
  const [categorySubmitted, setCategorySubmitted] = useState(false);
  const [tab, setTab] = useState(0);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [brand, setBrand] = useState('');
  const [supplier, setSupplier] = useState('');
  const [availability, setAvailability] = useState('all');
  const [formTab, setFormTab] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const [validationAttempt, setValidationAttempt] = useState(0);
  const [saleRevision, setSaleRevision] = useState(0);
  const data = store.data;
  const productValidation = draft ? productInputSchema.safeParse(draft) : null;
  const fieldError = (fieldPath: string) => submitted && productValidation && !productValidation.success
    && productValidation.error.issues.some(issue => issue.path.join('.') === fieldPath);
  const fieldHelperText = (fieldPath: string) => fieldError(fieldPath) ? t('validation:serverField') : undefined;
  useEffect(() => {
    if (validationAttempt > 0 && productValidation && !productValidation.success) focusFirstInvalidField();
  }, [validationAttempt]);
  const categoryName = (id: string) => {
    const c = data?.categories.find(c => c.id === id);
    return c ? (english ? c.nameEn || c.nameFr : c.nameFr || c.nameEn) : '';
  };
  const products = (data?.products ?? []).filter(p => [p.sku, p.name, p.brand, p.manufacturerPartNumber, p.oemReference].join(' ').toLowerCase().includes(search.toLowerCase()) && (!category || p.categoryId === category || p.subcategoryId === category) && (!brand || p.brand === brand) && (!supplier || p.primarySupplierId === supplier) && (availability === 'all' || availability === 'available' && stockFor(p.id).availableUnits > 0 || availability === 'outOfStock' && stockFor(p.id).availableUnits === 0));
  function edit(product?: Product) {
    store.run(() => {
      setDraft(product ?? empty());
      setEditing(product?.id);
      setFormTab(0);
      setSubmitted(false);
    }, false);
  }
  return <Stack spacing={2}>
    <Typography variant="h5">{t('commerce:products')}</Typography>
    <CommerceNotice {...store} onClose={store.clear} />
    <Tabs value={tab} onChange={(_, v: number) => setTab(v)}>
      <Tab label={t('commerce:products')} />
      <Tab label={t('commerce:categories')} />
    </Tabs>
    {tab === 0 && <><Button variant="contained" disabled={!data} onClick={() => edit()}>{t('commerce:addProduct')}</Button><TextField label={t('commerce:search')} value={search} onChange={e => setSearch(e.target.value)} /><Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,1fr)' }, gap: 2 }}>
      <TextField select label={t('commerce:categoryId')} value={category} onChange={e => setCategory(e.target.value)}>
        <MenuItem value="">{t('commerce:all')}</MenuItem>{data?.categories.map(c => <MenuItem key={c.id} value={c.id}>{categoryName(c.id)}</MenuItem>)}
      </TextField>
      <TextField select label={t('commerce:brand')} value={brand} onChange={e => setBrand(e.target.value)}>
        <MenuItem value="">{t('commerce:all')}</MenuItem>{[...new Set(data?.products.map(p => p.brand).filter(Boolean))].map(b => <MenuItem key={b} value={b}>{b}</MenuItem>)}
      </TextField>
      <TextField select label={t('commerce:primarySupplierId')} value={supplier} onChange={e => setSupplier(e.target.value)}>
        <MenuItem value="">{t('commerce:all')}</MenuItem>{data?.suppliers.map(s => <MenuItem key={s.id} value={s.id}>{s.tradeName}</MenuItem>)}
      </TextField>
      <TextField select label={t('commerce:availability')} value={availability} onChange={e => setAvailability(e.target.value)}>{['all', 'available', 'outOfStock'].map(v => <MenuItem key={v} value={v}>{t(`commerce:${v}`)}</MenuItem>)}</TextField>
    </Box>
      <CommerceTable rows={products} columns={[
        ...['sku', 'manufacturerPartNumber', 'name', 'brand', 'location'].map(key => ({ key, label: `commerce:${key}`, value: (p: Product) => p[key as 'sku' | 'name'] })),
        { key: 'category', label: 'commerce:categoryId', value: p => categoryName(p.categoryId) },
        { key: 'supplier', label: 'commerce:primarySupplierId', value: p => data?.suppliers.find(s => s.id === p.primarySupplierId)?.tradeName ?? '' },
        { key: 'buy', label: 'commerce:purchasePriceCents', value: p => p.purchasePriceCents, render: p => formatCurrency(p.purchasePriceCents / 100) },
        { key: 'sell', label: 'commerce:salePriceCents', value: p => p.salePriceCents, render: p => formatCurrency(p.salePriceCents / 100) },
        { key: 'available', label: 'commerce:available', value: p => stockFor(p.id).availableUnits / 1000 },
        { key: 'reserved', label: 'commerce:reserved', value: p => stockFor(p.id).reservedUnits / 1000 },
        { key: 'active', label: 'commerce:status', value: p => t(`commerce:${p.active ? 'active' : 'inactive'}`) },
      ]} actions={p => <Stack direction="row" sx={{ flexWrap: 'wrap' }}>
        <Button onClick={() => setDetail(p)}>{t('service:details')}</Button>
        <Button onClick={() => edit(p)}>{t('service:edit')}</Button>
        <Button onClick={() => setDisable(p)}>{t(`commerce:${p.active ? 'deactivate' : 'activate'}`)}</Button>
      </Stack>} /></>}
    {tab === 1 && <><Button onClick={() => setCategoryDraft({ id: '', code: '', parentId: null, nameFr: '', nameEn: '', active: true })}>{t('commerce:addCategory')}</Button><CommerceTable rows={data?.categories ?? []} columns={[{ key: 'name', label: 'commerce:name', value: c => categoryName(c.id) }, { key: 'parent', label: 'commerce:parentCategory', value: c => c.parentId ? categoryName(c.parentId) : '' }, { key: 'active', label: 'commerce:status', value: c => t(`commerce:${c.active ? 'active' : 'inactive'}`) }]} actions={c => <Button onClick={() => setCategoryDraft(c)}>{t('service:edit')}</Button>} /></>}
    <Dialog open={!!draft} onClose={() => setDraft(null)} fullWidth maxWidth="md">
      <DialogTitle>{t(editing ? 'commerce:editProduct' : 'commerce:addProduct')}</DialogTitle>
      <DialogContent dividers>{draft && <Stack spacing={2}>
        <CommerceNotice {...store} onClose={store.clear} />
        <Tabs value={formTab} onChange={(_, v: number) => setFormTab(v)} variant="scrollable">{['general', 'locksmith', 'compatibilities'].map(k => <Tab key={k} label={t(`commerce:${k}`)} />)}</Tabs>
        {formTab === 0 && <>{(['sku', 'name', 'description', 'brand', 'manufacturerPartNumber', 'oemReference', 'barcode', 'unit', 'location', 'notes'] as const).map(key => <TextField key={key} label={t(`commerce:${key}`)} value={draft[key]} required={['sku', 'name', 'unit'].includes(key)} error={Boolean(fieldError(key))} helperText={fieldHelperText(key)} onChange={e => setDraft({ ...draft, [key]: e.target.value })} />)}
          <TextField label={t('commerce:alternativeReferences')} value={draft.alternativeReferences.join(',')} onChange={e => setDraft({ ...draft, alternativeReferences: e.target.value.split(',') })} />
          <TextField required select label={t('commerce:categoryId')} value={draft.categoryId} error={Boolean(fieldError('categoryId'))} helperText={fieldHelperText('categoryId')} onChange={e => setDraft({ ...draft, categoryId: e.target.value, subcategoryId: '' })}>{data?.categories.filter(c => !c.parentId && (c.active || c.id === draft.categoryId)).map(c => <MenuItem key={c.id} value={c.id}>{categoryName(c.id)}</MenuItem>)}</TextField>
          <TextField select label={t('commerce:subcategoryId')} value={draft.subcategoryId} error={Boolean(fieldError('subcategoryId'))} helperText={fieldHelperText('subcategoryId')} onChange={e => setDraft({ ...draft, subcategoryId: e.target.value })}>
            <MenuItem value="">{t('commerce:none')}</MenuItem>{data?.categories.filter(c => c.parentId === draft.categoryId && (c.active || c.id === draft.subcategoryId)).map(c => <MenuItem key={c.id} value={c.id}>{categoryName(c.id)}</MenuItem>)}
          </TextField>
          <TextField select label={t('commerce:primarySupplierId')} value={draft.primarySupplierId} onChange={e => setDraft({ ...draft, primarySupplierId: e.target.value })}>
            <MenuItem value="">{t('commerce:none')}</MenuItem>{data?.suppliers.filter(s => s.active || s.id === draft.primarySupplierId).map(s => <MenuItem key={s.id} value={s.id}>{s.tradeName}</MenuItem>)}
          </TextField>
          <TextField select label={t('commerce:kind')} value={draft.kind} onChange={e => setDraft({ ...draft, kind: e.target.value as ProductInput['kind'] })}>{['stocked', 'consumable', 'nonStocked'].map(k => <MenuItem key={k} value={k}>{t(`commerce:${k}`)}</MenuItem>)}</TextField>
          <MoneyField label={t('commerce:purchasePriceCents')} value={draft.purchasePriceCents} error={Boolean(fieldError('purchasePriceCents'))} helperText={fieldHelperText('purchasePriceCents')} onChange={v => setDraft({ ...draft, purchasePriceCents: v ?? NaN })} /><MoneyField key={`sale-${saleRevision}`} label={t('commerce:salePriceCents')} value={draft.salePriceCents} error={Boolean(fieldError('salePriceCents'))} helperText={fieldHelperText('salePriceCents')} onChange={v => setDraft({ ...draft, salePriceCents: v ?? NaN })} />
          <TextField label={t('commerce:markup')} type="number" defaultValue="" helperText={t('commerce:markupHint')} onBlur={e => {
            if (e.target.value) store.run(() => {
              setDraft({ ...draft, salePriceCents: saleFromMarkup(draft.purchasePriceCents, Number(e.target.value)) });
              setSaleRevision(v => v + 1);
            }, false);
          }} />
          <Typography>{t('commerce:grossMargin')}: {margins(draft.purchasePriceCents, draft.salePriceCents).grossMarginPercent === null ? '—' : formatNumber(margins(draft.purchasePriceCents, draft.salePriceCents).grossMarginPercent!, { maximumFractionDigits: 2 })}%</Typography>
          <TextField label={t('commerce:minimumQuantity')} type="number" value={draft.minimumQuantity} onChange={e => setDraft({ ...draft, minimumQuantity: Number(e.target.value) })} />
          <Button component="label">
            {t('commerce:photo')}
            <input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={e => {
              const f = e.target.files?.[0];
              if (!f) return;
              store.run(() => {
                if (f.size > 1000000 || !['image/png', 'image/jpeg', 'image/webp'].includes(f.type)) throw new Error('productInvalid');
                const reader = new FileReader();
                reader.onload = () => setDraft(current => current ? { ...current, photo: String(reader.result) } : current);
                reader.readAsDataURL(f);
              });
            }} />
          </Button>{draft.photo && <><Box component="img" src={draft.photo} alt={draft.name} sx={{ maxHeight: 140, objectFit: 'contain' }} /><Button onClick={() => setDraft({ ...draft, photo: '' })}>{t('commerce:removePhoto')}</Button></>}
          <FormControlLabel label={t('commerce:active')} control={<Checkbox checked={draft.active} onChange={(_, active) => setDraft({ ...draft, active })} />} /></>}
        {formTab === 1 && <>{(Object.keys(draft.locksmith) as (keyof ProductInput['locksmith'])[]).map(key => <TextField key={key} label={t(`commerce:${key}`)} type={key === 'buttonCount' ? 'number' : 'text'} value={draft.locksmith[key] ?? ''} error={Boolean(fieldError(`locksmith.${key}`))} helperText={fieldHelperText(`locksmith.${key}`)} onChange={e => setDraft({ ...draft, locksmith: { ...draft.locksmith, [key]: key === 'buttonCount' ? e.target.value === '' ? null : Number(e.target.value) : e.target.value } })} />)}</>}
        {formTab === 2 && <><Alert severity="info">{t('commerce:compatibilityHint')}</Alert>{draft.compatibilities.map((entry, index) => <Stack spacing={1} key={entry.id}>
          {(['make', 'model', 'generation', 'yearFrom', 'yearTo', 'engine', 'notes', 'source'] as const).map(key => { const fieldPath = `compatibilities.${index}.${key}`; return <TextField key={key} required={['make', 'model', 'yearFrom', 'yearTo'].includes(key)} label={t(`commerce:${key}`)} type={key.startsWith('year') ? 'number' : 'text'} value={entry[key]} error={Boolean(fieldError(fieldPath))} helperText={fieldHelperText(fieldPath)} onChange={e => setDraft({ ...draft, compatibilities: draft.compatibilities.map((c, j) => j === index ? { ...c, [key]: key.startsWith('year') ? Number(e.target.value) : e.target.value } : c) })} />; })}
          <FormControlLabel label={t('commerce:verified')} control={<Checkbox checked={entry.verified} onChange={(_, verified) => setDraft({ ...draft, compatibilities: draft.compatibilities.map((c, j) => j === index ? { ...c, verified } : c) })} />} />
          <Button onClick={() => setDraft({ ...draft, compatibilities: draft.compatibilities.filter(c => c.id !== entry.id) })}>{t('common:delete')}</Button>
        </Stack>)}<Button onClick={() => setDraft({ ...draft, compatibilities: [...draft.compatibilities, { id: crypto.randomUUID(), make: '', model: '', generation: '', yearFrom: new Date().getFullYear(), yearTo: new Date().getFullYear(), engine: '', notes: '', source: '', verified: false }] })}>{t('commerce:addCompatibility')}</Button></>}
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setDraft(null)}>{t('common:cancel')}</Button>
        <Button onClick={() => {
          if (!draft) return;
          setSubmitted(true);
          setValidationAttempt(attempt => attempt + 1);
          const validation = productInputSchema.safeParse(draft);
          if (!validation.success) {
            const firstInvalidPath = validation.error.issues[0]?.path[0];
            setFormTab(firstInvalidPath === 'locksmith' ? 1 : firstInvalidPath === 'compatibilities' ? 2 : 0);
            return;
          }
          store.run(() => {
            saveProduct(draft, editing);
            setDraft(null);
          });
        }}>{t('common:save')}</Button>
      </DialogActions>
    </Dialog>
    <Dialog open={!!detail} onClose={() => setDetail(null)} fullWidth maxWidth="md">
      <DialogTitle>{detail?.name}</DialogTitle>
      <DialogContent>{detail && <Stack spacing={1}>
        {Object.entries(detail).filter(([k]) => !['id', 'categoryId', 'subcategoryId', 'primarySupplierId', 'purchasePriceCents', 'salePriceCents', 'locksmith', 'compatibilities', 'photo', 'priceHistory'].includes(k)).map(([key, value]) => <Typography key={key}>
          <strong>{t(`commerce:${key}`, { defaultValue: key })}: </strong>{typeof value === 'boolean' ? t(`commerce:${value ? 'active' : 'inactive'}`) : String(value)}
        </Typography>)}
        <Typography>{t('commerce:categoryId')}: {categoryName(detail.categoryId)} / {categoryName(detail.subcategoryId)}</Typography>
        <Typography>{t('commerce:purchasePriceCents')}: {formatCurrency(detail.purchasePriceCents / 100)}</Typography>
        <Typography>{t('commerce:salePriceCents')}: {formatCurrency(detail.salePriceCents / 100)}</Typography>{detail.photo && <Box component="img" src={detail.photo} alt={detail.name} sx={{ maxHeight: 180, objectFit: 'contain' }} />}{detail.compatibilities.map(c => <Typography key={c.id}>{c.make} {c.model} {c.yearFrom}–{c.yearTo} · {c.source} · {t(`commerce:${c.verified ? 'verified' : 'unverified'}`)}</Typography>)}{Object.entries(detail.locksmith).filter(([, v]) => v !== '' && v !== null).map(([k, v]) => <Typography key={k}>{t(`commerce:${k}`)}: {v}</Typography>)}
        <Typography variant="h6">{t('commerce:priceHistory')}</Typography>{detail.priceHistory?.map((h, i) => <Typography key={i}>{h.timestamp} · {formatCurrency(h.purchasePriceCents / 100)} / {formatCurrency(h.salePriceCents / 100)}</Typography>)}
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setDetail(null)}>{t('common:close')}</Button>
      </DialogActions>
    </Dialog>
    <Dialog open={!!categoryDraft} onClose={() => setCategoryDraft(null)} fullWidth>
      <DialogTitle>{t('commerce:categories')}</DialogTitle>
      <DialogContent>{categoryDraft && <Stack spacing={2} sx={{ mt: 1 }}>
        <CommerceNotice {...store} onClose={store.clear} />{(['nameFr', 'nameEn'] as const).map(k => { const missingNames = categorySubmitted && !categoryDraft.nameFr.trim() && !categoryDraft.nameEn.trim(); return <TextField key={k} label={t(`catalog:${k}`)} error={missingNames} helperText={missingNames ? t('validation:required') : undefined} value={categoryDraft[k]} onChange={e => setCategoryDraft({ ...categoryDraft, [k]: e.target.value })} />; })}{!categoryDraft.id && <TextField select label={t('commerce:parentCategory')} value={categoryDraft.parentId ?? ''} onChange={e => setCategoryDraft({ ...categoryDraft, parentId: e.target.value || null })}>
          <MenuItem value="">{t('commerce:none')}</MenuItem>{data?.categories.filter(c => !c.parentId).map(c => <MenuItem key={c.id} value={c.id}>{categoryName(c.id)}</MenuItem>)}
        </TextField>}
        <FormControlLabel label={t('commerce:active')} control={<Checkbox checked={categoryDraft.active} onChange={(_, active) => setCategoryDraft({ ...categoryDraft, active })} />} />
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setCategoryDraft(null)}>{t('common:cancel')}</Button>
        <Button onClick={() => {
          if (!categoryDraft) return;
          setCategorySubmitted(true);
          if (!categoryDraft.nameFr.trim() && !categoryDraft.nameEn.trim()) {
            focusFirstInvalidField();
            return;
          }
          store.run(() => {
            saveProductCategory(categoryDraft, categoryDraft.id || undefined);
            setCategoryDraft(null);
            setCategorySubmitted(false);
          });
        }}>{t('common:save')}</Button>
      </DialogActions>
    </Dialog>
    <ConfirmAction error={store.message} open={!!disable} onClose={() => setDisable(null)} onConfirm={() => disable && store.run(() => {
      setProductActive(disable.id, !disable.active);
      setDisable(null);
    })} />
  </Stack>;
}
