import { useEffect, useState } from 'react';
import { Alert, Autocomplete, Box, Button, Checkbox, FormControlLabel, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { getClients } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { getAppointments, getInterventions } from '../service/service.storage';
import { getProducts } from '../products/product.storage';
import { stockFor } from '../inventory/inventory.service';
import ServiceAutocomplete from '../catalog/ServiceAutocomplete';
import { serviceName } from '../catalog/catalog.storage';
import { snapshotPricing, getSettings } from '../settings/settings.storage';

import MoneyField from '../settings/MoneyField';
import { formatCurrency } from '../../app/i18n/formatters';
import { documentTotals } from './commercial.math';
import { blankLine, draftFromSource } from './commercial.service';
import { lineKinds } from './commercial.types';
import type { DocumentDraft, CommercialLine } from './commercial.types';
import { draftSchema } from './commercial.schema';
import { focusFirstInvalidField } from '../../app/forms/fieldValidation';
const grid = { display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2,minmax(0,1fr))' }, gap: 2 };
export default function DocumentEditor({ initial, onSave }: { initial: DocumentDraft; onSave: (draft: DocumentDraft) => void }) {
  const { t, i18n } = useTranslation('commercial');

  const [draft, setDraft] = useState<DocumentDraft>(structuredClone(initial));

  const [submitted, setSubmitted] = useState(false);
  const [validationAttempt, setValidationAttempt] = useState(0);

  const clients = getClients(), vehicles = getVehicles().filter(v => v.clientId === draft.clientId), products = getProducts().filter(p => p.active);

  const change = <K extends keyof DocumentDraft>(key: K, value: DocumentDraft[K]) => setDraft({ ...draft, [key]: value });

  const setLine = (id: string, value: Partial<CommercialLine>) => change('lines', draft.lines.map(l => l.id === id ? { ...l, ...value } : l));

  const issues = draftSchema.safeParse(draft);

  const fieldError = (key: string) => submitted && !issues.success && issues.error.issues.some(i => i.path.join('.') === key);
  const fieldHelperText = (key: string) => fieldError(key) ? t('invalidField') : undefined;
  const hasUnmappedIssue = !issues.success && issues.error.issues.some(issue => {
    const issuePath = issue.path.join('.');
    return !['clientId', 'vehicleId', 'date', 'dueDate', 'mileage', 'actualMinutes'].includes(issuePath)
      && !/^lines\.\d+\.(type|description|quantity|unitPriceCents|discountCents)$/.test(issuePath)
      && issuePath !== 'lines';
  });
  const dueDateError = submitted && Boolean(draft.dueDate) && draft.dueDate < draft.date;
  useEffect(() => {
    if (validationAttempt > 0 && !issues.success) focusFirstInvalidField();
  }, [validationAttempt]);

  let total, calculationError = '';

  try {
    total = documentTotals(draft.lines, getSettings().taxes, draft.date);
  } catch (e) {
    calculationError = (e as Error).message;
  }

  return <Stack spacing={2}>

    <Box sx={grid}>

      <Autocomplete openText={t('open')} closeText={t('close')} clearText={t('clear')} noOptionsText={t('empty')} options={clients} value={clients.find(c => c.id === draft.clientId) ?? null} getOptionLabel={c => `${c.firstName} ${c.lastName}`} isOptionEqualToValue={(a, b) => a.id === b.id} onChange={(_, c) => setDraft({ ...draft, clientId: c?.id ?? '', vehicleId: '', appointmentId: '', interventionId: '' })} renderInput={p => <TextField {...p} required error={fieldError('clientId')} helperText={fieldError('clientId') ? t('required') : undefined} label={t('clientId')} />} />

      <Autocomplete openText={t('open')} closeText={t('close')} clearText={t('clear')} noOptionsText={t('empty')} options={vehicles} value={vehicles.find(v => v.id === draft.vehicleId) ?? null} getOptionLabel={v => `${v.year} ${v.make} ${v.model} · ${v.licensePlate}`} isOptionEqualToValue={(a, b) => a.id === b.id} onChange={(_, v) => setDraft({ ...draft, vehicleId: v?.id ?? '', appointmentId: '', interventionId: '' })} renderInput={p => <TextField {...p} required error={fieldError('vehicleId')} helperText={fieldError('vehicleId') ? t('required') : undefined} label={t('vehicleId')} />} />

      <TextField label={t('appointmentId')} select value={draft.appointmentId} onChange={e => change('appointmentId', e.target.value)}>

        <MenuItem value="">{t('none')}</MenuItem>{getAppointments().filter(a => a.clientId === draft.clientId && a.vehicleId === draft.vehicleId).map(a => <MenuItem key={a.id} value={a.id}>{a.date} {a.startTime} · {a.description}</MenuItem>)}

      </TextField>

      <TextField label={t('interventionId')} select value={draft.interventionId} onChange={e => change('interventionId', e.target.value)}>

        <MenuItem value="">{t('none')}</MenuItem>{getInterventions().filter(a => a.clientId === draft.clientId && a.vehicleId === draft.vehicleId).map(a => <MenuItem key={a.id} value={a.id}>{a.startDate} · {a.description}</MenuItem>)}

      </TextField>

      <TextField required label={t('date')} type="date" value={draft.date} error={fieldError('date')} helperText={fieldHelperText('date')} slotProps={{ inputLabel: { shrink: true } }} onChange={e => change('date', e.target.value)} />

      <TextField label={t('dueDate')} type="date" value={draft.dueDate} error={dueDateError || fieldError('dueDate')} helperText={dueDateError ? t('invalidField') : fieldHelperText('dueDate')} slotProps={{ inputLabel: { shrink: true } }} onChange={e => change('dueDate', e.target.value)} />

      <TextField label={t('mileage')} type="number" value={draft.mileage ?? ''} error={fieldError('mileage')} helperText={fieldHelperText('mileage')} onChange={e => change('mileage', e.target.value === '' ? null : Number(e.target.value))} />

      <TextField label={t('actualMinutes')} type="number" value={draft.actualMinutes} error={fieldError('actualMinutes')} helperText={fieldHelperText('actualMinutes')} onChange={e => change('actualMinutes', Number(e.target.value))} />
      {(['technician', 'problem', 'proposedWork', 'diagnosis', 'performedWork', 'recommendations', 'terms', 'internalNotes'] as const).map(key => <TextField key={key} label={t(key)} multiline value={draft[key]} onChange={e => change(key, e.target.value)} />)}

    </Box>
    {draft.interventionId && <Button onClick={() => {
      if (window.confirm(t('replaceLines'))) setDraft({ ...draft, ...draftFromSource('intervention', draft.interventionId) });
    }}>{t('loadIntervention')}</Button>}

    <Typography variant="h6">{t('lines')}</Typography>

    <Alert severity="info">{t('taxSelectionHint')}</Alert>
    {draft.lines.map((line, index) => <Stack key={line.id} spacing={2} sx={{ border: 1, borderColor: 'divider', borderRadius: 1, p: 2 }}>

      <Box sx={grid}>

        <TextField label={t('lineType')} select value={line.type} error={fieldError(`lines.${index}.type`)} helperText={fieldHelperText(`lines.${index}.type`)} onChange={e => setLine(line.id, { type: e.target.value as CommercialLine['type'] })}>{lineKinds.map(k => <MenuItem key={k} value={k}>{t(`lineKinds.${k}`)}</MenuItem>)}</TextField>

        <TextField label={t('description')} required value={line.description} error={fieldError(`lines.${index}.description`)} helperText={fieldError(`lines.${index}.description`) ? t('required') : undefined} onChange={e => setLine(line.id, { description: e.target.value })} />

        <TextField required label={t('quantity')} type="number" value={line.quantity} error={fieldError(`lines.${index}.quantity`)} helperText={fieldHelperText(`lines.${index}.quantity`)} onChange={e => setLine(line.id, { quantity: Number(e.target.value) })} />

        <TextField label={t('unit')} value={line.unit} onChange={e => setLine(line.id, { unit: e.target.value })} />

        <MoneyField key={`${line.id}-${line.productId}-${line.serviceId}`} label={t('unitPriceCents')} value={line.unitPriceCents} error={fieldError(`lines.${index}.unitPriceCents`)} helperText={fieldHelperText(`lines.${index}.unitPriceCents`)} onChange={v => setLine(line.id, { unitPriceCents: v ?? 0 })} />

        <MoneyField label={t('discountCents')} value={line.discountCents} error={fieldError(`lines.${index}.discountCents`)} helperText={fieldHelperText(`lines.${index}.discountCents`)} onChange={v => setLine(line.id, { discountCents: v ?? 0 })} />

      </Box>
      {['service', 'labor'].includes(line.type) && <ServiceAutocomplete required={false} serviceId={line.serviceId} onChange={s => {
        if (!s) return;

        const p = snapshotPricing(s.id);

        setLine(line.id, { serviceId: s.id, description: serviceName(s, i18n.resolvedLanguage ?? 'fr-CA'), quantity: p.method === 'hourly' ? p.estimatedMinutes / 60 : 1, unit: p.method === 'hourly' ? t('hours') : t('each'), unitPriceCents: p.method === 'fixed' ? p.fixedPriceCents : p.method === 'hourly' ? p.appliedHourlyRateCents : 0 });
      }} />}
      {['part', 'product'].includes(line.type) && <Autocomplete openText={t('open')} closeText={t('close')} clearText={t('clear')} noOptionsText={t('empty')} options={products} value={products.find(p => p.id === line.productId) ?? null} getOptionLabel={p => `${p.sku} · ${p.name}`} isOptionEqualToValue={(a, b) => a.id === b.id} onChange={(_, p) => {
        if (p) setLine(line.id, { productId: p.id, description: p.name, unit: p.unit, unitPriceCents: p.salePriceCents, costCents: stockFor(p.id).averageCostCents || p.purchasePriceCents });
      }} renderInput={p => <TextField {...p} label={t('product')} />} />}
      {line.productId && <Typography>{t('stock')}: {stockFor(line.productId).availableUnits / 1000} · {t('cost')}: {formatCurrency(line.costCents / 100)}</Typography>}

      <Stack direction="row">

        <FormControlLabel label={t('gst')} control={<Checkbox checked={line.gst} onChange={e => setLine(line.id, { gst: e.target.checked })} />} />

        <FormControlLabel label={t('qst')} control={<Checkbox checked={line.qst} onChange={e => setLine(line.id, { qst: e.target.checked })} />} />

      </Stack>

      <TextField label={t('taxReason')} value={line.taxReason} onChange={e => setLine(line.id, { taxReason: e.target.value })} />

      <Button color="error" onClick={() => change('lines', draft.lines.filter(l => l.id !== line.id))}>{t('removeLine')}</Button>

    </Stack>)}

    <Button aria-invalid={submitted && draft.lines.length === 0 ? 'true' : undefined} onClick={() => change('lines', [...draft.lines, blankLine()])}>{t('addLine')}</Button>
    {submitted && draft.lines.length === 0 && <Typography color="error" role="alert">{t('linesRequired')}</Typography>}
    {calculationError && <Alert severity="error">{t(`errors.${calculationError}`, { defaultValue: t('errors.invalidLine') })}</Alert>}
    {total && <Typography>{t('subtotal')}: {formatCurrency(total.subtotalCents / 100)} · {t('gst')}: {formatCurrency(total.gstCents / 100)} · {t('qst')}: {formatCurrency(total.qstCents / 100)} · {t('total')}: {formatCurrency(total.totalCents / 100)}</Typography>}
    {submitted && hasUnmappedIssue && <Alert severity="error">{t('errors.invalidDocument')}</Alert>}

    <Button variant="contained" onClick={() => {
      setSubmitted(true);
      setValidationAttempt(attempt => attempt + 1);

      if (issues.success && !calculationError) onSave(draft);
    }}>{t('save')}</Button>

  </Stack>;
}
