import { appointmentServiceName } from '../catalog/appointmentService';
import { useState } from 'react';
import { Alert, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Snackbar, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { calculateCosts, getAppointments, getInterventions, saveIntervention } from '../service/service.storage';
import { interventionStatuses } from '../service/service.types';
import type { Intervention, InterventionInput } from '../service/service.types';
import OwnerFields from '../service/OwnerFields';
import { dateKey } from '../appointments/calendar.utils';
import { formatCurrency, formatDate } from '../../app/i18n/formatters';
import { getClients } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
const empty = (): InterventionInput => ({ clientId: '', vehicleId: '', appointmentId: '', startDate: dateKey(new Date()), endDate: '', description: '', diagnosis: '', parts: [], laborHours: 0, hourlyRate: 0, status: 'planned', notes: '' });
export default function InterventionsPage() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage ?? 'fr-CA';
  const [records, setRecords] = useState(getInterventions);
  const [draft, setDraft] = useState<InterventionInput | null>(null);
  const [editing, setEditing] = useState<string>();
  const [detail, setDetail] = useState<Intervention | null>(null);
  const [error, setError] = useState(''); const [notice, setNotice] = useState(false);
  const [search, setSearch] = useState('');
  const clients = getClients(); const vehicles = getVehicles();
  function owner(i: InterventionInput) { const c = clients.find(c => c.id === i.clientId); const v = vehicles.find(v => v.id === i.vehicleId); return `${c ? `${c.firstName} ${c.lastName}` : t('service:missing')} · ${v ? `${v.make} ${v.model} ${v.licensePlate}` : t('service:missing')}`; }
  function totals(input: InterventionInput) {
    const costs = calculateCosts(input); return <Stack spacing={1}>
      {(['partsCost', 'laborCost', 'subtotal'] as const).map(key => <Typography key={key}>
        <strong>
          {t(`service:${key}`)}:
        </strong>
        {formatCurrency(costs[key])}
      </Typography>)}
    </Stack>;
  }
  return <Stack spacing={2}>

    <Typography variant="h5">
      {t('interventions:title')}
    </Typography>

    <Button variant="contained" onClick={() => { setDraft(empty()); setEditing(undefined); setError(''); }}>
      {t('service:addIntervention')}
    </Button>

    <TextField label={t('service:search')} value={search} onChange={e => setSearch(e.target.value)} />

    {records.length === 0 && <Alert severity="info">
      {t('service:empty')}
    </Alert>}

    {records.filter(i => `${owner(i)} ${i.description} ${i.diagnosis}`.toLowerCase().includes(search.toLowerCase())).sort((a, b) => b.startDate.localeCompare(a.startDate)).map(i => <Card key={i.id} variant="outlined">
      <CardContent>
        <Typography variant="h6">
          {i.description}
        </Typography>
        <Typography>
          {owner(i)}
        </Typography>
        <Typography>
          {formatDate(`${i.startDate}T12:00:00`)} ·{' '}
          {t(`service:${i.status}`)}
        </Typography>
        {totals(i)}
        <Button onClick={() => setDetail(i)}>
          {t('service:details')}
        </Button>
        <Button onClick={() => { setDraft(i); setEditing(i.id); setError(''); }}>
          {t('service:edit')}
        </Button>
      </CardContent>
    </Card>)}

    <Dialog open={!!draft} onClose={() => setDraft(null)} fullWidth maxWidth="md">
      <DialogTitle>
        {t(editing ? 'service:edit' : 'service:addIntervention')}
      </DialogTitle>
      <DialogContent dividers>
        {draft && <Stack spacing={2}>

          {error && <Alert severity="error">
            {t(`service:${error}`)}
          </Alert>}

          <OwnerFields clientId={draft.clientId} vehicleId={draft.vehicleId} onChange={(clientId, vehicleId) => setDraft({ ...draft, clientId, vehicleId, appointmentId: '' })} />

          <TextField select label={t('service:appointment')} value={draft.appointmentId} onChange={e => setDraft({ ...draft, appointmentId: e.target.value })}>
            <MenuItem value="">
              {t('service:none')}
            </MenuItem>
            {getAppointments().filter(a => a.clientId === draft.clientId && a.vehicleId === draft.vehicleId).map(a => <MenuItem key={a.id} value={a.id}>
              {a.date}
              {a.startTime} ·{' '}
              {appointmentServiceName(a, language)}
            </MenuItem>)}
          </TextField>

          {(['startDate', 'endDate', 'description', 'diagnosis', 'notes'] as const).map(key => <TextField key={key} required={key === 'startDate' || key === 'description'} label={t(`service:${key}`)} type={key.endsWith('Date') ? 'date' : 'text'} slotProps={{ inputLabel: { shrink: true } }} multiline={!key.endsWith('Date')} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })} />)}

          <TextField select label={t('service:status')} value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value as InterventionInput['status'] })}>
            {interventionStatuses.map(s => <MenuItem key={s} value={s}>
              {t(`service:${s}`)}
            </MenuItem>)}
          </TextField>

          <Typography variant="h6">
            {t('service:parts')}
          </Typography>

          {draft.parts.map((part, index) => <Stack key={part.id} spacing={1} direction={{ xs: 'column', sm: 'row' }}>
            {(['name', 'quantity', 'unitPrice'] as const).map(key => <TextField key={key} label={t(`service:${key}`)} type={key === 'name' ? 'text' : 'number'} slotProps={{ htmlInput: { min: 0, step: 'any' } }} value={Number.isNaN(part[key]) ? '' : part[key]} onChange={e => setDraft({ ...draft, parts: draft.parts.map((p, j) => j === index ? { ...p, [key]: key === 'name' ? e.target.value : e.target.value === '' ? NaN : Number(e.target.value) } : p) })} />)}
            <Button color="error" onClick={() => setDraft({ ...draft, parts: draft.parts.filter(p => p.id !== part.id) })}>
              {t('common:delete')}
            </Button>
          </Stack>)}

          <Button onClick={() => setDraft({ ...draft, parts: [...draft.parts, { id: crypto.randomUUID(), name: '', quantity: 1, unitPrice: 0 }] })}>
            {t('service:addPart')}
          </Button>

          {(['laborHours', 'hourlyRate'] as const).map(key => <TextField key={key} label={t(`service:${key}`)} type="number" slotProps={{ htmlInput: { min: 0, step: 'any' } }} value={Number.isNaN(draft[key]) ? '' : draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value === '' ? NaN : Number(e.target.value) })} />)}

          {totals(draft)}

        </Stack>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setDraft(null)}>
          {t('common:cancel')}
        </Button>
        <Button onClick={() => { if (!draft) return; try { saveIntervention(draft, editing); setRecords(getInterventions()); setDraft(null); setNotice(true); } catch (e) { setError(e instanceof Error && ['clientRequired', 'vehicleRequired', 'dateRequired', 'descriptionRequired', 'amountInvalid', 'associationInvalid', 'missing', 'statusInvalid'].includes(e.message) ? e.message : 'storage'); } }}>
          {t('common:save')}
        </Button>
      </DialogActions>
    </Dialog>

    <Dialog open={!!detail} onClose={() => setDetail(null)} fullWidth>
      <DialogTitle>
        {t('service:details')}
      </DialogTitle>
      <DialogContent dividers>
        {detail && <Stack spacing={1}>
          <Typography>
            {owner(detail)}
          </Typography>
          {(['startDate', 'endDate', 'description', 'diagnosis', 'notes', 'status', 'createdAt', 'updatedAt'] as const).map(key => <Typography key={key} sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
            <strong>
              {t(`service:${key}`)}:
            </strong>
            {key === 'status' ? t(`service:${detail.status}`) : detail[key]}
          </Typography>)}
          <Typography>
            {t('service:appointment')}:
            {(() => { const appointment = getAppointments().find(a => a.id === detail.appointmentId); return appointment ? appointmentServiceName(appointment, language) : t('service:none'); })()}
          </Typography>
          {detail.parts.map(p => <Typography key={p.id}>
            {p.name} ·{' '}
            {p.quantity} ×{' '}
            {formatCurrency(p.unitPrice)}
          </Typography>)}
          <Typography>
            {t('service:laborHours')}:
            {detail.laborHours} ·{' '}
            {t('service:hourlyRate')}:
            {formatCurrency(detail.hourlyRate)}
          </Typography>
          {totals(detail)}
        </Stack>}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => setDetail(null)}>
          {t('common:close')}
        </Button>
      </DialogActions>
    </Dialog>

    <Snackbar open={notice} autoHideDuration={3000} onClose={() => setNotice(false)} message={t('service:saved')} />

  </Stack>;
}
