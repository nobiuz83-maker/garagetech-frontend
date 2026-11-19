import CommercialLinks from '../commercial/CommercialLinks';
import InterventionProducts from '../products/InterventionProducts';
import AddressFields from '../addresses/AddressFields';
import { emptyAddress } from '../addresses/address.utils';
import InterventionPricingFields from '../settings/InterventionPricingFields';
import { applyServicePricing } from '../settings/interventionPricing';
import { getSettings } from '../settings/settings.storage';
import { appointmentServiceName } from '../catalog/appointmentService';
import { useEffect, useState } from 'react';
import { Alert, Button, Card, CardContent, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Snackbar, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useNavigate, useParams } from 'react-router-dom';
import { calculateCosts, getAppointments, getInterventions, saveIntervention } from '../service/service.storage';
import { interventionStatuses } from '../service/service.types';
import type { Intervention, InterventionInput } from '../service/service.types';
import OwnerFields from '../service/OwnerFields';
import { dateKey } from '../appointments/calendar.utils';
import { formatCurrency, formatDate } from '../../app/i18n/formatters';
import { getClients } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { getErrorKey } from '../../app/i18n/errors';
import { ApiError } from '../../app/api/httpClient';
import { completeWorkflowOperation, prepareWorkflowOperation } from '../../app/api/pendingWorkflowOperation';
import { getApiIntervention, isInterventionApiEnabled, loadApiInterventions, saveApiIntervention } from './intervention.repository';
import ServerInterventionParts from './ServerInterventionParts';
import { dollarLineCents } from '../settings/money';
const empty = (): InterventionInput => ({ clientId: '', vehicleId: '', appointmentId: '', startDate: dateKey(new Date()), endDate: '', description: '', diagnosis: '', parts: [], laborHours: 0, hourlyRate: getSettings().generalHourlyRateCents / 100, status: 'planned', notes: '' });
export default function InterventionsPage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { interventionId: routedInterventionId } = useParams<{ interventionId: string }>();
  const language = i18n.resolvedLanguage ?? 'fr-CA';
  const [records, setRecords] = useState<Intervention[]>(() => { if (isInterventionApiEnabled) return []; try { return getInterventions(); } catch { return []; } });
  const [draft, setDraft] = useState<InterventionInput | null>(null);
  const [editing, setEditing] = useState<string>();
  const [detail, setDetail] = useState<Intervention | null>(null);
  const [error, setError] = useState(() => { if (isInterventionApiEnabled) return ''; try { getInterventions(); return ''; } catch { return 'commerceStorage'; } }); const [notice, setNotice] = useState(false);
  const [busy, setBusy] = useState(false);
  const [search, setSearch] = useState('');
  const clients = getClients(); const vehicles = getVehicles();
  useEffect(() => {
    if (!isInterventionApiEnabled) return;
    let active = true;
    loadApiInterventions().then(result => { if (active) setRecords(result); }).catch((cause: unknown) => { if (active) setError(getErrorKey(cause, 'api:requestFailed')); });
    return () => { active = false; };
  }, []);
  useEffect(() => {
    if (!routedInterventionId) return;
    if (!isInterventionApiEnabled) {
      setError('interventionUnavailable');
      return;
    }
    let active = true;
    getApiIntervention(routedInterventionId).then(intervention => {
      if (!active) return;
      setRecords(current => current.some(record => record.id === intervention.id)
        ? current.map(record => record.id === intervention.id ? intervention : record)
        : [...current, intervention]);
      setDraft(intervention);
      setEditing(intervention.id);
      setError('');
    }).catch(() => { if (active) setError('interventionUnavailable'); });
    return () => { active = false; };
  }, [routedInterventionId]);

  function returnToBilling(): void {
    if (!routedInterventionId) return;
    navigate(`/invoices?interventionId=${encodeURIComponent(routedInterventionId)}`);
  }

  function closeEditor(): void {
    setDraft(null);
    if (routedInterventionId) navigate('/interventions');
  }
  async function saveDraft() {
    if (!draft || busy) return;
    setBusy(true);
    let writeSucceeded = false;
    try {
      if (isInterventionApiEnabled) {
        const body = JSON.stringify(draft);
        const pending = await prepareWorkflowOperation('intervention', body, editing);
        const current = records.find(record => record.id === editing);
        const version = current && 'version' in current && typeof current.version === 'number' ? current.version : undefined;
        if (editing && !version) throw new Error('missing');
        await saveApiIntervention(draft, pending.id, pending.key, version);
        writeSucceeded = true;
        setRecords(await loadApiInterventions());
        completeWorkflowOperation('intervention');
      } else {
        saveIntervention(draft, editing);
        setRecords(getInterventions());
      }
      setDraft(null); setError(''); setNotice(true);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      if (isInterventionApiEnabled && !writeSucceeded && (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409 || ['unsupportedApiFields', 'amountInvalid', 'missing'].includes(message))) completeWorkflowOperation('intervention');
      setError(['unsupportedApiFields', 'pendingOperation'].includes(message) ? message : getErrorKey(cause, ['clientRequired', 'vehicleRequired', 'dateRequired', 'descriptionRequired', 'amountInvalid', 'associationInvalid', 'missing', 'statusInvalid', 'estimateRequired', 'serviceRequired', 'addressInvalid', 'addressConfirmation', 'postalInvalid', 'stockLineLocked', 'commerceStorage'].includes(message) ? message : 'storage'));
    } finally { setBusy(false); }
  }
  function owner(i: InterventionInput) { const c = clients.find(c => c.id === i.clientId); const v = vehicles.find(v => v.id === i.vehicleId); return `${c ? `${c.firstName} ${c.lastName}` : t('service:missing')} · ${v ? `${v.make} ${v.model} ${v.licensePlate}` : t('service:missing')}`; }
  function totals(input: InterventionInput) {
    const costs = calculateCosts(input); return <Stack spacing={1}>
      {input.pricing?.method === 'estimate' && input.pricing.manualPriceCents === null && <Typography color="warning.main">{t('settings:pendingEstimate')} · {t('settings:estimateHint')}</Typography>}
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
    {isInterventionApiEnabled && <Alert severity="info">{t('service:serverSource')}</Alert>}
    {routedInterventionId && <Button onClick={returnToBilling}>{t('service:returnToBilling')}</Button>}

    <Button variant="contained" onClick={() => { try { setDraft(empty()); setEditing(undefined); setError(''); } catch { setError('storage'); } }}>
      {t('service:addIntervention')}
    </Button>

    <TextField label={t('service:search')} value={search} onChange={e => setSearch(e.target.value)} />

    {error && !draft && <Alert severity="error">{t(error.includes(':') ? error : `service:${error}`)}</Alert>}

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

    <Dialog open={!!draft} onClose={closeEditor} fullWidth maxWidth="md">
      <DialogTitle>
        {t(editing ? 'service:edit' : 'service:addIntervention')}
      </DialogTitle>
      <DialogContent dividers>
        {draft && <Stack spacing={2}>

          {error && <Alert severity="error">
            {t(error.includes(':') ? error : `service:${error}`)}
          </Alert>}

          <OwnerFields clientId={draft.clientId} vehicleId={draft.vehicleId} onChange={(clientId, vehicleId) => setDraft({ ...draft, clientId, vehicleId, appointmentId: '' })} />

          {!isInterventionApiEnabled && <><TextField select label={t('service:appointment')} value={draft.appointmentId} onChange={e => { const next = { ...draft, appointmentId: e.target.value }; const appointment = getAppointments().find(a => a.id === e.target.value); try { setDraft(!draft.pricing && appointment?.serviceId ? applyServicePricing(next, appointment.serviceId) : next); } catch { setError('storage'); } }}>
            <MenuItem value="">
              {t('service:none')}
            </MenuItem>
            {getAppointments().filter(a => a.clientId === draft.clientId && a.vehicleId === draft.vehicleId).map(a => <MenuItem key={a.id} value={a.id}>
              {a.date}
              {a.startTime} ·{' '}
              {appointmentServiceName(a, language)}
            </MenuItem>)}
          </TextField>

          <AddressFields label={t('service:address')} value={draft.addressDetails ?? emptyAddress(draft.address ?? '')} onChange={address => setDraft({ ...draft, address: address.formatted, addressDetails: address })} />

          <InterventionPricingFields value={draft} onChange={setDraft} onError={() => setError('storage')} />
          </>}

          {(['startDate', 'endDate', 'description', 'diagnosis', 'notes'] as const).filter(key => !isInterventionApiEnabled || key !== 'endDate').map(key => <TextField key={key} required={key === 'startDate' || key === 'description'} label={t(`service:${key}`)} type={key.endsWith('Date') ? 'date' : 'text'} slotProps={{ inputLabel: { shrink: true } }} multiline={!key.endsWith('Date')} value={draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value })} />)}

          {!isInterventionApiEnabled && <><TextField select label={t('service:status')} value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value as InterventionInput['status'] })}>
            {interventionStatuses.map(s => <MenuItem key={s} value={s}>
              {t(`service:${s}`)}
            </MenuItem>)}
          </TextField>

          <InterventionProducts value={draft} interventionId={editing} onChange={setDraft} onStockChanged={() => setRecords(getInterventions())} />

          <Typography variant="h6">
            {t('service:parts')}
          </Typography>

          {draft.parts.map((part, index) => !part.productId && <Stack key={part.id} spacing={1} direction={{ xs: 'column', sm: 'row' }}>
            {(['name', 'quantity', 'unitPrice'] as const).map(key => <TextField key={key} label={t(`service:${key}`)} type={key === 'name' ? 'text' : 'number'} slotProps={{ htmlInput: { min: 0, step: 'any' } }} value={Number.isNaN(part[key]) ? '' : part[key]} onChange={e => setDraft({ ...draft, parts: draft.parts.map((p, j) => j === index ? { ...p, [key]: key === 'name' ? e.target.value : e.target.value === '' ? NaN : Number(e.target.value) } : p) })} />)}
            <Button color="error" onClick={() => setDraft({ ...draft, parts: draft.parts.filter(p => p.id !== part.id) })}>
              {t('common:delete')}
            </Button>
          </Stack>)}

          <Button onClick={() => setDraft({ ...draft, parts: [...draft.parts, { id: crypto.randomUUID(), name: '', quantity: 1, unitPrice: 0 }] })}>
            {t('service:addPart')}
          </Button>
          </>}

          {!draft.pricing && (['laborHours', 'hourlyRate'] as const).map(key => <TextField key={key} label={t(`service:${key}`)} type="number" slotProps={{ htmlInput: { min: 0, step: 'any' } }} value={Number.isNaN(draft[key]) ? '' : draft[key]} onChange={e => setDraft({ ...draft, [key]: e.target.value === '' ? NaN : Number(e.target.value) })} />)}

          {totals(draft)}

        </Stack>}
      </DialogContent>
      <DialogActions>
        {routedInterventionId && <Button onClick={returnToBilling}>{t('service:returnToBilling')}</Button>}
        <Button onClick={closeEditor}>
          {t('common:cancel')}
        </Button>
        <Button disabled={busy} onClick={() => void saveDraft()}>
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
          {(['startDate', 'endDate', 'description', 'address', 'diagnosis', 'notes', 'status', 'createdAt', 'updatedAt'] as const).map(key => <Typography key={key} sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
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
          {detail.pricing && <Stack spacing={1}>
            <Typography>{t('settings:historicalService')}: {detail.pricing.serviceName}</Typography>
            <Typography>{t('settings:method')}: {t(`settings:${detail.pricing.method}`)}</Typography>
            <Typography>{t('settings:estimatedMinutes')}: {detail.pricing.estimatedMinutes}</Typography>
            <Typography>{t('settings:actualMinutes')}: {detail.actualMinutes ?? detail.laborHours * 60}</Typography>
            {detail.pricing.method === 'estimate' && detail.pricing.manualPriceCents === null && <Alert severity="info">{t('settings:estimateHint')}</Alert>}
          </Stack>}
          {isInterventionApiEnabled ? <ServerInterventionParts key={detail.id} interventionId={detail.id} laborCents={dollarLineCents(detail.laborHours, detail.hourlyRate)} /> : <CommercialLinks interventionId={detail.id} />}
          {!isInterventionApiEnabled && totals(detail)}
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
