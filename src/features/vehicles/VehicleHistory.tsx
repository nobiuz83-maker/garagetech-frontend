import CommercialLinks from '../commercial/CommercialLinks';
import { appointmentServiceName } from '../catalog/appointmentService';
import { Alert, Card, CardContent, Stack, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { calculateCosts, getVehicleHistory } from '../service/service.storage';
import { formatCurrency, formatDate } from '../../app/i18n/formatters';
export default function VehicleHistory({ vehicleId }: { vehicleId: string }) {
  const { t, i18n } = useTranslation(); const history = getVehicleHistory(vehicleId);
  return <Stack spacing={2}>
    <CommercialLinks vehicleId={vehicleId} />

    <Typography variant="h6">
      {t('service:appointments')}
    </Typography>

    {history.appointments.length === 0 && <Alert severity="info">
      {t('service:empty')}
    </Alert>}

    {history.appointments.map(a => <Card key={a.id} variant="outlined">
      <CardContent>
        <Typography>
          {formatDate(`${a.date}T12:00:00`)}
          {a.startTime}–
          {a.endTime} ·{' '}
          {t(`service:${a.status}`)}
        </Typography>
        <Typography>
          {appointmentServiceName(a, i18n.resolvedLanguage ?? 'fr-CA')}
        </Typography>
        <Typography sx={{ whiteSpace: 'pre-wrap' }}>
          {a.description}
        </Typography>
      </CardContent>
    </Card>)}

    <Typography variant="h6">
      {t('interventions:title')}
    </Typography>

    {history.interventions.length === 0 && <Alert severity="info">
      {t('service:empty')}
    </Alert>}

    {history.interventions.map(i => <Card key={i.id} variant="outlined">
      <CardContent>
        <Typography>
          {formatDate(`${i.startDate}T12:00:00`)}
          {i.endDate && ` – ${formatDate(`${i.endDate}T12:00:00`)}`} ·{' '}
          {t(`service:${i.status}`)}
        </Typography>
        <Typography sx={{ whiteSpace: 'pre-wrap' }}>
          {i.description}
        </Typography>
        <Typography>
          {i.diagnosis}
        </Typography>
        {i.pricing && <Typography>{t('settings:historicalService')}: {i.pricing.serviceName}</Typography>}
        {i.pricing?.method === 'estimate' && i.pricing.manualPriceCents === null && <Typography color="warning.main">{t('settings:pendingEstimate')}</Typography>}
        <Typography>
          {t('service:subtotal')}:
          {formatCurrency(calculateCosts(i).subtotal)}
        </Typography>
      </CardContent>
    </Card>)}

  </Stack>;
}
