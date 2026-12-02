import { downloadDocumentPdf } from './commercial.pdf';
import { useEffect, useState } from 'react';
import { Alert, Autocomplete, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Pagination, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography, Snackbar } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useSearchParams } from 'react-router-dom';
import { formatCurrency } from '../../app/i18n/formatters';
import MoneyField from '../settings/MoneyField';
import { getInventory } from '../inventory/inventory.storage';
import { stockFor } from '../inventory/inventory.service';
import { commercialRepository, invoiceBalance } from './commercial.repository';
import { commercialService, blankDraft, draftFromSource } from './commercial.service';
import { statuses, paymentMethods, approvalMethods } from './commercial.types';
import type { CommercialDocument, DocumentDraft, DocumentKind } from './commercial.types';
import { totalsFor } from './commercial.math';
import DocumentEditor from './DocumentEditor';
import { workOrderStock, workOrderReservedUnits as reservationUnits, workOrderConsumedUnits as consumedUnits } from './commercial.stock';
import { printCommercialDocument, printPaymentReceipt, printCreditNote, creditNoteDocument, paymentReceiptDocument } from './commercial.print';
import { isInterventionApiEnabled } from '../interventions/intervention.repository';
import { focusFirstInvalidField } from '../../app/forms/fieldValidation';
import ServerBillingPage from './ServerBillingPage';
export default function CommercialPage({ kind }: { kind: DocumentKind | 'payments' }) {
  if (isInterventionApiEnabled && (kind === 'invoice' || kind === 'payments')) return <ServerBillingPage kind={kind} />;
  return <LocalCommercialPage kind={kind} />;
}

