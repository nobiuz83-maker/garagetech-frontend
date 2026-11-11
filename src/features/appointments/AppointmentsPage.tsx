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
import { dateKey, statusColors } from './calendar.utils';
import { formatDate } from '../../app/i18n/formatters';
const empty = (): AppointmentInput => ({ clientId: '', vehicleId: '', date: dateKey(new Date()), startTime: '09:00', endTime: proposedEndTime('09:00', getSettings().appointments.defaultDurationMinutes) ?? '10:00', serviceType: '', description: '', address: '', notes: '', status: 'scheduled' });
export default function AppointmentsPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? 'fr-CA';
  const serviceLabel = (a: AppointmentInput) => appointmentServiceName(a, language);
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
  const clientName = (id: string) => { const c = clients.find(c => c.id === id); return c ? `${c.firstName} ${c.lastName}` : t('service:missing'); };
  const vehicleName = (id: string) => { const v = vehicles.find(v => v.id === id); return v ? `${v.make} ${v.model} ${v.licensePlate}` : t('service:missing'); };
  const filtered = records.filter(a => (!filters.date || a.date === filters.date) && (!filters.clientId || a.clientId === filters.clientId) && (!filters.vehicleId || a.vehicleId === filters.vehicleId) && (!filters.status || a.status === filters.status) && [a.description, a.serviceType, serviceLabel(a), a.address, a.notes, clientName(a.clientId), vehicleName(a.vehicleId)].join(' ').toLowerCase().includes(filters.search.trim().toLowerCase()));
  function act(fn: () => void) { try { fn(); setRecords(getAppointments()); setError(''); setNotice(true); } catch (e) { setError(e instanceof Error && ['conflict', 'clientRequired', 'vehicleRequired', 'dateRequired', 'timeInvalid', 'descriptionRequired', 'linked', 'missing', 'statusInvalid', 'serviceRequired', 'outsideHours', 'durationInvalid', 'addressInvalid', 'addressConfirmation', 'postalInvalid', 'bookingLead'].includes(e.message) ? e.message : 'storage'); } }
  function create(date?: string) { try { setManualEnd(false); setPendingEnd(null); setShowServiceError(false); setEditing(undefined); setDraft({ ...empty(), ...(date ? { date } : {}) }); setError(''); } catch { setError('storage'); } }
  function suggestEnd(next: AppointmentInput) {
    const minutes = next.serviceId ? getServicePricing(next.serviceId).estimatedMinutes : getSettings().appointments.defaultDurationMinutes;
    const suggested = proposedEndTime(next.startTime, minutes);
    setDraft(next);
    if (!suggested) { setError('durationInvalid'); return; }
    setError('');
    if (manualEnd && next.endTime !== suggested) setPendingEnd(suggested);
    else setDraft({ ...next, endTime: suggested });
  }
  return <Stack spacing={2}>

    <Typography variant="h5">
      {t('service:appointments')}
    </Typography>

    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
      <Button variant="contained" onClick={() => create()}>
        {t('service:addAppointment')}
      </Button>
      <Button onClick={() => setCalendar(!calendar)}>
        {t(calendar ? 'service:list' : 'service:calendar')}
      </Button>
    </Stack>

    {error && <Alert severity="error" onClose={() => setError('')}>
      {t(`service:${error}`)}
    </Alert>}

    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: 2 }}>

      <TextField label={t('service:search')} value={filters.search} onChange={e => setFilters({ ...filters, search: e.target.value })} />

      <TextField type="date" label={t('service:date')} slotProps={{ inputLabel: { shrink: true } }} value={filters.date} onChange={e => setFilters({ ...filters, date: e.target.value })} />

      {(['clientId', 'vehicleId', 'status'] as const).map(key => <TextField select key={key} label={t(`service:${key === 'clientId' ? 'client' : key === 'vehicleId' ? 'vehicle' : 'status'}`)} value={filters[key]} onChange={e => setFilters({ ...filters, [key]: e.target.value, ...(key === 'clientId' ? { vehicleId: '' } : {}) })}>
        <MenuItem value="">
          {t('service:all')}
        </MenuItem>
        {key === 'status' ? appointmentStatuses.map(s => <MenuItem key={s} value={s}>
          {t(`service:${s}`)}
        </MenuItem>) : key === 'clientId' ? clients.map(c => <MenuItem key={c.id} value={c.id}>
          {clientName(c.id)}
        </MenuItem>) : vehicles.filter(v => !filters.clientId || v.clientId === filters.clientId).map(v => <MenuItem key={v.id} value={v.id}>
          {vehicleName(v.id)}
        </MenuItem>)}
      </TextField>)}

    </Box>

    {calendar ? <AppointmentCalendar appointments={filtered} onSelect={setSelected} onCreate={create} /> : filtered.length === 0 ? <Alert severity="info">
      {t('service:empty')}
    </Alert> : [...filtered].sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`)).map(a => <Card variant="outlined" key={a.id}>
      <CardContent>
        <Typography variant="h6">
          {serviceLabel(a)} ·{' '}
          {formatDate(`${a.date}T12:00:00`)}{' '}
          {a.startTime}–
          {a.endTime}
        </Typography>
        <Typography>
          {clientName(a.clientId)} ·{' '}
          {vehicleName(a.vehicleId)}
        </Typography>
        <Chip label={t(`service:${a.status}`)} sx={{ bgcolor: statusColors[a.status], color: 'white', my: 1 }} />
        <Stack direction="row" sx={{ flexWrap: "wrap" }}>
          <Button onClick={() => setSelected(a)}>
            {t('service:details')}
          </Button>
          <Button onClick={() => { setManualEnd(true); setPendingEnd(null); setDraft(a); setEditing(a.id); setError(''); setShowServiceError(false); }}>
            {t('service:edit')}
          </Button>
          <Button disabled={a.status === 'cancelled' || a.status === 'completed'} onClick={() => act(() => cancelAppointment(a.id))}>
            {t('service:cancelAppointment')}
          </Button>
          <Button color="error" onClick={() => { setRemoving(a); setError(''); }}>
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
            {t(`service:${error}`)}
          </Alert>}

          <OwnerFields clientId={draft.clientId} vehicleId={draft.vehicleId} onChange={(clientId, vehicleId) => setDraft({ ...draft, clientId, vehicleId })} />

          <ServiceAutocomplete
            serviceId={draft.serviceId}
            legacyName={draft.serviceType}
            error={showServiceError}
            onChange={service => { try { suggestEnd({ ...draft, serviceId: service?.id, serviceType: service ? service.nameFr || service.nameEn : '' }); } catch { setError('storage'); } }}
          />

          {(['date', 'startTime', 'endTime', 'description', 'notes'] as const).map(key => <TextField key={key} required={['date', 'startTime', 'endTime', 'serviceType', 'description'].includes(key)} label={t(`service:${key}`)} type={key === 'date' ? 'date' : key.endsWith('Time') ? 'time' : 'text'} slotProps={{ inputLabel: { shrink: true } }} multiline={key === 'description' || key === 'notes'} value={draft[key]} onChange={e => { const next = { ...draft, [key]: e.target.value }; if (key === 'endTime') { setManualEnd(true); setPendingEnd(null); setDraft(next); } else if (key === 'startTime') { try { suggestEnd(next); } catch { setError('storage'); } } else setDraft(next); }} />)}

          <AddressFields label={t('service:address')} value={draft.addressDetails ?? emptyAddress(draft.address)} onChange={address => setDraft({ ...draft, address: address.formatted, addressDetails: address })} />

          <TextField select label={t('service:status')} value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value as AppointmentInput['status'] })}>
            {appointmentStatuses.map(s => <MenuItem key={s} value={s}>
              {t(`service:${s}`)}
            </MenuItem>)}
          </TextField>

        </Stack>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setDraft(null)}>
          {t('common:cancel')}
        </Button>
        <Button onClick={() => { setShowServiceError(true); if (draft) act(() => { saveAppointment(draft, editing); setDraft(null); }); }}>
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
          {t(`service:${error}`)}
        </Alert>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setRemoving(null)}>
          {t('common:cancel')}
        </Button>
        <Button color="error" onClick={() => removing && act(() => { deleteAppointment(removing.id); setRemoving(null); })}>
          {t('common:delete')}
        </Button>
      </DialogActions>
    </Dialog>

    <Dialog open={pendingEnd !== null && draft !== null} onClose={() => setPendingEnd(null)}>
      <DialogTitle>{t('settings:replaceEndTitle')}</DialogTitle>
      <DialogContent>{t('settings:replaceEnd', { time: pendingEnd })}</DialogContent>
      <DialogActions><Button onClick={() => setPendingEnd(null)}>{t('settings:keepEnd')}</Button><Button onClick={() => { if (draft && pendingEnd) setDraft({ ...draft, endTime: pendingEnd }); setManualEnd(false); setPendingEnd(null); }}>{t('settings:useSuggested')}</Button></DialogActions>
    </Dialog>

    <Snackbar open={notice} autoHideDuration={3000} onClose={() => setNotice(false)} message={t('service:saved')} />

  </Stack>;
}
