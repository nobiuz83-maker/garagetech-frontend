import { useState } from 'react';
import { Alert, Autocomplete, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { addCustomService, getActiveServices, getServiceById, normalizeSearch, searchServices, serviceCategories, serviceName } from './catalog.storage';
import type { CustomServiceInput, GarageService } from './catalog.types';

interface Props {
  serviceId?: string;
  legacyName?: string;
  onChange: (service: GarageService | null) => void;
  error?: boolean;
  required?: boolean;
}
type Option = { kind: 'service'; service: GarageService } | { kind: 'create'; name: string } | { kind: 'legacy'; name: string };

export default function ServiceAutocomplete({ serviceId, legacyName = '', onChange, error = false, required = true }: Props) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? 'fr-CA';
  const [categoryId, setCategoryId] = useState('');
  const [custom, setCustom] = useState<CustomServiceInput | null>(null);
  const [dialogError, setDialogError] = useState('');
  const [storageError, setStorageError] = useState(false);
  const [, setRevision] = useState(0);
  let services: GarageService[] = [];
  let current: GarageService | undefined;
  let failed = false;
  try {
    services = getActiveServices();
    current = serviceId ? getServiceById(serviceId) : undefined;
  } catch { failed = true; }
  const categoryName = (id: string) => {
    const category = serviceCategories.find(c => c.id === id);
    return category ? serviceName(category, language) : '';
  };
  const group = (option: Option) => option.kind === 'service'
    ? categoryName(categoryId && option.service.categoryIds.includes(categoryId) ? categoryId : option.service.categoryId)
    : t(option.kind === 'create' ? 'catalog:customGroup' : 'catalog:legacyGroup');
  const label = (option: Option) => option.kind === 'service' ? serviceName(option.service, language)
    : option.kind === 'create' ? t('catalog:addNamed', { name: option.name }) : option.name;
  const selected: Option | null = current ? { kind: 'service', service: current }
    : legacyName ? { kind: 'legacy', name: legacyName } : null;
  const options: Option[] = services.filter(s => !categoryId || s.categoryIds.includes(categoryId))
    .map(service => ({ kind: 'service', service }));
  if (selected && (selected.kind !== 'service' || !options.some(o => o.kind === 'service' && o.service.id === selected.service.id))) options.unshift(selected);
  options.sort((a, b) => group(a).localeCompare(group(b), language) || label(a).localeCompare(label(b), language));

  return <Stack spacing={2}>
    {(failed || storageError) && <Alert severity="error">{t('catalog:catalogStorage')}</Alert>}
    <TextField select label={t('catalog:categoryFilter')} value={categoryId} onChange={e => setCategoryId(e.target.value)}>
      <MenuItem value="">{t('catalog:allCategories')}</MenuItem>
      {serviceCategories.map(category => <MenuItem key={category.id} value={category.id}>{serviceName(category, language)}</MenuItem>)}
    </TextField>
    <Autocomplete<Option>
      slotProps={{ clearIndicator: { style: { visibility: 'visible' } } }}
      options={options}
      value={selected}
      disabled={failed}
      getOptionLabel={label}
      getOptionKey={option => option.kind === 'service' ? option.service.id : `${option.kind}:${option.name}`}
      isOptionEqualToValue={(a, b) => a.kind === 'service' && b.kind === 'service' ? a.service.id === b.service.id : a.kind !== 'service' && b.kind !== 'service' && a.kind === b.kind && a.name === b.name}
      groupBy={group}
      noOptionsText={t('catalog:noResults')}
      openText={t('catalog:open')}
      closeText={t('common:close')}
      clearText={t('catalog:clear')}
      filterOptions={(available, state) => {
        const query = normalizeSearch(state.inputValue);
        const matches = new Set(searchServices(state.inputValue, categoryId || undefined).map(s => s.id));
        const filtered = available.filter(o => o.kind === 'service' ? matches.has(o.service.id) : normalizeSearch(o.name).includes(query));
        // Check both languages, including services in other categories and inactive entries at save time.
        const exact = services.some(s => [s.nameFr, s.nameEn].some(name => normalizeSearch(name) === query));
        if (query && !exact && !available.some(o => o.kind === 'legacy' && normalizeSearch(o.name) === query)) filtered.push({ kind: 'create', name: state.inputValue.trim() });
        return filtered;
      }}
      onChange={(_, option) => {
        if (option?.kind === 'create') {
          setCustom({ categoryId: categoryId || 'other', nameFr: language.startsWith('fr') ? option.name : '', nameEn: language.startsWith('en') ? option.name : '' });
          setDialogError('');
        } else if (option?.kind === 'service') onChange(option.service);
        else if (!option) onChange(null);
      }}
      renderInput={params => <TextField {...params} required={required} label={t('service:serviceType')} placeholder={t('catalog:search')} error={error && !selected} helperText={error && !selected ? t('catalog:required') : selected?.kind === 'legacy' ? t('catalog:legacyHint') : undefined} />}
    />
    <Dialog open={!!custom} onClose={() => setCustom(null)} fullWidth maxWidth="sm">
      <DialogTitle>{t('catalog:add')}</DialogTitle>
      <DialogContent dividers>
        {custom && <Stack spacing={2}>
          {dialogError && <Alert severity="error">{t(`catalog:${dialogError}`)}</Alert>}
          <TextField label={t('catalog:nameFr')} value={custom.nameFr} onChange={e => setCustom({ ...custom, nameFr: e.target.value })} />
          <TextField label={t('catalog:nameEn')} value={custom.nameEn} onChange={e => setCustom({ ...custom, nameEn: e.target.value })} />
          <TextField select required label={t('catalog:category')} value={custom.categoryId} onChange={e => setCustom({ ...custom, categoryId: e.target.value })}>
            {serviceCategories.map(category => <MenuItem key={category.id} value={category.id}>{serviceName(category, language)}</MenuItem>)}
          </TextField>
        </Stack>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setCustom(null)}>{t('common:cancel')}</Button>
        <Button onClick={() => {
          if (!custom) return;
          try {
            const service = addCustomService(custom);
            setRevision(value => value + 1);
            setStorageError(false);
            onChange(service);
            setCustom(null);
          } catch (e) {
            const message = e instanceof Error ? e.message : 'catalogStorage';
            setDialogError(['duplicate', 'nameRequired', 'categoryRequired'].includes(message) ? message : 'catalogStorage');
            setStorageError(message === 'catalogStorage');
          }
        }}>{t('common:save')}</Button>
      </DialogActions>
    </Dialog>
  </Stack>;
}
