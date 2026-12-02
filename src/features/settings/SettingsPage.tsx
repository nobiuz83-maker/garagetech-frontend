import { ApiError } from '../../app/api/httpClient';
import { isAppointmentApiEnabled } from '../appointments/appointment.snapshot';
import { saveApiAppointmentSchedule } from '../appointments/appointment.repository';
import { validateSettings, validateServicePrice, type SettingsIssue } from './settings.validation';
import DecimalField from './DecimalField';
import AddressFields from '../addresses/AddressFields';
import { emptyAddress, inferCountryCode } from '../addresses/address.utils';
import { useState } from 'react';
import { Alert, Box, Button, Checkbox, CircularProgress, FormControlLabel, MenuItem, Snackbar, Stack, Switch, Tab, Tabs, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getSettings, saveSettings } from './settings.storage';
import type { GarageSettings, ServicePricing } from './settings.types';
import MoneyField from './MoneyField';
import CatalogSettings from './CatalogSettings';
import ServiceAutocomplete from '../catalog/ServiceAutocomplete';
import PricingEditor from './PricingEditor';
import CompanySettingsPage from './CompanySettingsPage';
import { getServicePricing, saveServicePricing } from './settings.storage';
import { loadCompanySettings, saveCompanySettings } from './companySettings.repository';
import AppointmentNotificationSettingsPage from './AppointmentNotificationSettingsPage';
function PricingSettings() {
  const [pricingSubmitted, setPricingSubmitted] = useState(false);
  const { t } = useTranslation();
  const [price, setPrice] = useState<ServicePricing | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(false);
  return <Stack spacing={2}>
    <ServiceAutocomplete serviceId={price?.serviceId} onChange={service => {
      try {
        setPrice(service ? getServicePricing(service.id) : null);
        setPricingSubmitted(false);
        setError('');
      } catch {
        setError('storage');
      }
    }} />
    {error && <Alert severity="error">{t(`settings:${error}`)}</Alert>}
    {price && <><PricingEditor submitted={pricingSubmitted} key={price.serviceId} value={price} onChange={setPrice} /><Button variant="contained" onClick={() => {
      try {
        setPricingSubmitted(true);
        const first = validateServicePrice(price)[0];
        if (first) {
          setTimeout(() => document.getElementById(`price-${price.serviceId}-${first.path}`)?.focus(), 0);
          setError('');
          return;
        }
        saveServicePricing(price);
        setError('');
        setNotice(true);
      } catch (e) {
        setError(e instanceof Error && e.message === 'pricingInvalid' ? 'pricingInvalid' : 'storage');
      }
    }}>{t('settings:savePricing')}</Button></>}
    <Snackbar open={notice} autoHideDuration={2500} onClose={() => setNotice(false)} message={t('service:saved')} />
  </Stack>;
}

