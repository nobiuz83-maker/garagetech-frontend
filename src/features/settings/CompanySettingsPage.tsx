import { useEffect, useState } from 'react';
import { Alert, Box, Button, FormControlLabel, MenuItem, Stack, Switch, Tab, Tabs, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../app/api/httpClient';
import { getSettings } from './settings.storage';
import { loadCompanySettings, saveCompanySettings, type CompanySettings } from './companySettings.repository';

type CompanyField = keyof CompanySettings;

const sections = ['identity', 'contact', 'tax', 'billing', 'presentation'] as const;
const identityFields: CompanyField[] = ['tradeName', 'legalName', 'neq'];
const contactFields: CompanyField[] = ['street', 'city', 'province', 'postalCode', 'country', 'phone', 'secondaryPhone', 'email', 'website'];
const billingFields: CompanyField[] = ['invoicePrefix', 'defaultPaymentTerms', 'paymentDueDays', 'notes', 'thankYouMessage', 'warrantyTerms'];

export default function CompanySettingsPage() {
  const { t } = useTranslation('settings');
  const [saved, setSaved] = useState<CompanySettings | null>(null);
  const [editing, setEditing] = useState<CompanySettings | null>(null);
  const [tab, setTab] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [errors, setErrors] = useState<Record<string, string[]>>({});

  useEffect(() => {
    let active = true;
    loadCompanySettings().then(settings => {
      if (active) { setSaved(settings); setEditing(settings); }
    }).catch(() => { if (active) setNotice(t('companyLoadFailed')); });
    return () => { active = false; };
  }, []);

  if (!editing) return <Alert severity="info">{notice || t('companyLoading')}</Alert>;

  function update(field: CompanyField, value: string | number | boolean | null): void {
    setEditing(current => current ? { ...current, [field]: value } : current);
    setErrors(current => ({ ...current, [field]: [] }));
    setNotice('');
  }

  function field(name: CompanyField, required = false) {
    if (!editing) return null;
    const value = editing[name];
    return <TextField key={name} label={t(`companyFields.${name}`)} value={value ?? ''}
      required={required} error={Boolean(errors[name]?.length)}
      helperText={errors[name]?.length ? t(`companyValidation.${errors[name][0]}`, { defaultValue: t('companyFieldInvalid') }) : undefined}
      type={name === 'paymentDueDays' ? 'number' : 'text'}
      multiline={['defaultPaymentTerms', 'notes', 'thankYouMessage', 'warrantyTerms'].includes(name)}
      minRows={['defaultPaymentTerms', 'notes', 'warrantyTerms'].includes(name) ? 2 : undefined}
      onChange={event => update(name, name === 'paymentDueDays' ? (event.target.value === '' ? null : Number(event.target.value)) : event.target.value || null)} />;
  }

  async function save(): Promise<void> {
    if (!editing) return;
    setBusy(true); setNotice(''); setErrors({});
    try {
      const updated = await saveCompanySettings(editing);
      setSaved(updated); setEditing(updated); setNotice(t('companySaved'));
    } catch (cause) {
      if (cause instanceof ApiError) {
        setErrors(cause.validationErrors);
        setNotice(cause.status === 409 ? t('companyConflict') : t('companySaveFailed'));
      } else setNotice(t('companySaveFailed'));
    } finally { setBusy(false); }
  }

  function importBrowserSettings(): void {
    try {
      const local = getSettings();
      setEditing(current => current ? {
        ...current, tradeName: local.garage.tradeName, legalName: local.garage.legalName || null,
        neq: local.garage.neq || null, street: local.garage.addressDetails?.street || local.garage.street || null,
        city: local.garage.city || null, province: local.garage.province || null,
        postalCode: local.garage.postalCode || null, country: local.garage.country || 'Canada',
        phone: local.garage.phone || null, email: local.garage.email || null,
        website: local.garage.website || null, gstRegistered: local.taxes.gst.registered,
        gstNumber: local.garage.gstNumber || null, gstRate: Math.round(local.taxes.gst.ratePercent * 1000),
        qstRegistered: local.taxes.qst.registered, qstNumber: local.garage.qstNumber || null,
        qstRate: Math.round(local.taxes.qst.ratePercent * 1000), logo: local.garage.logo || null,
      } : current);
      setNotice(t('companyImportReview'));
    } catch { setNotice(t('storage')); }
  }

  async function loadLogo(file: File): Promise<void> {
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 500000) {
      setErrors(current => ({ ...current, logo: [t('logoInvalid')] }));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => { if (typeof reader.result === 'string') update('logo', reader.result); };
    reader.onerror = () => setErrors(current => ({ ...current, logo: [t('logoInvalid')] }));
    reader.readAsDataURL(file);
  }

  return <Stack spacing={2}>
    <Typography variant="h6">{t('companyServerTitle')}</Typography>
    <Alert severity="info">{t('companyServerHint')}</Alert>
    <Tabs value={tab} onChange={(_, selected: number) => setTab(selected)} variant="scrollable" scrollButtons="auto">
      {sections.map(section => <Tab key={section} label={t(`companySections.${section}`)} />)}
    </Tabs>
    {notice && <Alert severity={Object.keys(errors).length ? 'error' : 'info'}>{notice}</Alert>}
    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(2,minmax(0,1fr))' }, gap: 2 }}>
      {tab === 0 && <>
        {identityFields.map(name => field(name, name === 'tradeName'))}
        <TextField select label={t('companyFields.legalForm')} value={editing.legalForm} onChange={event => update('legalForm', event.target.value)}>
          <MenuItem value="sole_proprietorship">{t('companySoleProprietorship')}</MenuItem>
          <MenuItem value="corporation">{t('companyCorporation')}</MenuItem>
        </TextField>
        <TextField label={t('currency')} value="CAD" slotProps={{ input: { readOnly: true } }} />
      </>}
      {tab === 1 && contactFields.map(name => field(name, name === 'country'))}
      {tab === 2 && <>
        {(['gst', 'qst'] as const).map(tax => <Stack key={tax} spacing={2}>
          <FormControlLabel label={t(`companyFields.${tax}Registered`)} control={<Switch checked={editing[`${tax}Registered`]} onChange={(_, checked) => update(`${tax}Registered`, checked)} />} />
          {field(`${tax}Number`, editing[`${tax}Registered`])}
          <TextField type="number" label={t(`companyFields.${tax}Rate`)} value={editing[`${tax}Rate`] / 1000}
            slotProps={{ htmlInput: { min: 0, max: 100, step: 0.001 } }}
            onChange={event => update(`${tax}Rate`, Math.round(Number(event.target.value) * 1000))} />
        </Stack>)}
        <TextField type="date" label={t('companyFields.taxEffectiveDate')} value={editing.taxEffectiveDate ?? ''}
          slotProps={{ inputLabel: { shrink: true } }} onChange={event => update('taxEffectiveDate', event.target.value || null)} />
      </>}
      {tab === 3 && <>{billingFields.map(name => field(name))}
        <TextField select label={t('companyFields.defaultLanguage')} value={editing.defaultLanguage} onChange={event => update('defaultLanguage', event.target.value)}>
          <MenuItem value="fr-CA">Français</MenuItem><MenuItem value="en-CA">English</MenuItem>
        </TextField>
      </>}
      {tab === 4 && <Stack spacing={2}>
        <Button component="label" variant="outlined">{t('uploadLogo')}<input hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={event => {
          const file = event.target.files?.[0]; if (file) void loadLogo(file);
        }} /></Button>
        {errors.logo?.length ? <Alert severity="error">{t('logoInvalid')}</Alert> : null}
        {editing.logo && <Box component="img" alt={t('logo')} src={editing.logo} sx={{ maxWidth: 240, maxHeight: 160, objectFit: 'contain' }} />}
        {editing.logo && <Button onClick={() => update('logo', null)}>{t('removeLogo')}</Button>}
      </Stack>}
    </Box>
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
      <Button onClick={importBrowserSettings}>{t('companyImportLocal')}</Button>
      <Button onClick={() => { setEditing(saved); setErrors({}); setNotice(''); }} disabled={!saved || busy}>{t('companyCancel')}</Button>
      <Button variant="contained" onClick={() => void save()} disabled={busy}>{t('saveSettings')}</Button>
    </Stack>
  </Stack>;
}
