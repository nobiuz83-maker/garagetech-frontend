import { todayInToronto } from './appointment.time';
import { getErrorKey } from '../../app/i18n/errors';
import { isAppointmentApiEnabled } from './appointment.snapshot';
import { archiveApiAppointment, cancelApiAppointment, saveApiAppointment, importLocalAppointments, exportLocalAppointments, type AppointmentImportReport } from './appointment.repository';
import CommercialLinks from '../commercial/CommercialLinks';
import AddressFields from '../addresses/AddressFields';
import { emptyAddress } from '../addresses/address.utils';
import { getSettings, getServicePricing, proposedEndTime } from '../settings/settings.storage';
import ServiceAutocomplete from '../catalog/ServiceAutocomplete';
import { appointmentServiceName } from '../catalog/appointmentService';
import { useEffect, useState } from 'react';
import { Alert, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, FormControlLabel, MenuItem, Snackbar, Stack, Switch, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getClients } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { cancelAppointment, deleteAppointment, getAppointments, saveAppointment } from '../service/service.storage';
import { appointmentStatuses } from '../service/service.types';
import type { Appointment, AppointmentInput } from '../service/service.types';
import OwnerFields from '../service/OwnerFields';
import AppointmentCalendar from './AppointmentCalendar';
import { statusColors } from './calendar.utils';
import { formatDate } from '../../app/i18n/formatters';
import { mapApiValidationErrors, type FieldErrorMap, focusFirstInvalidField } from '../../app/forms/fieldValidation';
import AppointmentAvailabilityPicker from './AppointmentAvailabilityPicker';
import { getAppointmentSchedule } from './appointment.snapshot';
import { loadAppointmentAvailability } from './appointment.availability';
import { ApiError } from '../../app/api/httpClient';
import { loadNotificationProviders, loadNotificationSettings, defaultNotificationSettings, type NotificationSettings } from './notificationSettings.repository';
import { loadCompanySettings } from '../settings/companySettings.repository';
import type { AppointmentNotificationDetails } from '../service/service.types';
import { loadAppointmentNotificationHistory, retryAppointmentNotification, type AppointmentNotificationRecord } from './notificationSettings.repository';
const emptyAppointment = (): AppointmentInput => ({
  clientId: '', vehicleId: '', date: todayInToronto(), startTime: '09:00',
  endTime: proposedEndTime('09:00', getSettings().appointments.defaultDurationMinutes) ?? '10:00',
  serviceType: '', description: '', address: '', notes: '', status: 'scheduled',
});

