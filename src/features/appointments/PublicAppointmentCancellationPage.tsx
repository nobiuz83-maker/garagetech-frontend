import { useEffect, useState } from 'react';
import { Alert, Box, Button, Card, CardContent, CircularProgress, Stack, TextField, Typography } from '@mui/material';
import { useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { confirmPublicCancellation, loadPublicCancellation, type PublicCancellation } from './notificationSettings.repository';

export default function PublicAppointmentCancellationPage() {
  const { token = '' } = useParams();
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [appointment, setAppointment] = useState<PublicCancellation | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [cancelled, setCancelled] = useState(false);
  const [busy, setBusy] = useState(true);
  useEffect(() => { void loadPublicCancellation(token).then(setAppointment).catch(() => setError('invalidLink')).finally(() => setBusy(false)); }, [token]);
  async function cancel(): Promise<void> {
    setBusy(true); setError('');
    try { await confirmPublicCancellation(token, reason); setCancelled(true); }
    catch { setError('invalidLink'); }
    finally { setBusy(false); }
  }
  return <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2, bgcolor: 'background.default' }}>
    <Card sx={{ width: '100%', maxWidth: 560 }}><CardContent><Stack spacing={2}>
      {busy && <CircularProgress aria-label={t('api:loading')} />}
      <Typography variant="h5">{t('notifications:publicTitle')}</Typography>
      {appointment?.companyLogo && <Box component="img" src={appointment.companyLogo} alt={appointment.companyName} sx={{ maxWidth: 180, maxHeight: 80, objectFit: 'contain' }} />}
      {appointment && <><Typography variant="h6">{appointment.companyName}</Typography><Typography>{appointment.date} · {appointment.startTime}</Typography><Typography>{appointment.serviceName} · {appointment.vehicle}</Typography><Alert severity="info">{t('notifications:freeCancellation')}</Alert></>}
      {error && <Alert severity="error">{t(`notifications:${error}`)}</Alert>}
      {cancelled && <Alert severity="success">{t('notifications:cancelled')}</Alert>}
      {appointment?.canCancel && !cancelled && <><TextField multiline minRows={2} label={t('notifications:reason')} value={reason} onChange={(event) => setReason(event.target.value)} /><Button disabled={busy} color="error" variant="contained" onClick={() => void cancel()}>{t('notifications:confirmCancellation')}</Button><Button disabled={busy} onClick={() => navigate('/')}>{t('notifications:keepAppointment')}</Button></>}
    </Stack></CardContent></Card>
  </Box>;
}
