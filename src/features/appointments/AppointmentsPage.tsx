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
import { useState } from 'react';
import { Alert, Box, Button, Card, CardContent, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Snackbar, Stack, TextField, Typography } from '@mui/material';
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
  const clients = getClients(); const vehicles = getVehicles();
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
      const localErrorCodes = ['conflict', 'clientRequired', 'vehicleRequired', 'dateRequired', 'timeInvalid', 'descriptionRequired', 'linked', 'missing', 'statusInvalid', 'serviceRequired', 'outsideHours', 'durationInvalid', 'addressInvalid', 'addressConfirmation', 'postalInvalid', 'bookingLead'];
      setError(getErrorKey(error, error instanceof Error && localErrorCodes.includes(error.message) ? `service:${error.message}` : 'service:storage'));
    } finally {
      setBusy(false);
    }
  }
  function create(date?: string) {
    try {
      setManualEnd(false);
      setPendingEnd(null);
      setShowServiceError(false);
      setEditing(undefined);
      setDraft({ ...emptyAppointment(), ...(date ? { date } : {}) });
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
        <Chip label={t(`service:${appointment.status}`)} sx={{ bgcolor: statusColors[appointment.status], color: 'white', my: 1 }} />
        <Stack direction="row" sx={{ flexWrap: "wrap" }}>
          <Button onClick={() => setSelected(appointment)}>
            {t('service:details')}
          </Button>
          <Button onClick={() => { setManualEnd(true); setPendingEnd(null); setDraft(appointment); setEditing(appointment.id); setError(''); setShowServiceError(false); }}>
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

          <OwnerFields clientId={draft.clientId} vehicleId={draft.vehicleId} onChange={(clientId, vehicleId) => setDraft({ ...draft, clientId, vehicleId })} />

          <ServiceAutocomplete
            serviceId={draft.serviceId}
            legacyName={draft.serviceType}
            error={showServiceError}
            onChange={service => { try { suggestEnd({ ...draft, serviceId: service?.id, serviceType: service ? service.nameFr || service.nameEn : '' }); } catch { setError('storage'); } }}
          />

          {(['date', 'startTime', 'endTime', 'description', 'notes'] as const).map(key => <TextField key={key} required={['date', 'startTime', 'endTime', 'serviceType', 'description'].includes(key)} label={t(`service:${key}`)} type={key === 'date' ? 'date' : key.endsWith('Time') ? 'time' : 'text'} slotProps={{ inputLabel: { shrink: true } }} multiline={key === 'description' || key === 'notes'} value={draft[key]} onChange={event => { const next = { ...draft, [key]: event.target.value }; if (key === 'endTime') { setManualEnd(true); setPendingEnd(null); setDraft(next); } else if (key === 'startTime') { try { suggestEnd(next); } catch { setError('storage'); } } else setDraft(next); }} />)}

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
        <Button disabled={busy} onClick={() => { setShowServiceError(true); if (draft) void runOperation(async () => { if (isAppointmentApiEnabled) await saveApiAppointment(draft, editing); else saveAppointment(draft, editing); setDraft(null); }); }}>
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
        </Stack>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => { if (selected) { setManualEnd(true); setPendingEnd(null); setDraft(selected); setEditing(selected.id); setSelected(null); setError(''); setShowServiceError(false); } }}>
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
