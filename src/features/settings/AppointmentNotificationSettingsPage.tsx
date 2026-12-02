import { useEffect, useState } from 'react';
import { Alert, Button, CircularProgress, FormControlLabel, MenuItem, Stack, Switch, TextField } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { isAppointmentApiEnabled } from '../appointments/appointment.snapshot';
import { defaultNotificationSettings, loadNotificationProviders, loadNotificationSettings, saveNotificationSettings, sendNotificationTest, type NotificationSettings } from '../appointments/notificationSettings.repository';

export default function AppointmentNotificationSettingsPage() {
  const { t } = useTranslation();
  const [settings, setSettings] = useState(defaultNotificationSettings);
  const [busy, setBusy] = useState(true);
  const [hasLoadedSettings, setHasLoadedSettings] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [providers, setProviders] = useState({ emailConfigured: false, smsConfigured: false });
  const [testRecipient, setTestRecipient] = useState('');
  const [testNotice, setTestNotice] = useState('');
  useEffect(() => {
    if (!isAppointmentApiEnabled) return;
    void Promise.all([loadNotificationSettings(), loadNotificationProviders()]).then(([loadedSettings, loadedProviders]) => { setSettings(loadedSettings); setProviders(loadedProviders); }).catch(() => setError('loadFailed')).finally(() => { setBusy(false); setHasLoadedSettings(true); });
  }, []);
  async function save(): Promise<void> {
    setBusy(true); setError(''); setSaved(false);
    try { setSettings(await saveNotificationSettings(settings)); setSaved(true); }
    catch { setError('saveFailed'); }
    finally { setBusy(false); }
  }
  function update<K extends keyof NotificationSettings>(key: K, value: NotificationSettings[K]): void {
    setSettings((current) => ({ ...current, [key]: value })); setSaved(false);
  }
  async function sendTest(channel: 'email' | 'sms'): Promise<void> {
    setTestNotice(''); setError(''); setBusy(true);
    try { await sendNotificationTest(channel, testRecipient); setTestNotice('testSent'); }
    catch { setError('testFailed'); }
    finally { setBusy(false); }
  }
  if (!isAppointmentApiEnabled) return <Alert severity="info">{t('notifications:serverRequired')}</Alert>;
  if (!hasLoadedSettings) return <CircularProgress />;
  return <Stack spacing={2}>
    {error && <Alert severity="error">{t(`notifications:${error}`)}</Alert>}
    {saved && <Alert severity="success">{t('notifications:settingsSaved')}</Alert>}
    {testNotice && <Alert severity="success">{t(`notifications:${testNotice}`)}</Alert>}
    <FormControlLabel label={t('notifications:emailEnabled')} control={<Switch checked={settings.emailEnabled} onChange={(_, checked) => update('emailEnabled', checked)} />} />
    <FormControlLabel label={t('notifications:smsEnabled')} control={<Switch checked={settings.smsEnabled} onChange={(_, checked) => update('smsEnabled', checked)} />} />
    <FormControlLabel label={t('notifications:confirmationEnabled')} control={<Switch checked={settings.confirmationEnabled} onChange={(_, checked) => update('confirmationEnabled', checked)} />} />
    <FormControlLabel label={t('notifications:reminderEnabled')} control={<Switch checked={settings.reminderEnabled} onChange={(_, checked) => update('reminderEnabled', checked)} />} />
    <TextField type="number" label={t('notifications:reminderHours')} value={settings.reminderHours} slotProps={{ htmlInput: { min: 1, max: 168 } }} onChange={(event) => update('reminderHours', Number(event.target.value))} />
    <FormControlLabel label={t('notifications:onlineCancellation')} control={<Switch checked={settings.onlineCancellationEnabled} onChange={(_, checked) => update('onlineCancellationEnabled', checked)} />} />
    <TextField label={t('notifications:garageEmail')} type="email" value={settings.garageEmail} onChange={(event) => update('garageEmail', event.target.value)} />
    <TextField label={t('notifications:senderName')} value={settings.senderName} onChange={(event) => update('senderName', event.target.value)} />
    <TextField select label={t('notifications:language')} value={settings.language} onChange={(event) => update('language', event.target.value as 'fr' | 'en')}>
      <MenuItem value="fr">Français</MenuItem><MenuItem value="en">English</MenuItem>
    </TextField>
    <TextField label={t('notifications:testRecipient')} value={testRecipient} onChange={(event) => setTestRecipient(event.target.value)} />
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
      <Button disabled={busy || !providers.emailConfigured || !testRecipient} onClick={() => void sendTest('email')}>{t('notifications:testEmail')}</Button>
      <Button disabled={busy || !providers.smsConfigured || !testRecipient} onClick={() => void sendTest('sms')}>{t('notifications:testSms')}</Button>
    </Stack>
    {!providers.emailConfigured && <Alert severity="info">{t('notifications:emailProviderMissing')}</Alert>}
    {!providers.smsConfigured && <Alert severity="info">{t('notifications:smsProviderMissing')}</Alert>}
    <Button disabled={busy} variant="contained" onClick={() => void save()}>{t('settings:saveSettings')}</Button>
  </Stack>;
}
