import { validateServicePrice } from './settings.validation';
import { useState } from 'react';
import { Alert, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Snackbar, Stack, Switch, FormControlLabel, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { addCustomService, getCustomServiceIssues, getAllServices, normalizeSearch, serviceCategories, serviceName, setServiceActive, updateService } from '../catalog/catalog.storage';
import type { CustomServiceInput, GarageService } from '../catalog/catalog.types';
import { getServicePricing, saveServicePricing } from './settings.storage';
import type { ServicePricing } from './settings.types';
import PricingEditor from './PricingEditor';
import { formatCurrency } from '../../app/i18n/formatters';
import { saveApiCatalogOverride } from '../catalog/catalog.repository';
import { isServerCatalogEnabled, upsertServerCatalogOverride } from '../catalog/catalog.storage';
export default function CatalogSettings() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? 'fr-CA';
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [filter, setFilter] = useState('all');
  const [, refresh] = useState(0);
  const [customSubmitted, setCustomSubmitted] = useState(false);
  const [customTouched, setCustomTouched] = useState<string[]>([]);
  const [draft, setDraft] = useState<CustomServiceInput | null>(null);
  const [editing, setEditing] = useState<string>();
  const [pricingSubmitted, setPricingSubmitted] = useState(false);
  const [price, setPrice] = useState<ServicePricing | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(false);
  let services: GarageService[] = [];
  let loadError = false;
  try {
    services = getAllServices();
  } catch {
    loadError = true;
  }
  async function run(action: () => void | Promise<void>) {
    try {
      await action();
      refresh(v => v + 1);
      setError('');
      setNotice(true);
    }
    catch (e) {
      if (e instanceof Error && e.message === 'pricingInvalid' && price && validateServicePrice(price).length) {
        setError('');
        return;
      }
      const code = e instanceof Error ? e.message : '';
      setError(['duplicate', 'nameRequired', 'categoryRequired'].includes(code) ? `catalog:${code}` : code === 'pricingInvalid' ? 'settings:pricingInvalid' : 'settings:storage');
    }
  }
  const customIssues = draft ? getCustomServiceIssues(draft, services, editing) : [];
  const customField = (field: 'nameFr' | 'nameEn' | 'categoryId') => {
    const issue = (customSubmitted || customTouched.includes(field)) ? customIssues.find(i => i.field === field) : undefined;
    return { id: `catalog-${field}`, error: !!issue, helperText: issue ? t(`catalog:${issue.code}`) : undefined, onBlur: () => setCustomTouched(old => old.includes(field) ? old : [...old, field]) };
  };
  const query = normalizeSearch(search);
  const visible = services.filter(service => (!category || service.categoryIds.includes(category)) && (filter === 'all' || service.active === (filter === 'active')) && normalizeSearch([service.nameFr, service.nameEn, service.code, ...service.keywords, ...serviceCategories.filter(c => service.categoryIds.includes(c.id)).flatMap(c => [c.nameFr, c.nameEn])].join(' ')).includes(query));
  return <Stack spacing={2}>
    {loadError && <Alert severity="error">{t('settings:storage')}</Alert>}
    {error && <Alert severity="error" closeText={t('common:close')} onClose={() => setError('')}>{t(error)}</Alert>}
    <Button variant="contained" disabled={loadError} onClick={() => {
      setCustomSubmitted(false);
      setCustomTouched([]);
      setDraft({ nameFr: '', nameEn: '', categoryId: 'other', keywords: [] });
      setEditing(undefined);
      setError('');
    }}>{t('catalog:add')}</Button>
    <TextField label={t('service:search')} value={search} onChange={e => setSearch(e.target.value)} />
    <TextField select label={t('catalog:categoryFilter')} value={category} onChange={e => setCategory(e.target.value)}>
      <MenuItem value="">{t('catalog:allCategories')}</MenuItem>{serviceCategories.map(c => <MenuItem key={c.id} value={c.id}>{serviceName(c, language)}</MenuItem>)}
    </TextField>
    <TextField select label={t('service:status')} value={filter} onChange={e => setFilter(e.target.value)}>{['all', 'active', 'inactive'].map(v => <MenuItem key={v} value={v}>{t(`settings:${v}`)}</MenuItem>)}</TextField>
    {visible.length === 0 && !loadError && <Alert severity="info">{t('service:empty')}</Alert>}
    {visible.map(service => <Card variant="outlined" key={service.id}>
      <CardContent>
        <Typography variant="h6">{serviceName(service, language)}</Typography>
        <Typography variant="body2">{service.code}</Typography>
        <Stack direction="row" spacing={1} sx={{ flexWrap: 'wrap', my: 1 }}>{service.categoryIds.map(id => <Chip key={id} label={serviceName(serviceCategories.find(c => c.id === id)!, language)} />)}</Stack>
        <FormControlLabel label={t('settings:active')} control={<Switch checked={service.active} onChange={(_, active) => void run(async () => {
          if (isServerCatalogEnabled) {
            upsertServerCatalogOverride(await saveApiCatalogOverride({ ...service, active }));
          } else {
            setServiceActive(service.id, active);
          }
        })} />} />
        <Button onClick={() => {
          setCustomSubmitted(false);
          setCustomTouched([]);
          setEditing(service.id);
          setDraft({ nameFr: service.nameFr, nameEn: service.nameEn, categoryId: service.categoryId, keywords: service.keywords });
          setError('');
        }}>{t('service:edit')}</Button>
        <Button onClick={() => {
          try {
            setPrice(getServicePricing(service.id));
            setPricingSubmitted(false);
            setError('');
          } catch {
            setError('settings:storage');
          }
        }}>{t('settings:configurePrice')}</Button>
      </CardContent>
    </Card>)}
    <Dialog open={!!draft} onClose={() => setDraft(null)} fullWidth>
      <DialogTitle>{t(editing ? 'service:edit' : 'catalog:add')}</DialogTitle>
      <DialogContent dividers>{draft && <Stack spacing={2}>
        {error && <Alert severity="error">{t(error)}</Alert>}
        <TextField {...customField('nameFr')} label={t('catalog:nameFr')} value={draft.nameFr} onChange={e => setDraft({ ...draft, nameFr: e.target.value })} />
        <TextField {...customField('nameEn')} label={t('catalog:nameEn')} value={draft.nameEn} onChange={e => setDraft({ ...draft, nameEn: e.target.value })} />
        <TextField {...customField('categoryId')} select label={t('catalog:category')} value={draft.categoryId} onChange={e => setDraft({ ...draft, categoryId: e.target.value })}>{serviceCategories.map(c => <MenuItem key={c.id} value={c.id}>{serviceName(c, language)}</MenuItem>)}</TextField>
        <TextField label={t('settings:keywords')} value={draft.keywords?.join(', ') ?? ''} onChange={e => setDraft({ ...draft, keywords: e.target.value.split(',').map(word => word.trim()) })} />
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setDraft(null)}>{t('common:cancel')}</Button>
        <Button onClick={() => draft && void run(async () => {
          setCustomSubmitted(true);
          const first = customIssues[0];
          if (first) setTimeout(() => document.getElementById(`catalog-${first.field}`)?.focus(), 0);
          if (isServerCatalogEnabled) {
            const existingService = editing ? services.find((candidate) => candidate.id === editing) : undefined;
            const serviceId = existingService?.id ?? crypto.randomUUID();
            const service: GarageService = {
              ...(existingService ?? {
                id: serviceId,
                code: `CUSTOM_${serviceId}`,
                active: true,
                custom: true,
                categoryIds: [draft.categoryId],
              }),
              categoryId: draft.categoryId,
              categoryIds: [...new Set([draft.categoryId, ...(existingService?.categoryIds.filter((categoryId) => categoryId !== existingService.categoryId) ?? [])])],
              nameFr: draft.nameFr.trim(),
              nameEn: draft.nameEn.trim(),
              keywords: draft.keywords ?? [],
            };
            upsertServerCatalogOverride(await saveApiCatalogOverride(service));
          } else if (editing) {
            updateService(editing, draft);
          } else {
            addCustomService(draft);
          }
          setDraft(null);
        })}>{t('common:save')}</Button>
      </DialogActions>
    </Dialog>
    <Dialog open={!!price} onClose={() => setPrice(null)} fullWidth>
      <DialogTitle>{t('settings:configurePrice')}</DialogTitle>
      <DialogContent dividers>{error && <Alert severity="error">{t(error)}</Alert>}{price && <><Typography sx={{ mb: 2 }}>{serviceName(services.find(s => s.id === price.serviceId)!, language)}</Typography><PricingEditor submitted={pricingSubmitted} key={price.serviceId} value={price} onChange={setPrice} />{price.method === 'fixed' && <Typography sx={{ mt: 2 }}>{t('settings:priceSummary', { amount: formatCurrency(price.fixedPriceCents / 100) })}</Typography>}</>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setPrice(null)}>{t('common:cancel')}</Button>
        <Button onClick={() => price && void run(() => {
          setPricingSubmitted(true);
          const first = validateServicePrice(price)[0];
          if (first) setTimeout(() => document.getElementById(`price-${price.serviceId}-${first.path}`)?.focus(), 0);
          saveServicePricing(price);
          setPrice(null);
        })}>{t('common:save')}</Button>
      </DialogActions>
    </Dialog>
    <Snackbar open={notice} autoHideDuration={2500} onClose={() => setNotice(false)} message={t('service:saved')} />
  </Stack>;
}