function LocalCommercialPage({ kind }: { kind: DocumentKind | 'payments' }) {
  const { t } = useTranslation('commercial');

  const [params] = useSearchParams();

  const [tick, refresh] = useState(0), [error, setError] = useState(''), [notice, setNotice] = useState(false);

  const [paymentFilter, setPaymentFilter] = useState('');

  const [snapshot, setSnapshot] = useState<CommercialDocument | null>(null);

  const [search, setSearch] = useState(''), [status, setStatus] = useState(''), [sort, setSort] = useState('newest'), [page, setPage] = useState(1);

  const [detailId, setDetailId] = useState(params.get('document') ?? '');

  const [draft, setDraft] = useState<DocumentDraft | null>(() => {
    const source = params.get('source'), id = params.get('sourceId');

    if (id && (source === 'appointment' || source === 'intervention')) {
      try {
        return draftFromSource(source, id);
      } catch {
        return null;
      }
    }

    return null;
  }), [editing, setEditing] = useState('');

  const [draftKind, setDraftKind] = useState<DocumentKind>(kind === 'payments' ? 'invoice' : kind);

  const [action, setAction] = useState(''), [name, setName] = useState(''), [comment, setComment] = useState(''), [proof, setProof] = useState(''), [method, setMethod] = useState('person');

  const [amount, setAmount] = useState<number | null>(0), [date, setDate] = useState(blankDraft().date), [reference, setReference] = useState(''), [actor, setActor] = useState(''), [paymentMethod, setPaymentMethod] = useState('cash');

  const [invoiceId, setInvoiceId] = useState(''), [paymentId, setPaymentId] = useState(''), [creditId, setCreditId] = useState('');

  const [language, setLanguage] = useState('fr-CA'), [location, setLocation] = useState('');

  const [progress, setProgress] = useState({ diagnosis: '', performedWork: '', actualMinutes: 0, recommendations: '', technician: '', internalNotes: '' });

  const [creditQuantities, setCreditQuantities] = useState<Record<string, number>>({});
  const [submittedAction, setSubmittedAction] = useState(false);

  const [confirmation, setConfirmation] = useState<{ label: string; run: () => void } | null>(null);

  const actionFieldErrors = {
    invoiceId: ['payment', 'refund'].includes(action) && !invoiceId,
    paymentId: action === 'refund' && !paymentId,
    amount: ['payment', 'refund'].includes(action) && (!Number.isSafeInteger(amount) || (amount ?? 0) <= 0),
    date: ['payment', 'refund'].includes(action) && !date,
    name: action === 'approve' && !name.trim(),
    comment: ['revise', 'credit', 'progress', 'refund'].includes(action) && !comment.trim(),
  };

  useEffect(() => {
    const update = () => refresh(n => n + 1);

    window.addEventListener('storage', update);

    window.addEventListener('commercial-change', update);

    return () => {
      window.removeEventListener('storage', update);

      window.removeEventListener('commercial-change', update);
    };
  }, []);

  useEffect(() => {
    if (submittedAction && Object.values(actionFieldErrors).some(Boolean)) focusFirstInvalidField();
  }, [submittedAction, action, invoiceId, paymentId, amount, date, name, comment]);

  void tick;

  let state;

  try {
    state = commercialRepository.read();
  } catch {
    return <Alert severity="error">{t('errors.commercialStorage')}</Alert>;
  }

  const detail = state.documents.find(d => d.id === detailId);
  const run = async (fn: () => unknown) => {
    try {
      await fn();

      setError('');

      setNotice(true);

      refresh(n => n + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'commercialStorage');
    }
  };

  const confirm = (label: string, fn: () => unknown) => setConfirmation({ label, run: () => run(fn) });

  const editable = (d: CommercialDocument) => d.kind === 'workOrder' ? !['completed', 'invoiced', 'cancelled'].includes(d.status) && !d.approvals.length : d.status === 'draft';

  const payStatus = (d: CommercialDocument) => {
    const b = invoiceBalance(state, d.id);

    return b.balanceCents <= 0 ? 'paid' : b.paidCents > 0 ? 'partiallyPaid' : d.dueDate && d.dueDate < blankDraft().date ? 'overdue' : 'unpaid';
  };

  const docs = state.documents.filter(d => (kind === 'payments' ? d.kind === 'invoice' : d.kind === kind) && (!params.get('clientId') || d.clientId === params.get('clientId')) && (!params.get('vehicleId') || d.vehicleId === params.get('vehicleId')) && (!params.get('appointmentId') || d.appointmentId === params.get('appointmentId')) && (!params.get('interventionId') || d.interventionId === params.get('interventionId')) && (!status || d.status === status || d.kind === 'invoice' && d.status === 'issued' && (payStatus(d) === status || status === 'overdue' && !!d.dueDate && d.dueDate < blankDraft().date && invoiceBalance(state, d.id).balanceCents > 0)) && `${d.number} ${d.customer.firstName} ${d.customer.lastName} ${d.vehicle.licensePlate}`.toLowerCase().includes(search.toLowerCase())).sort((a, b) => sort === 'number' ? a.number.localeCompare(b.number) : sort === 'oldest' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date));

  const payments = state.payments.filter(p => (!paymentFilter || p.method === paymentFilter) && docs.some(d => d.id === p.invoiceId) && (!search || `${p.reference} ${state.documents.find(d => d.id === p.invoiceId)?.number}`.toLowerCase().includes(search.toLowerCase()))).sort((a, b) => sort === 'oldest' ? a.date.localeCompare(b.date) : b.date.localeCompare(a.date));

  const openAction = (a: string) => {
    setAction(a);

    if (detail) {
      setProgress({ diagnosis: detail.diagnosis, performedWork: detail.performedWork, actualMinutes: detail.actualMinutes, recommendations: detail.recommendations, technician: detail.technician, internalNotes: detail.internalNotes });

      setCreditQuantities(Object.fromEntries(detail.lines.map(l => [l.id, l.quantity])));
    }

    setName('');

    setComment('');

    setProof('');

    setMethod('person');

    setAmount(0);

    setReference('');

    setActor('');

    setDate(blankDraft().date);

    setInvoiceId(detail?.id ?? '');

    setPaymentId('');

    setCreditId('');
  };

  return <Stack spacing={2}>

    <Typography variant="h5">{t(kind)}</Typography>
    {error && <Alert severity="error" onClose={() => setError('')}>{t(`errors.${error}`, { defaultValue: t('errors.operationFailed') })}</Alert>}

    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>

      <Button variant="contained" onClick={() => {
        if (kind === 'payments') openAction('payment'); else {
          setDraftKind(kind);

          setDraft(blankDraft());

          setEditing('');
        }
      }}>{t('create')}</Button>

      <TextField size="small" label={t('search')} value={search} onChange={e => {
        setSearch(e.target.value);

        setPage(1);
      }} />
      {kind !== 'payments' && <TextField size="small" select label={t('status')} value={status} sx={{ minWidth: 180 }} onChange={e => {
        setStatus(e.target.value);

        setPage(1);
      }}>

        <MenuItem value="">{t('all')}</MenuItem>{[...statuses[kind], ...(kind === 'invoice' ? ['paid', 'partiallyPaid', 'overdue', 'unpaid'] : [])].map(s => <MenuItem key={s} value={s}>{t(`statuses.${s}`)}</MenuItem>)}

      </TextField>}

      {kind === 'payments' && <TextField select size="small" label={t('method')} value={paymentFilter} sx={{ minWidth: 160 }} onChange={e => {
        setPaymentFilter(e.target.value);
        setPage(1);
      }}>
        <MenuItem value="">{t('all')}</MenuItem>{paymentMethods.map(m => <MenuItem key={m} value={m}>{t(`methods.${m}`)}</MenuItem>)}
      </TextField>}

      <TextField size="small" select label={t('sort')} value={sort} onChange={e => setSort(e.target.value)}>{['newest', 'oldest', 'number'].map(s => <MenuItem key={s} value={s}>{t(s)}</MenuItem>)}</TextField>

    </Stack>
    {kind === 'payments' ? <TableContainer>

      <Table>

        <TableHead>

          <TableRow>{['date', 'invoice', 'total', 'method', 'reference', 'actions'].map(s => <TableCell key={s}>{t(s)}</TableCell>)}</TableRow>

        </TableHead>

        <TableBody>{payments.slice((page - 1) * 10, page * 10).map(p => <TableRow key={p.id}>

          <TableCell>{p.date}</TableCell>

          <TableCell>

            <Button onClick={() => setDetailId(p.invoiceId)}>{state.documents.find(d => d.id === p.invoiceId)?.number}</Button>

          </TableCell>

          <TableCell>{formatCurrency(p.amountCents / 100)}</TableCell>

          <TableCell>{t(`methods.${p.method}`)}</TableCell>

          <TableCell>{p.reference}</TableCell>

          <TableCell>

            <Button onClick={() => run(() => printPaymentReceipt(p, state, language))}>{t('receipt')}</Button>

            <Button onClick={() => run(() => downloadDocumentPdf(paymentReceiptDocument(p, state, language), language, t('receipt')))}>{t('downloadPdf')}</Button>

          </TableCell>

        </TableRow>)}</TableBody>

      </Table>

    </TableContainer> :
      <TableContainer>

        <Table sx={{ minWidth: 650 }}>

          <TableHead>

            <TableRow>{['number', 'date', 'clientId', 'vehicleId', 'status', 'total', 'balance', 'actions'].map(s => <TableCell key={s}>{t(s)}</TableCell>)}</TableRow>

          </TableHead>

          <TableBody>{docs.slice((page - 1) * 10, page * 10).map(d => <TableRow key={d.id}>

            <TableCell>{d.number}</TableCell>

            <TableCell>{d.date}</TableCell>

            <TableCell>{d.customer.firstName} {d.customer.lastName}</TableCell>

            <TableCell>{d.vehicle.make} {d.vehicle.model}</TableCell>

            <TableCell>

              <Chip size="small" label={t(`statuses.${d.status}`)} />{d.kind === 'invoice' && d.status === 'issued' && <><Chip size="small" label={t(`statuses.${payStatus(d)}`)} />{d.dueDate && d.dueDate < blankDraft().date && invoiceBalance(state, d.id).balanceCents > 0 && payStatus(d) !== 'overdue' && <Chip size="small" color="warning" label={t('statuses.overdue')} />}</>}

            </TableCell>

            <TableCell>{formatCurrency(totalsFor(d).totalCents / 100)}</TableCell>

            <TableCell>{d.kind === 'invoice' ? formatCurrency(invoiceBalance(state, d.id).balanceCents / 100) : '—'}</TableCell>

            <TableCell>

              <Button onClick={() => setDetailId(d.id)}>{t('view')}</Button>

            </TableCell>

          </TableRow>)}</TableBody>

        </Table>

      </TableContainer>}

    <Pagination count={Math.max(1, Math.ceil((kind === 'payments' ? payments.length : docs.length) / 10))} page={page} onChange={(_, p) => setPage(p)} />

    <TextField select label={t('documentLanguage')} value={language} onChange={e => setLanguage(e.target.value)}>

      <MenuItem value="fr-CA">Français</MenuItem>

      <MenuItem value="en-CA">English</MenuItem>

    </TextField>

    <Dialog open={!!draft} fullWidth maxWidth="lg">

      <DialogTitle>{t(editing ? 'edit' : 'create')}</DialogTitle>

      <DialogContent>{error && <Alert severity="error">{t(`errors.${error}`, { defaultValue: t('errors.operationFailed') })}</Alert>}{draft && <DocumentEditor key={editing || 'new'} initial={draft} onSave={input => run(() => {
        commercialService.save(draftKind, input, editing || undefined);

        setDraft(null);
      })} />}</DialogContent>

      <DialogActions>

        <Button onClick={() => setDraft(null)}>{t('close')}</Button>

      </DialogActions>

    </Dialog>

    <Dialog open={!!detail} fullWidth maxWidth="lg" onClose={() => setDetailId('')}>

      <DialogTitle>{detail?.number}</DialogTitle>

      <DialogContent>{error && <Alert severity="error">{t(`errors.${error}`, { defaultValue: t('errors.operationFailed') })}</Alert>}{detail && <Stack spacing={2}>

        <Typography>{detail.customer.firstName} {detail.customer.lastName} · {detail.vehicle.make} {detail.vehicle.model} · {detail.vehicle.vin} · {detail.vehicle.licensePlate}</Typography>
        {detail.amendmentOf && <Typography>{t('amendmentOf')}: {state.documents.find(d => d.id === detail.amendmentOf)?.number}</Typography>}

        <Typography>{t('status')}: {t(`statuses.${detail.status}`)} · {t('revision')}: {detail.revision}</Typography>
        {(['problem', 'proposedWork', 'diagnosis', 'performedWork', 'actualMinutes', 'technician', 'mileage', 'recommendations', 'terms', 'internalNotes'] as const).map(k => <Typography key={k} sx={{ whiteSpace: 'pre-wrap' }}>{t(k)}: {detail[k]}</Typography>)}
        {detail.lines.map(l => <Box key={l.id} sx={{ borderBottom: 1, borderColor: 'divider', pb: 1 }}>

          <Typography>{l.description} · {l.quantity} {l.unit} × {formatCurrency(l.unitPriceCents / 100)}</Typography>
          {detail.kind === 'workOrder' && l.productId && <Stack spacing={1}>

            <Typography>{t('stock')}: {stockFor(l.productId).availableUnits / 1000} · {t('reserved')}: {reservationUnits(getInventory(), detail.id, l.id) / 1000} · {t('consumed')}: {consumedUnits(getInventory(), detail.id, l.id) / 1000} · {t('cost')}: {formatCurrency(l.costCents / 100)}</Typography>
            {detail.interventionId ? <Alert severity="info">{t('errors.useInterventionStock')}</Alert> : <><TextField select label={t('location')} value={location} onChange={e => setLocation(e.target.value)}>

              <MenuItem value="">{t('none')}</MenuItem>{getInventory().locations.filter(l => l.active).map(l => <MenuItem key={l.id} value={l.id}>{l.name}</MenuItem>)}

            </TextField><Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>{(['reserve', 'consume', 'release', 'return'] as const).map(a => <Button key={a} disabled={!location} onClick={() => confirm(t(a), () => workOrderStock(detail.id, l.id, a, location))}>{t(a)}</Button>)}</Stack></>}

          </Stack>}

        </Box>)}

        <Typography sx={{ fontWeight: 'bold' }}>{t('subtotal')}: {formatCurrency(totalsFor(detail).subtotalCents / 100)} · {t('gst')}: {formatCurrency(totalsFor(detail).gstCents / 100)} · {t('qst')}: {formatCurrency(totalsFor(detail).qstCents / 100)} · {t('total')}: {formatCurrency(totalsFor(detail).totalCents / 100)}</Typography>
        {detail.kind === 'invoice' && <Typography>{t('balance')}: {formatCurrency(invoiceBalance(state, detail.id).balanceCents / 100)}</Typography>}

        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
          {editable(detail) && <Button onClick={() => {
            setDraftKind(detail.kind);

            setEditing(detail.id);

            setDraft(detail);

            setDetailId('');
          }}>{t('edit')}</Button>}
          {detail.kind === 'workOrder' && <Button onClick={() => openAction('progress')}>{t('progress')}</Button>}

          <Button onClick={() => run(() => commercialService.duplicate(detail.id))}>{t('duplicate')}</Button>

          <Button onClick={() => run(() => printCommercialDocument(detail, language))}>{t('printPdf')}</Button>

          <Button onClick={() => run(() => downloadDocumentPdf(detail, language))}>{t('downloadPdf')}</Button>
          {detail.kind !== 'invoice' && <Button onClick={() => {
            setDraftKind(detail.kind);

            setEditing('');

            setDraft(commercialService.amendmentDraft(detail.id));

            setDetailId('');
          }}>{t('amend')}</Button>}
          {detail.kind !== 'invoice' && <Button onClick={() => openAction('revise')}>{t('revise')}</Button>}
          {detail.kind !== 'invoice' && <Button onClick={() => openAction('approve')}>{t('approve')}</Button>}
          {(detail.kind === 'estimate' && detail.status === 'approved' || detail.kind === 'workOrder' && detail.status === 'completed') && <Button onClick={() => confirm(t('convert'), () => {
            const d = commercialService.convert(detail.id);

            setDetailId(d.id);
          })}>{t('convert')}</Button>}
          {detail.kind === 'invoice' && detail.status === 'issued' && <><Button onClick={() => openAction('payment')}>{t('payment')}</Button><Button onClick={() => openAction('credit')}>{t('credit')}</Button></>}
          {detail.kind === 'invoice' && <Button onClick={() => openAction('refund')}>{t('refund')}</Button>}

        </Stack>

        <TextField select label={t('changeStatus')} value="" onChange={e => {
          const next = e.target.value;

          confirm(t(`statuses.${next}`), () => commercialService.transition(detail.id, next));
        }}>

          <MenuItem value="">{t('select')}</MenuItem>{statuses[detail.kind].filter(s => s !== detail.status && !['approved', 'invoiced', 'credited'].includes(s)).map(s => <MenuItem key={s} value={s}>{t(`statuses.${s}`)}</MenuItem>)}

        </TextField>

        <Typography variant="h6">{t('approvals')}</Typography>{detail.approvals.map(a => <Typography key={a.id}>{a.timestamp} · {a.name} · {t(`approvalMethods.${a.method}`)} · {t('revision')} {a.revision} · {a.comment} · {a.proof}</Typography>)}

        <Typography variant="h6">{t('versions')}</Typography>{detail.revisions.map((r, i) => <Button key={i} onClick={() => setSnapshot(r.snapshot)}>{t('revision')} {r.revision} · {r.timestamp} · {r.reason}</Button>)}{detail.approvals.map(a => <Button key={`snapshot-${a.id}`} onClick={() => setSnapshot(a.snapshot)}>{t('approvedVersion')} {a.revision}</Button>)}

        <Typography variant="h6">{t('audit')}</Typography>{state.audit.filter(a => a.documentId === detail.id).map(a => <Typography key={a.id}>{a.timestamp} · {t(`auditActions.${a.action}`, { defaultValue: a.action })} · {a.detail}</Typography>)}
        {detail.kind === 'invoice' && <><Typography variant="h6">{t('payments')}</Typography>{state.payments.filter(p => p.invoiceId === detail.id).map(p => <Typography key={p.id}>{p.date} · {formatCurrency(p.amountCents / 100)} · {t(`methods.${p.method}`)} · {p.reference}</Typography>)}{state.creditNotes.filter(c => c.invoiceId === detail.id).map(c => <Button key={c.id} onClick={() => run(() => printCreditNote(c, detail, language))}>{c.number} · {formatCurrency(c.totalCents / 100)} · {c.reason}</Button>)}{state.creditNotes.filter(c => c.invoiceId === detail.id).map(c => <Button key={`pdf-${c.id}`} onClick={() => run(() => downloadDocumentPdf(creditNoteDocument(c, detail), language, t('creditNote')))}>{t('downloadPdf')} · {c.number}</Button>)}{state.refunds.filter(r => state.payments.some(p => p.id === r.paymentId && p.invoiceId === detail.id)).map(r => <Typography key={r.id}>{t('refund')}: {r.date} · {formatCurrency(r.amountCents / 100)} · {r.reason}</Typography>)}</>}

      </Stack>}</DialogContent>

      <DialogActions>

        <Button onClick={() => setDetailId('')}>{t('close')}</Button>

      </DialogActions>

    </Dialog>

    <Dialog open={!!action} fullWidth maxWidth="sm" onClose={() => { setAction(''); setSubmittedAction(false); }}>

      <DialogTitle>{t(action)}</DialogTitle>

      <DialogContent>
        {error && <Alert severity="error">{t(`errors.${error}`, { defaultValue: t('errors.operationFailed') })}</Alert>}

        <Stack spacing={2} sx={{ pt: 1 }}>
          {action === 'approve' && <><Alert severity="info">{t('approvalHint')}</Alert><TextField required label={t('approver')} error={submittedAction && actionFieldErrors.name} helperText={submittedAction && actionFieldErrors.name ? t('validation:required') : undefined} value={name} onChange={e => setName(e.target.value)} /><TextField select label={t('method')} value={method} onChange={e => setMethod(e.target.value)}>{approvalMethods.map(m => <MenuItem key={m} value={m}>{t(`approvalMethods.${m}`)}</MenuItem>)}</TextField><TextField label={t('proof')} value={proof} onChange={e => setProof(e.target.value)} /></>}
          {['payment', 'refund'].includes(action) && <>
            <Autocomplete openText={t('open')} closeText={t('close')} clearText={t('clear')} noOptionsText={t('empty')} options={state.documents.filter(d => d.kind === 'invoice' && d.status !== 'draft')} value={state.documents.find(d => d.id === invoiceId) ?? null} getOptionLabel={d => d.number} onChange={(_, d) => {
              setInvoiceId(d?.id ?? '');

              setPaymentId('');

              setCreditId('');
            }} renderInput={p => <TextField {...p} required error={submittedAction && actionFieldErrors.invoiceId} helperText={submittedAction && actionFieldErrors.invoiceId ? t('validation:required') : undefined} label={t('invoice')} />} />
            {action === 'refund' && <><TextField required select error={submittedAction && actionFieldErrors.paymentId} helperText={submittedAction && actionFieldErrors.paymentId ? t('validation:required') : undefined} label={t('originalPayment')} value={paymentId} onChange={e => setPaymentId(e.target.value)}>{state.payments.filter(p => p.invoiceId === invoiceId).map(p => <MenuItem key={p.id} value={p.id}>{p.date} · {formatCurrency(p.amountCents / 100)} · {p.reference}</MenuItem>)}</TextField><TextField select label={t('credit')} value={creditId} onChange={e => setCreditId(e.target.value)}>{state.creditNotes.filter(c => c.invoiceId === invoiceId).map(c => <MenuItem key={c.id} value={c.id}>{c.number}</MenuItem>)}</TextField></>}
            <MoneyField required error={submittedAction && actionFieldErrors.amount} helperText={submittedAction && actionFieldErrors.amount ? t('validation:amount') : undefined} label={t('amount')} value={amount} onChange={setAmount} /><TextField required error={submittedAction && actionFieldErrors.date} helperText={submittedAction && actionFieldErrors.date ? t('validation:required') : undefined} type="date" label={t('date')} slotProps={{ inputLabel: { shrink: true } }} value={date} onChange={e => setDate(e.target.value)} /><TextField select label={t('method')} value={paymentMethod} onChange={e => setPaymentMethod(e.target.value)}>{paymentMethods.map(m => <MenuItem key={m} value={m}>{t(`methods.${m}`)}</MenuItem>)}</TextField><TextField label={t('reference')} value={reference} onChange={e => setReference(e.target.value)} /><TextField label={t('actor')} value={actor} onChange={e => setActor(e.target.value)} />
          </>}
          {action === 'credit' && <><Alert severity="info">{t('fullCreditHint')}</Alert>{detail?.lines.map(l => <TextField key={l.id} label={l.description} type="number" value={creditQuantities[l.id] ?? 0} onChange={e => setCreditQuantities({ ...creditQuantities, [l.id]: Number(e.target.value) })} />)}</>}
          {action === 'progress' && (['diagnosis', 'performedWork', 'actualMinutes', 'recommendations', 'technician', 'internalNotes'] as const).map(k => <TextField key={k} label={t(k)} type={k === 'actualMinutes' ? 'number' : 'text'} multiline={k !== 'actualMinutes'} value={progress[k]} onChange={e => setProgress({ ...progress, [k]: k === 'actualMinutes' ? Number(e.target.value) : e.target.value })} />)}

          <TextField label={t('commentReason')} required={action !== 'payment' && action !== 'approve'} error={submittedAction && actionFieldErrors.comment} helperText={submittedAction && actionFieldErrors.comment ? t('validation:required') : undefined} value={comment} onChange={e => setComment(e.target.value)} />

        </Stack>

      </DialogContent>

      <DialogActions>

        <Button onClick={() => setAction('')}>{t('close')}</Button>

        <Button onClick={() => {
          setSubmittedAction(true);
          if (Object.values(actionFieldErrors).some(Boolean)) return;
          confirm(t(action), () => {
          if (action === 'approve' && detail) commercialService.approve(detail.id, { name, method: method as typeof approvalMethods[number], comment, proof }); else if (action === 'revise' && detail) commercialService.revise(detail.id, comment); else if (action === 'credit' && detail) commercialService.credit(detail.id, detail.lines.filter(l => (creditQuantities[l.id] ?? 0) > 0).map(l => ({ ...l, quantity: creditQuantities[l.id] })), comment); else if (action === 'progress' && detail) commercialService.updateProgress(detail.id, progress); else if (action === 'payment') commercialService.recordPayment({ invoiceId, date, amountCents: amount ?? 0, method: paymentMethod as typeof paymentMethods[number], reference, notes: comment, actor }); else if (action === 'refund') commercialService.refund({ paymentId, creditNoteId: creditId, date, amountCents: amount ?? 0, method: paymentMethod as typeof paymentMethods[number], reference, notes: comment, actor, reason: comment });

          setAction('');
          setSubmittedAction(false);
          });
        }}>{t('confirm')}</Button>

      </DialogActions>

    </Dialog>

    <Dialog open={!!confirmation} onClose={() => setConfirmation(null)}>

      <DialogTitle>{t('confirmAction')}</DialogTitle>

      <DialogContent>{confirmation?.label}</DialogContent>

      <DialogActions>

        <Button onClick={() => setConfirmation(null)}>{t('close')}</Button>

        <Button onClick={() => {
          confirmation?.run();

          setConfirmation(null);
        }}>{t('confirm')}</Button>

      </DialogActions>

    </Dialog>

    <Dialog open={!!snapshot} fullWidth maxWidth="md" onClose={() => setSnapshot(null)}>
      <DialogTitle>{snapshot?.number} · {t('revision')} {snapshot?.revision}</DialogTitle>
      <DialogContent>{snapshot && <Stack spacing={1}>
        <Typography>{snapshot.problem}</Typography>
        <Typography>{snapshot.proposedWork}</Typography>{snapshot.lines.map(l => <Typography key={l.id}>{l.description} · {l.quantity} × {formatCurrency(l.unitPriceCents / 100)}</Typography>)}
        <Typography>{t('total')}: {formatCurrency(totalsFor(snapshot).totalCents / 100)}</Typography>
        <Button onClick={() => run(() => downloadDocumentPdf(snapshot, language))}>{t('downloadPdf')}</Button>
      </Stack>}</DialogContent>
      <DialogActions>
        <Button onClick={() => setSnapshot(null)}>{t('close')}</Button>
      </DialogActions>
    </Dialog>

    <Snackbar open={notice} autoHideDuration={3000} onClose={() => setNotice(false)} message={t('saved')} />

  </Stack>;
}