export default function SettingsPage() {
  const { t, i18n } = useTranslation();
  const [loaded, setLoaded] = useState<{ value: GarageSettings | null }>(() => {
    try {
      return { value: getSettings() };
    } catch {
      return { value: null };
    }
  });
  const [tab, setTab] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(false);
  const [logoBusy, setLogoBusy] = useState(false);
  const [logoNotice, setLogoNotice] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState<string[]>([]);
  const value = loaded.value;
  if (!value) return <Alert severity="error" action={<Button onClick={() => {
    try {
      setLoaded({ value: getSettings() });
    } catch { /* Keep invalid storage untouched. */ }
  }}>{t('settings:retry')}</Button>}>{t('settings:storage')}</Alert>;
  const setValue = (next: GarageSettings) => setLoaded({ value: next });
  const number = (text: string) => text === '' ? NaN : Number(text);
  const schedule = value.appointments;
  const garageFields = ['tradeName', 'legalName', 'phone', 'email', 'website', 'neq'] as const;
  const issues = validateSettings(value);
  const touch = (path: string) => setTouched(old => old.includes(path) ? old : [...old, path]);
  const issueText = (issue: SettingsIssue) => t(`settingsValidation:${issue.key}`, issue.params);
  const inputProps = (path: string, hint?: string) => {
    const issue = (submitted || touched.includes(path)) ? issues.find(i => i.path === path) : undefined;
    return { id: `setting-${path.replace(/\./g, '-')}`, error: !!issue, helperText: issue ? issueText(issue) : hint, onBlur: () => touch(path) };
  };
  const tabFor = (path: string) => path.startsWith('taxes.') || ['garage.gstNumber', 'garage.qstNumber'].includes(path) ? 4 : path.startsWith('garage.') ? 0 : path.startsWith('appointments.') ? 3 : path.startsWith('preferences.') ? 5 : 2;
  const fieldLabel = (path: string) => {
    const last = path.split('.').at(-1)!;
    if (path.startsWith('taxes.')) {
      const [, tax, key] = path.split('.');
      return t(`settings:${tax}${key === 'ratePercent' ? 'Rate' : key === 'registrationEffectiveDate' ? 'RegistrationDate' : 'RateDate'}`);
    }
    return t(path.startsWith('garage.addressDetails') ? 'addresses:' + (last === 'addressDetails' ? 'search' : last) : `settings:${path === 'generalHourlyRateCents' ? 'generalRate' : last}`);
  };
  function focusField(path: string) {
    setTab(tabFor(path));
    setTimeout(() => {
      const id = `setting-${path.replace(/\./g, '-')}`;
      const direct = document.getElementById(id);
      const target = direct ?? document.querySelector<HTMLElement>(`[data-settings-field="${path}"] input, [data-settings-field="${path}"] button, [data-settings-field="${path}"]`);
      const fallback = path.startsWith('garage.addressDetails') ? document.querySelector<HTMLElement>('[data-settings-field="garage.addressDetails"] input') : null;
      (target ?? fallback)?.focus();
      (target ?? fallback)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    }, 0);
  }
  async function save() {
    setSubmitted(true);
    if (issues.length) {
      focusField(issues[0].path);
      return;
    }
    try {
      if (isAppointmentApiEnabled) await saveApiAppointmentSchedule(value.appointments);
      saveSettings(value);
      setValue(getSettings());
      setError('');
      setNotice(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.translationKey : e instanceof Error && e.message === 'settingsInvalid' ? 'settingsInvalid' : 'storage');
    }
  }
  const panelId = `settings-panel-${tab}`;
  return <Stack spacing={3}>
    <Typography variant="h5">{t('settings:title')}</Typography>
    <Tabs value={tab} onChange={(_, next: number) => setTab(next)} variant="scrollable" scrollButtons="auto" aria-label={t('settings:title')}>
      {['garage', 'catalog', 'pricing', 'appointments', 'taxes', 'preferences', 'companyServerTitle', 'notificationsTitle'].map((key, index) => <Tab key={key} id={`settings-tab-${index}`} aria-controls={`settings-panel-${index}`} label={t(`settings:${key}`)} />)}
    </Tabs>
    {error && <Alert severity="error" closeText={t('common:close')} onClose={() => setError('')}>{t(error.includes(':') ? error : `settings:${error}`)}</Alert>}
    {submitted && issues.length > 0 && <Alert severity="error">
      <Typography>{t('settingsValidation:summary', { count: issues.length })}</Typography>
      <Stack component="ul" sx={{ m: 0, pl: 2 }}>{issues.map((issue, index) => <li key={`${issue.path}-${index}`}>
        <Button sx={{ textAlign: 'left', textTransform: 'none' }} onClick={() => focusField(issue.path)}>{t(`settings:${['garage', 'catalog', 'pricing', 'appointments', 'taxes', 'preferences'][tabFor(issue.path)]}`)} · {fieldLabel(issue.path)} : {issueText(issue)}</Button>
      </li>)}</Stack>
    </Alert>}
    <Box role="tabpanel" id={panelId} aria-labelledby={`settings-tab-${tab}`}>
      {tab === 6 && <CompanySettingsPage />}
      {tab === 7 && <AppointmentNotificationSettingsPage />}
      {tab === 0 && <Stack spacing={2}>
        {import.meta.env.VITE_WORKFLOW_API === 'true' && <Alert severity="info">{t('settings:companyLocalWarning')}</Alert>}
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))' }, gap: 2 }}>
          {garageFields.map(key => <TextField {...inputProps(`garage.${key}`, key === 'neq' ? t('settingsValidation:neqHint') : key === 'website' ? t('settingsValidation:httpsHint') : undefined)} required={key === 'tradeName' || key === 'legalName'} key={key} label={t(`settings:${key}`)} type={key === 'email' ? 'email' : 'text'} value={value.garage[key]} onChange={e => setValue({ ...value, garage: { ...value.garage, [key]: e.target.value } })} />)}
          <TextField label={t('settings:currency')} value="CAD" slotProps={{ input: { readOnly: true } }} />
        </Box>
        <Box data-settings-field="garage.addressDetails" tabIndex={-1}>
          <AddressFields confirmReplacement fieldValidation={{ error: key => inputProps(`garage.addressDetails${key ? '.' + key : ''}`).helperText, hasError: key => inputProps(`garage.addressDetails${key ? '.' + key : ''}`).error, onBlur: key => touch(`garage.addressDetails${key ? '.' + key : ''}`) }} value={value.garage.addressDetails ?? { ...emptyAddress(value.garage.street), street: value.garage.street, city: value.garage.city, province: value.garage.province, postalCode: value.garage.postalCode, country: value.garage.country, countryCode: inferCountryCode(value.garage.country) }} onChange={address => setValue({ ...value, garage: { ...value.garage, addressDetails: address, street: address.formatted, city: address.city, province: address.province, postalCode: address.postalCode, country: address.country } })} />{(submitted || touched.includes('garage.addressDetails')) && issues.filter(i => i.path === 'garage.addressDetails').map(i => <Typography color="error" key={i.key}>{issueText(i)}</Typography>)}
        </Box>
        <Typography variant="h6">{t('settings:companyLogoTitle')}</Typography>
        {value.garage.logo && <Box component="img" src={value.garage.logo} alt={t('settings:logo')} sx={{ maxHeight: 160, maxWidth: 240, objectFit: 'contain', alignSelf: 'flex-start' }} />}
        <Button component="label" variant="outlined">
          {t(value.garage.logo ? 'settings:companyLogoReplace' : 'settings:companyLogoAdd')}
          <input type="file" hidden accept="image/png,image/jpeg,image/webp" onChange={e => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            if (file.size > 500000) {
              setError('companyLogoTooLarge');
              return;
            }
            if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
              setError('companyLogoFormatInvalid');
              return;
            }
            if (logoBusy) return;
            setLogoBusy(true);
            setLogoNotice('');
            const reader = new FileReader();
            reader.onload = () => {
              if (typeof reader.result !== 'string') { setError('companyLogoReadFailed'); setLogoBusy(false); return; }
              setLoaded(previous => previous.value ? { value: { ...previous.value, garage: { ...previous.value.garage, logo: reader.result as string } } } : previous);
              setError('');
              void (async () => { try { const companySettings = await loadCompanySettings(); const savedCompany = await saveCompanySettings({ ...companySettings, logo: reader.result as string }); setLoaded(previous => previous.value ? { value: { ...previous.value, garage: { ...previous.value.garage, logo: savedCompany.logo ?? '' } } } : previous); setLogoNotice('companyLogoSaved'); } catch { setError('companyLogoUploadFailed'); } finally { setLogoBusy(false); } })();
            };
            reader.onerror = () => { setError('companyLogoReadFailed'); setLogoBusy(false); };
            reader.readAsDataURL(file);
          }} />
        </Button>
        {logoNotice && <Alert severity="success">{t(`settings:${logoNotice}`)}</Alert>}
        {logoBusy && <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}><CircularProgress size={20} /><Typography>{t('settings:companyLogoUploading')}</Typography></Stack>}
        {value.garage.logo && <Button color="error" disabled={logoBusy} onClick={() => { setLogoBusy(true); void (async () => { try { const companySettings = await loadCompanySettings(); await saveCompanySettings({ ...companySettings, logo: null }); setLoaded(previous => previous.value ? { value: { ...previous.value, garage: { ...previous.value.garage, logo: '' } } } : previous); setError(''); setLogoNotice('companyLogoDeleted'); } catch { setError('companyLogoDeleteFailed'); } finally { setLogoBusy(false); } })(); }}>{t('settings:companyLogoDelete')}</Button>}
      </Stack>}
      {tab === 1 && <CatalogSettings />}
      {tab === 2 && <Stack spacing={3}>
        <MoneyField {...inputProps('generalHourlyRateCents')} deferValidation label={t('settings:generalRate')} value={value.generalHourlyRateCents} onChange={amount => setValue({ ...value, generalHourlyRateCents: amount ?? NaN })} />
        <Alert severity="info">{t('settings:saveGeneralRateHint')}</Alert>
        {(['travelFeeCents', 'minimumFeeCents', 'discountCents', 'surchargeCents'] as const).map(key => <MoneyField key={key} {...inputProps(`pricingAdjustments.${key}`)} deferValidation label={t(`settings:${key}`)} value={value.pricingAdjustments?.[key] ?? 0} onChange={amount => setValue({ ...value, pricingAdjustments: { travelFeeCents: 0, minimumFeeCents: 0, discountCents: 0, surchargeCents: 0, ...value.pricingAdjustments, [key]: amount ?? NaN } })} />)}
        <PricingSettings />
      </Stack>}
      {tab === 3 && <Stack spacing={2}>
        <Typography>{t('settings:workDays')}</Typography>
        <Stack data-settings-field="appointments.workDays" role="group" aria-label={t('settings:workDays')} aria-invalid={inputProps('appointments.workDays').error} aria-describedby={inputProps('appointments.workDays').error ? 'workdays-error' : undefined} onBlur={() => touch('appointments.workDays')} direction="row" sx={{ flexWrap: 'wrap', ...(inputProps('appointments.workDays').error ? { border: 1, borderColor: 'error.main', borderRadius: 1, p: 1 } : {}) }}>{Array.from({ length: 7 }, (_, day) => <FormControlLabel key={day} label={new Intl.DateTimeFormat(i18n.resolvedLanguage, { weekday: 'long' }).format(new Date(2026, 10, 1 + day))} control={<Checkbox checked={schedule.workDays.includes(day)} onChange={(_, checked) => setValue({ ...value, appointments: { ...schedule, workDays: checked ? [...schedule.workDays, day] : schedule.workDays.filter(d => d !== day) } })} />} />)}</Stack>
        {inputProps('appointments.workDays').error && <Typography id="workdays-error" color="error">{inputProps('appointments.workDays').helperText}</Typography>}
        {(['openingTime', 'closingTime', 'breakStart', 'breakEnd'] as const).map(key => <TextField {...inputProps(`appointments.${key}`)} key={key} type="time" label={t(`settings:${key}`)} value={schedule[key]} slotProps={{ inputLabel: { shrink: true } }} onChange={e => setValue({ ...value, appointments: { ...schedule, [key]: e.target.value } })} />)}
        {(['defaultDurationMinutes', 'intervalMinutes', 'bookingLeadMinutes'] as const).map(key => <TextField {...inputProps(`appointments.${key}`)} key={key} type="number" label={t(`settings:${key}`)} value={schedule[key] === undefined ? 0 : Number.isFinite(schedule[key]) ? schedule[key] : ''} slotProps={{ htmlInput: { min: key === 'defaultDurationMinutes' ? 1 : 0, max: 1439 } }} onChange={e => setValue({ ...value, appointments: { ...schedule, [key]: number(e.target.value) } })} />)}
        <FormControlLabel label={t('settings:preventOverlaps')} control={<Switch checked={schedule.preventOverlaps} onChange={(_, checked) => setValue({ ...value, appointments: { ...schedule, preventOverlaps: checked } })} />} />
      </Stack>}
      {tab === 4 && <Stack spacing={2}>
        <Alert severity="info">{t('settings:taxHint')}</Alert>
        {(['gst', 'qst'] as const).map(key => <Stack spacing={1} key={key}>
          <FormControlLabel label={t(`settings:${key}Registered`)} control={<Switch checked={value.taxes[key].registered} onChange={(_, registered) => setValue({ ...value, taxes: { ...value.taxes, [key]: { ...value.taxes[key], registered } } })} />} />
          <TextField {...inputProps(`garage.${key === 'gst' ? 'gstNumber' : 'qstNumber'}`, t('settingsValidation:taxHint'))} required={value.taxes[key].registered} label={t(`settings:${key === 'gst' ? 'gstNumber' : 'qstNumber'}`)} value={value.garage[key === 'gst' ? 'gstNumber' : 'qstNumber']} onChange={e => setValue({ ...value, garage: { ...value.garage, [key === 'gst' ? 'gstNumber' : 'qstNumber']: e.target.value } })} />
          <DecimalField {...inputProps(`taxes.${key}.ratePercent`)} label={t(`settings:${key}Rate`)} value={value.taxes[key].ratePercent} onChange={ratePercent => setValue({ ...value, taxes: { ...value.taxes, [key]: { ...value.taxes[key], ratePercent } } })} />
          {(['registrationEffectiveDate', 'rateEffectiveDate'] as const).map(field => <TextField key={field} {...inputProps(`taxes.${key}.${field}`)} type="date" label={t(`settings:${key}${field === 'registrationEffectiveDate' ? 'RegistrationDate' : 'RateDate'}`)} value={value.taxes[key][field] ?? ''} slotProps={{ inputLabel: { shrink: true } }} onChange={e => setValue({ ...value, taxes: { ...value.taxes, [key]: { ...value.taxes[key], [field]: e.target.value } } })} />)}
        </Stack>)}
      </Stack>}
      {tab === 5 && <Stack spacing={2}>
        <TextField select label={t('common:language')} value={i18n.resolvedLanguage ?? 'fr-CA'} onChange={e => {
          void i18n.changeLanguage(e.target.value);
        }}>
          <MenuItem value="fr-CA">{t('common:languageFrench')}</MenuItem>
          <MenuItem value="en-CA">{t('common:languageEnglish')}</MenuItem>
        </TextField>
        <TextField {...inputProps('preferences.dateFormat')} select label={t('settings:dateFormat')} value={value.preferences.dateFormat} onChange={e => setValue({ ...value, preferences: { dateFormat: e.target.value as 'short' | 'long' } })}>{['short', 'long'].map(format => <MenuItem value={format} key={format}>{t(`settings:${format}`)}</MenuItem>)}</TextField>
      </Stack>}
    </Box>
    {tab !== 1 && tab !== 6 && tab !== 7 && <Button variant="contained" onClick={save}>{t('settings:saveSettings')}</Button>}
    <Snackbar open={notice} autoHideDuration={3000} onClose={() => setNotice(false)} message={t('service:saved')} />
  </Stack>;
}