export default function AppointmentsPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? 'fr-CA';
  const serviceLabel = (appointment: AppointmentInput) => appointmentServiceName(appointment, language);
  const [busy, setBusy] = useState(false);
  const [importConfirmation, setImportConfirmation] = useState(false);
  const [importReport, setImportReport] = useState<AppointmentImportReport | null>(null);
  const [showServiceError, setShowServiceError] = useState(false);
  const [showFieldErrors, setShowFieldErrors] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [manualEnd, setManualEnd] = useState(false);
  const [pendingEnd, setPendingEnd] = useState<string | null>(null);
  const [records, setRecords] = useState(getAppointments);
  const [draft, setDraft] = useState<AppointmentInput | null>(null);
  const [editing, setEditing] = useState<string>();
  const [selected, setSelected] = useState<Appointment | null>(null);
  const [removing, setRemoving] = useState<Appointment | null>(null);
  const [error, setError] = useState(''); const [notice, setNotice] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const [filters, setFilters] = useState({ search: '', date: '', clientId: '', vehicleId: '', status: '' });
  const [notificationSettings, setNotificationSettings] = useState<NotificationSettings>(defaultNotificationSettings);
  const [notificationProviders, setNotificationProviders] = useState({ emailConfigured: false, smsConfigured: false });
  const [notificationHistory, setNotificationHistory] = useState<AppointmentNotificationRecord[]>([]);
  const [notificationHistoryError, setNotificationHistoryError] = useState(false);
  useEffect(() => {
    if (isAppointmentApiEnabled) void Promise.all([loadNotificationSettings(), loadNotificationProviders()])
      .then(([settings, providers]) => { setNotificationSettings(settings); setNotificationProviders(providers); })
      .catch(() => setError('notifications:loadFailed'));
  }, []);
  useEffect(() => {
    if (!selected || !isAppointmentApiEnabled) { setNotificationHistory([]); return; }
    void loadAppointmentNotificationHistory(selected.id).then(setNotificationHistory).catch(() => setNotificationHistoryError(true));
  }, [selected?.id]);
  const clients = getClients(); const vehicles = getVehicles();
  useEffect(() => {
    if (showFieldErrors) focusFirstInvalidField();
  }, [fieldErrors, showFieldErrors]);
  function clearFieldErrors(fieldNames: string[]): void {
    setFieldErrors(previousErrors => {
      const remainingErrors = { ...previousErrors };
      for (const fieldName of fieldNames) delete remainingErrors[fieldName];
      return remainingErrors;
    });
  }
  function updateNotificationDetails(changes: Partial<AppointmentNotificationDetails>): void {
    setDraft((currentDraft) => currentDraft ? { ...currentDraft, notificationDetails: { ...emptyNotificationDetails(), ...(currentDraft.notificationDetails ?? {}), ...changes } } : currentDraft);
  }
  const clientName = (identifier: string) => {
    const client = clients.find((client) => client.id === identifier);
    return client ? `${client.firstName} ${client.lastName}` : t('service:missing');
  };
  const vehicleName = (identifier: string) => {
    const vehicle = vehicles.find((vehicle) => vehicle.id === identifier);
    return vehicle ? `${vehicle.make} ${vehicle.model} ${vehicle.licensePlate}` : t('service:missing');
  };
  const filtered = records.filter((appointment) => {
    if (filters.date && appointment.date !== filters.date) return false;
    if (filters.clientId && appointment.clientId !== filters.clientId) return false;
    if (filters.vehicleId && appointment.vehicleId !== filters.vehicleId) return false;
    if (filters.status && appointment.status !== filters.status) return false;
    const searchableText = [
      appointment.description, appointment.serviceType, serviceLabel(appointment), appointment.address,
      appointment.notes, clientName(appointment.clientId), vehicleName(appointment.vehicleId),
    ].join(' ').toLowerCase();
    return searchableText.includes(filters.search.trim().toLowerCase());
  });
  async function runOperation(operation: () => void | Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await operation();
      setRecords(getAppointments());
      setError('');
      setNotice(true);
    } catch (error) {
      const serverFieldErrors = mapApiValidationErrors(error,
        ['clientId', 'vehicleId', 'date', 'startTime', 'endTime', 'serviceType', 'description', 'notificationDetails.email', 'notificationDetails.phone'],
        { client_id: 'clientId', vehicle_id: 'vehicleId', start_time: 'startTime', end_time: 'endTime', service_id: 'serviceType' });
      if (Object.keys(serverFieldErrors).length) setFieldErrors(serverFieldErrors);
      const localErrorCodes = ['conflict', 'clientRequired', 'vehicleRequired', 'dateRequired', 'timeInvalid', 'descriptionRequired', 'linked', 'missing', 'statusInvalid', 'serviceRequired', 'outsideHours', 'durationInvalid', 'addressInvalid', 'addressConfirmation', 'postalInvalid', 'bookingLead'];
      setError(Object.keys(serverFieldErrors).length ? '' : getErrorKey(error, error instanceof Error && localErrorCodes.includes(error.message) ? `service:${error.message}` : 'service:storage'));
    } finally {
      setBusy(false);
    }
  }
  function create(date?: string) {
    try {
      setManualEnd(false);
      setPendingEnd(null);
      setShowServiceError(false);
      setShowFieldErrors(false);
      setFieldErrors({});
      setEditing(undefined);
      setDraft({ ...emptyAppointment(), ...(date ? { date } : {}), notificationDetails: emptyNotificationDetails() });
      setError('');
    } catch {
      setError('storage');
    }
  }

  function suggestEnd(nextAppointment: AppointmentInput) {
    const durationMinutes = nextAppointment.serviceId
      ? getServicePricing(nextAppointment.serviceId).estimatedMinutes
      : getSettings().appointments.defaultDurationMinutes;
    const suggestedEndTime = proposedEndTime(nextAppointment.startTime, durationMinutes);
    setDraft(nextAppointment);
    if (!suggestedEndTime) {
      setError('durationInvalid');
      return;
    }
    setError('');
    if (manualEnd && nextAppointment.endTime !== suggestedEndTime) setPendingEnd(suggestedEndTime);
    else setDraft({ ...nextAppointment, endTime: suggestedEndTime });
  }
  const currentDurationMinutes = draft
    ? Math.max(1, Math.round((timeAsMinutes(draft.endTime) - timeAsMinutes(draft.startTime))))
    : getAppointmentSchedule()?.defaultDurationMinutes ?? getSettings().appointments.defaultDurationMinutes;
  function timeAsMinutes(time: string): number {
    return Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
  }
  async function saveDraftAppointment(): Promise<void> {
    if (!draft) return;
    try {
      const notificationDetails = draft.notificationDetails ?? emptyNotificationDetails();
      if (notificationDetails.enabled && notificationDetails.channels.includes('email') && !notificationDetails.email.trim()) {
        setFieldErrors(previous => ({ ...previous, 'notificationDetails.email': 'notifications:emailRequired' }));
        return;
      }
      if (notificationDetails.enabled && notificationDetails.channels.includes('sms') && !/^\+[1-9]\d{7,14}$/.test(notificationDetails.phone.replace(/[\s().-]/g, ''))) {
        setFieldErrors(previous => ({ ...previous, 'notificationDetails.phone': 'notifications:phoneInvalid' }));
        return;
      }
      const existingAppointment = editing ? records.find((appointment) => appointment.id === editing) : undefined;
      const preservesHistoricalAppointmentDate = Boolean(existingAppointment && existingAppointment.date === draft.date && draft.date < todayInToronto());
      if (!preservesHistoricalAppointmentDate) {
        const availability = await loadAppointmentAvailability(draft.date, draft.date, currentDurationMinutes, editing);
        const selectedSlot = availability.days[0]?.slots.find((slot) => slot.startTime === draft.startTime && slot.endTime === draft.endTime);
        if (selectedSlot?.status !== 'available') {
          setFieldErrors(previous => ({ ...previous, startTime: `service:availabilityReason.${selectedSlot?.reason ?? 'closed'}` }));
          return;
        }
      }
      if (isAppointmentApiEnabled) {
        const client = clients.find((record) => record.id === draft.clientId);
        const vehicle = vehicles.find((record) => record.id === draft.vehicleId);
        const company = notificationDetails.enabled && notificationDetails.channels.length > 0 ? await loadCompanySettings() : null;
        const completeDraft = { ...draft, notificationDetails: {
          ...notificationDetails, phone: normalizeInternationalPhone(notificationDetails.phone), clientName: client ? `${client.firstName} ${client.lastName}` : '',
          appointmentDate: draft.date, appointmentStart: draft.startTime,
          vehicle: vehicle ? `${vehicle.year} ${vehicle.make} ${vehicle.model}` : '', serviceName: serviceLabel(draft),
          serviceAddress: draft.addressDetails?.formatted || draft.address,
          companyName: company?.tradeName ?? '', companyLogo: company?.logo ?? null, companyEmail: company?.email ?? '', companyPhone: company?.phone ?? '',
          senderName: notificationSettings.senderName, garageEmail: notificationSettings.garageEmail, language: notificationSettings.language,
          reminderHours: notificationSettings.reminderHours,
          confirmation: notificationDetails.confirmation && notificationSettings.confirmationEnabled,
          reminder: notificationDetails.reminder && notificationSettings.reminderEnabled,
          onlineCancellation: notificationDetails.onlineCancellation && notificationSettings.onlineCancellationEnabled,
          channels: notificationDetails.channels.filter((channel) => channel === 'email'
            ? notificationSettings.emailEnabled && notificationProviders.emailConfigured
            : notificationSettings.smsEnabled && notificationProviders.smsConfigured),
        } };
        await saveApiAppointment(completeDraft, editing);
      }
      else saveAppointment(draft, editing);
      setDraft(null);
    } catch (saveError) {
      const serverFieldErrors = mapApiValidationErrors(saveError, ['startTime', 'endTime'], { start_time: 'startTime', end_time: 'endTime' });
      if (Object.keys(serverFieldErrors).length) {
        setFieldErrors(previous => ({ ...previous, ...serverFieldErrors, startTime: getAppointmentTimeError(saveError) }));
        return;
      }
      if (saveError instanceof ApiError && saveError.translationKey === 'service:conflict') {
        setFieldErrors(previous => ({ ...previous, startTime: 'service:conflict' }));
        return;
      }
      throw saveError;
    }
  }
  return <Stack spacing={2} aria-busy={busy}>

    <Typography variant="h5">
      {t('service:appointments')}
    </Typography>

    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
      <Button disabled={busy} variant="contained" onClick={() => create()}>
        {t('service:addAppointment')}
      </Button>
      <Button onClick={() => setCalendar(!calendar)}>
        {t(calendar ? 'service:list' : 'service:calendar')}
      </Button>
    </Stack>

    {isAppointmentApiEnabled && <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
      <Button disabled={busy} onClick={() => void runOperation(() => { exportLocalAppointments(); })}>{t('service:exportAppointments')}</Button>
      <Button disabled={busy} onClick={() => setImportConfirmation(true)}>{t('service:importAppointments')}</Button>
    </Stack>}
    {importReport && <Alert severity="info">{t('service:appointmentImportReport', { ...importReport })}</Alert>}
    {busy && <Typography role="status">{t('api:loadingAppointments')}</Typography>}

    {error && <Alert severity="error" closeText={t('common:close')} onClose={() => setError('')}>
      {t(error.includes(':') ? error : `service:${error}`)}
    </Alert>}

    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 2 }}>

      <TextField label={t('service:search')} value={filters.search} onChange={event => setFilters({ ...filters, search: event.target.value })} />

      <TextField type="date" label={t('service:date')} slotProps={{ inputLabel: { shrink: true } }} value={filters.date} onChange={event => setFilters({ ...filters, date: event.target.value })} />

      {(['clientId', 'vehicleId', 'status'] as const).map(key => <TextField select key={key} label={t(`service:${key === 'clientId' ? 'client' : key === 'vehicleId' ? 'vehicle' : 'status'}`)} value={filters[key]} onChange={event => setFilters({ ...filters, [key]: event.target.value, ...(key === 'clientId' ? { vehicleId: '' } : {}) })}>
        <MenuItem value="">
          {t('service:all')}
        </MenuItem>
        {key === 'status' ? appointmentStatuses.map(status => <MenuItem key={status} value={status}>
          {t(`service:${status}`)}
        </MenuItem>) : key === 'clientId' ? clients.map(client => <MenuItem key={client.id} value={client.id}>
          {clientName(client.id)}
        </MenuItem>) : vehicles.filter(vehicle => !filters.clientId || vehicle.clientId === filters.clientId).map(vehicle => <MenuItem key={vehicle.id} value={vehicle.id}>
          {vehicleName(vehicle.id)}
        </MenuItem>)}
      </TextField>)}

    </Box>

    {calendar ? <AppointmentCalendar appointments={filtered} onSelect={setSelected} onCreate={create} /> : filtered.length === 0 ? <Alert severity="info">
      {t('service:empty')}
    </Alert> : [...filtered].sort((appointment, otherAppointment) => `${appointment.date}${appointment.startTime}`.localeCompare(`${otherAppointment.date}${otherAppointment.startTime}`)).map(appointment => <Card variant="outlined" key={appointment.id}>
      <CardContent>
        <Typography variant="h6">
          {serviceLabel(appointment)} ·{' '}
          {formatDate(`${appointment.date}T12:00:00`)}{' '}
          {appointment.startTime}–
          {appointment.endTime}
        </Typography>
        <Typography>
          {clientName(appointment.clientId)} ·{' '}
          {vehicleName(appointment.vehicleId)}
        </Typography>
        <Chip label={appointment.status === 'cancelled' && appointment.data?.cancellationOrigin === 'client' ? t('notifications:cancelledByClient') : t(`service:${appointment.status}`)} sx={{ bgcolor: statusColors[appointment.status], color: 'white', my: 1 }} />
        <Stack direction="row" sx={{ flexWrap: "wrap" }}>
          <Button onClick={() => setSelected(appointment)}>
            {t('service:details')}
          </Button>
          <Button onClick={() => { setManualEnd(true); setPendingEnd(null); setDraft({ ...appointment, notificationDetails: { ...emptyNotificationDetails(), ...appointment.data?.notificationDetails } }); setEditing(appointment.id); setError(''); setShowServiceError(false); }}>
            {t('service:edit')}
          </Button>
          <Button disabled={busy || appointment.status === 'cancelled' || appointment.status === 'completed'} onClick={() => void runOperation(async () => { if (isAppointmentApiEnabled) await cancelApiAppointment(appointment.id); else cancelAppointment(appointment.id); })}>
            {t('service:cancelAppointment')}
          </Button>
          <Button color="error" onClick={() => { setRemoving(appointment); setError(''); }}>
            {t('common:delete')}
          </Button>
        </Stack>
      </CardContent>
    </Card>)}

    <Dialog open={!!draft} onClose={() => setDraft(null)} fullWidth maxWidth="sm">
      <DialogTitle>
        {t(editing ? 'service:edit' : 'service:addAppointment')}
      </DialogTitle>
      <DialogContent dividers>
        {draft && <Stack spacing={2}>

          {error && <Alert severity="error">
            {t(error.includes(':') ? error : `service:${error}`)}
          </Alert>}

          <OwnerFields clientId={draft.clientId} vehicleId={draft.vehicleId} fieldErrors={{ clientId: fieldErrors.clientId, vehicleId: fieldErrors.vehicleId }} onChange={(clientId, vehicleId) => {
            clearFieldErrors(['clientId', 'vehicleId']);
            const client = clients.find((record) => record.id === clientId);
            const vehicle = vehicles.find((record) => record.id === vehicleId);
            const preference = client?.data?.preferences?.appointmentNotifications ?? 'none';
            const channels: Array<'email' | 'sms'> = preference === 'both' ? ['email', 'sms'] : preference === 'none' ? [] : [preference];
            setDraft({ ...draft, clientId, vehicleId, notificationDetails: {
              ...(draft.notificationDetails ?? emptyNotificationDetails()), enabled: channels.length > 0,
              channels: [...channels], email: client?.email ?? '', phone: client?.phone ?? '',
              clientName: client ? `${client.firstName} ${client.lastName}` : '',
              vehicle: vehicle ? `${vehicle.year} ${vehicle.make} ${vehicle.model}` : '',
            } });
          }} />

          <Typography variant="h6">{t('notifications:sectionTitle')}</Typography>
          <FormControlLabel label={t('notifications:confirmation')} control={<Switch checked={draft.notificationDetails?.confirmation ?? true} onChange={(_, confirmation) => updateNotificationDetails({ confirmation })} />} />
          <FormControlLabel label={t('notifications:reminder')} control={<Switch checked={draft.notificationDetails?.reminder ?? true} onChange={(_, reminder) => updateNotificationDetails({ reminder })} />} />
          <TextField select label={t('notifications:channel')} value={notificationChannelValue(draft.notificationDetails?.channels ?? [])} onChange={(event) => updateNotificationDetails({ channels: event.target.value === 'both' ? ['email', 'sms'] : event.target.value === 'none' ? [] : [event.target.value as 'email' | 'sms'], enabled: event.target.value !== 'none' })}>
            <MenuItem value="none">{t('notifications:none')}</MenuItem><MenuItem value="email">{t('notifications:emailChannel')}</MenuItem><MenuItem value="sms">{t('notifications:smsChannel')}</MenuItem><MenuItem value="both">{t('notifications:both')}</MenuItem>
          </TextField>
          {(draft.notificationDetails?.channels ?? []).some((channel) => channel === 'email'
            ? !notificationSettings.emailEnabled || !notificationProviders.emailConfigured
            : !notificationSettings.smsEnabled || !notificationProviders.smsConfigured) && <Alert severity="warning">{t('notifications:unconfigured')}</Alert>}
          {(draft.notificationDetails?.channels ?? []).includes('email') && <TextField type="email" required error={Boolean(fieldErrors['notificationDetails.email'])} helperText={fieldErrors['notificationDetails.email'] ? t(fieldErrors['notificationDetails.email']) : undefined} label={t('notifications:email')} value={draft.notificationDetails?.email ?? ''} onChange={(event) => { clearFieldErrors(['notificationDetails.email']); updateNotificationDetails({ email: event.target.value }); }} />}
          {(draft.notificationDetails?.channels ?? []).includes('sms') && <TextField type="tel" required error={Boolean(fieldErrors['notificationDetails.phone'])} helperText={fieldErrors['notificationDetails.phone'] ? t(fieldErrors['notificationDetails.phone']) : undefined} label={t('notifications:phone')} value={draft.notificationDetails?.phone ?? ''} onChange={(event) => { clearFieldErrors(['notificationDetails.phone']); updateNotificationDetails({ phone: event.target.value }); }} />}

          <ServiceAutocomplete
            serviceId={draft.serviceId}
            legacyName={draft.serviceType}
            error={showServiceError}
            helperText={fieldErrors.serviceType ? t(fieldErrors.serviceType) : undefined}
            onChange={service => { clearFieldErrors(['serviceType', 'startTime', 'endTime']); try { suggestEnd({ ...draft, serviceId: service?.id, serviceType: service ? service.nameFr || service.nameEn : '' }); } catch { setError('storage'); } }}
          />

          <AppointmentAvailabilityPicker
            date={draft.date}
            durationMinutes={currentDurationMinutes}
            excludeId={editing}
            startTime={draft.startTime}
            selectedEndTime={draft.endTime}
            error={fieldErrors.startTime ? t(fieldErrors.startTime) : undefined}
            onDateChange={date => { clearFieldErrors(['date', 'startTime', 'endTime']); setDraft({ ...draft, date }); }}
            onStartTimeChange={slot => {
              clearFieldErrors(['startTime', 'endTime']);
              setManualEnd(false);
              setDraft({ ...draft, startTime: slot.startTime, endTime: slot.endTime });
            }}
            onRejectedTime={reason => setFieldErrors(previous => ({ ...previous, startTime: `service:availabilityReason.${reason}` }))}
          />

          {(['date', 'startTime', 'endTime', 'description', 'notes'] as const).map(key => <TextField key={key} required={['date', 'startTime', 'endTime', 'description'].includes(key)} error={Boolean(fieldErrors[key])} helperText={key === 'startTime' ? undefined : fieldErrors[key] ? t(fieldErrors[key]) : undefined} label={t(`service:${key}`)} type={key === 'date' ? 'date' : key.endsWith('Time') ? 'time' : 'text'} slotProps={{ inputLabel: { shrink: true } }} multiline={key === 'description' || key === 'notes'} value={draft[key]} onChange={event => { clearFieldErrors(key === 'date' || key === 'endTime' ? [key, 'startTime'] : [key]); const next = { ...draft, [key]: event.target.value }; if (key === 'endTime') { setManualEnd(true); setPendingEnd(null); setDraft(next); } else if (key === 'startTime') { clearFieldErrors(['endTime']); try { suggestEnd(next); } catch { setError('storage'); } } else setDraft(next); }} />)}

          <AddressFields label={t('service:address')} value={draft.addressDetails ?? emptyAddress(draft.address)} onChange={address => setDraft({ ...draft, address: address.formatted, addressDetails: address })} />

          <TextField select label={t('service:status')} value={draft.status} onChange={event => setDraft({ ...draft, status: event.target.value as AppointmentInput['status'] })}>
            {appointmentStatuses.map(status => <MenuItem key={status} value={status}>
              {t(`service:${status}`)}
            </MenuItem>)}
          </TextField>

        </Stack>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setDraft(null)}>
          {t('common:cancel')}
        </Button>
        <Button disabled={busy} onClick={() => { if (!draft) return; setShowServiceError(true); setShowFieldErrors(true); const errors: FieldErrorMap = {}; if (!draft.clientId) errors.clientId = 'service:clientRequired'; if (!draft.vehicleId) errors.vehicleId = 'service:vehicleRequired'; if (!/^\d{4}-\d{2}-\d{2}$/.test(draft.date)) errors.date = 'service:dateRequired'; const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/; if (!timePattern.test(draft.startTime)) errors.startTime = 'service:timeInvalid'; if (!timePattern.test(draft.endTime) || draft.endTime <= draft.startTime) errors.endTime = 'service:timeInvalid'; if (!draft.serviceId && !draft.serviceType.trim()) errors.serviceType = 'catalog:required'; if (!draft.description.trim()) errors.description = 'service:descriptionRequired'; setFieldErrors(errors); if (Object.keys(errors).length) return; void runOperation(saveDraftAppointment); }}>
          {t('common:save')}
        </Button>
      </DialogActions>
    </Dialog>

    <Dialog open={!!selected} onClose={() => setSelected(null)} fullWidth>
      <DialogTitle>
        {t('service:details')}
      </DialogTitle>
      <DialogContent dividers>
        {selected && <Stack spacing={1}>
          <Typography>
            {clientName(selected.clientId)} ·{' '}
            {vehicleName(selected.vehicleId)}
          </Typography>
          <CommercialLinks appointmentId={selected.id} />
          {(['date', 'startTime', 'endTime', 'serviceType', 'description', 'address', 'notes', 'status', 'createdAt', 'updatedAt'] as const).map(key => <Typography key={key} sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            <strong>
              {t(`service:${key}`)}:
            </strong>
            {key === 'status' ? t(`service:${selected.status}`) : key === 'serviceType' ? serviceLabel(selected) : key.endsWith('At') ? formatDate(selected[key]) : selected[key]}
          </Typography>)}
          <Typography variant="h6">{t('notifications:history')}</Typography>
          {notificationHistoryError && <Alert severity="error">{t('notifications:historyFailed')}</Alert>}
          {notificationHistory.map((notification) => <Card variant="outlined" key={notification.id}><CardContent>
            <Typography>{t(`notifications:${notification.type}`, notification.type)} · {t(`notifications:${notification.channel}Channel`)}</Typography>
            <Typography>{notification.recipient}</Typography>
            <Typography>{t(`notifications:${notification.status === 'cancelled' ? 'cancelledStatus' : notification.status}`)} · {notification.attempts} {t('notifications:attempts')}</Typography>
            {notification.scheduledAt && <Typography>{t('notifications:scheduledAt')}: {formatDate(notification.scheduledAt)}</Typography>}
            {notification.sentAt && <Typography>{t('notifications:sentAt')}: {formatDate(notification.sentAt)}</Typography>}
            {notification.failureReason && <Typography color="error">{notification.failureReason}</Typography>}
            {notification.status === 'failed' && <Button onClick={() => void runOperation(async () => { await retryAppointmentNotification(selected.id, notification.id); setNotificationHistory(await loadAppointmentNotificationHistory(selected.id)); })}>{t('notifications:retry')}</Button>}
          </CardContent></Card>)}
        </Stack>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => { if (selected) { setManualEnd(true); setPendingEnd(null); setDraft({ ...selected, notificationDetails: { ...emptyNotificationDetails(), ...selected.data?.notificationDetails } }); setEditing(selected.id); setSelected(null); setError(''); setShowServiceError(false); } }}>
          {t('service:edit')}
        </Button>
        <Button onClick={() => setSelected(null)}>
          {t('common:close')}
        </Button>
      </DialogActions>
    </Dialog>

    <Dialog open={!!removing} onClose={() => setRemoving(null)}>
      <DialogTitle>
        {t('service:deleteConfirm')}
      </DialogTitle>
      <DialogContent>
        {removing && serviceLabel(removing)}
        {error && <Alert severity="error">
          {t(error.includes(':') ? error : `service:${error}`)}
        </Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setRemoving(null)}>
          {t('common:cancel')}
        </Button>
        <Button color="error" disabled={busy} onClick={() => removing && void runOperation(async () => { if (isAppointmentApiEnabled) await archiveApiAppointment(removing.id); else deleteAppointment(removing.id); setRemoving(null); })}>
          {t('common:delete')}
        </Button>
      </DialogActions>
    </Dialog>

    <Dialog open={pendingEnd !== null && draft !== null} onClose={() => setPendingEnd(null)}>
      <DialogTitle>{t('settings:replaceEndTitle')}</DialogTitle>
      <DialogContent>{t('settings:replaceEnd', { time: pendingEnd })}</DialogContent>
      <DialogActions><Button onClick={() => setPendingEnd(null)}>{t('settings:keepEnd')}</Button><Button onClick={() => { if (draft && pendingEnd) setDraft({ ...draft, endTime: pendingEnd }); setManualEnd(false); setPendingEnd(null); }}>{t('settings:useSuggested')}</Button></DialogActions>
    </Dialog>

    <Dialog open={importConfirmation} onClose={() => setImportConfirmation(false)}>
      <DialogTitle>{t('service:importAppointments')}</DialogTitle>
      <DialogContent>{t('service:confirmAppointmentImport')}</DialogContent>
      <DialogActions>
        <Button onClick={() => setImportConfirmation(false)}>{t('common:cancel')}</Button>
        <Button disabled={busy} onClick={() => { setImportConfirmation(false); void runOperation(async () => { setImportReport(await importLocalAppointments()); }); }}>{t('service:importAppointments')}</Button>
      </DialogActions>
    </Dialog>

    <Snackbar open={notice} autoHideDuration={3000} onClose={() => setNotice(false)} message={t('service:saved')} />

  </Stack>;
}

function getAppointmentTimeError(error: unknown): string {
  if (!(error instanceof ApiError)) return 'validation:serverField';
  const errorCodes = Object.values(error.validationErrors).flat();
  const messageByCode: Record<string, string> = {
    APPOINTMENT_CONFLICT: 'service:conflict', APPOINTMENT_OUTSIDE_HOURS: 'service:outsideHours',
    APPOINTMENT_BOOKING_LEAD: 'service:bookingLead', APPOINTMENT_TIME_INVALID: 'service:timeInvalid',
  };
  return errorCodes.map((errorCode) => messageByCode[errorCode]).find(Boolean) ?? 'validation:serverField';
}

function emptyNotificationDetails(): AppointmentNotificationDetails {
  return { enabled: false, confirmation: true, reminder: true, reminderHours: 24, onlineCancellation: true, channels: [], email: '', phone: '', clientName: '', appointmentDate: '', appointmentStart: '', vehicle: '', serviceName: '', serviceAddress: '', companyName: '', companyLogo: null, companyEmail: '', companyPhone: '', senderName: 'ViCarTech', language: 'fr' };
}

function notificationChannelValue(channels: Array<'email' | 'sms'>): 'none' | 'email' | 'sms' | 'both' {
  if (channels.length === 2) return 'both';
  return channels[0] ?? 'none';
}

function normalizeInternationalPhone(phone: string): string {
  return phone.replace(/[\s().-]/g, '');
}
