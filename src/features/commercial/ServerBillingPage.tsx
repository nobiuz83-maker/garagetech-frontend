import { useEffect, useState } from 'react';
import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getErrorKey } from '../../app/i18n/errors';
import { ApiError } from '../../app/api/httpClient';
import { completeWorkflowOperation, prepareWorkflowOperation } from '../../app/api/pendingWorkflowOperation';
import { formatCurrency } from '../../app/i18n/formatters';
import { getClients } from '../clients/client.storage';
import { refreshClientVehicleSnapshot } from '../clients/client.repository';
import { loadApiInterventions } from '../interventions/intervention.repository';
import type { ApiIntervention } from '../interventions/intervention.repository';
import MoneyField from '../settings/MoneyField';
import { loadCompanySettings } from '../settings/companySettings.repository';
import { getVehicles } from '../vehicles/vehicle.storage';
import { getServerInvoice, issueServerInvoice, listServerInvoices, previewServerInvoice, recordServerPayment } from './billing.repository';
import type { IssueInvoiceInput, ServerInvoice, ServerInvoiceDetail, ServerInvoicePreview } from './billing.repository';
import { buildServerInvoicePdf, downloadServerInvoicePdf } from './commercial.pdf';
import { paymentMethods } from './commercial.types';
import { focusFirstInvalidField, mapApiValidationErrors } from '../../app/forms/fieldValidation';

export default function ServerBillingPage({ kind }: { kind: 'invoice' | 'payments' }) {
  const { t, i18n } = useTranslation('commercial');
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const returningInterventionId = searchParams.get('interventionId');
  const [interventions, setInterventions] = useState<ApiIntervention[]>([]);
  const [invoices, setInvoices] = useState<ServerInvoice[]>([]);
  const [interventionId, setInterventionId] = useState('');
  const [detail, setDetail] = useState<ServerInvoiceDetail | null>(null);
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<string>('cash');
  const [paymentTerms, setPaymentTerms] = useState('');
  const [documentLanguage, setDocumentLanguage] = useState<'fr-CA' | 'en-CA'>(i18n.resolvedLanguage?.startsWith('en') ? 'en-CA' : 'fr-CA');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<{ invoice: ServerInvoicePreview; input: Omit<IssueInvoiceInput, 'id' | 'previewHash'> } | null>(null);
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [previewDifference, setPreviewDifference] = useState<string | null>(null);

  useEffect(() => {
    if (Object.keys(fieldErrors).length) focusFirstInvalidField();
  }, [fieldErrors]);

  useEffect(() => () => { if (pdfUrl) URL.revokeObjectURL(pdfUrl); }, [pdfUrl]);

  useEffect(() => {
    let active = true;
    Promise.all([loadApiInterventions(), listServerInvoices(), loadCompanySettings()]).then(([loadedInterventions, loadedInvoices, company]) => {
      if (active) {
        setInterventions(loadedInterventions);
        setInvoices(loadedInvoices);
        setDocumentLanguage(company.defaultLanguage);
        if (returningInterventionId) {
          if (loadedInterventions.some(intervention => intervention.id === returningInterventionId)) {
            setInterventionId(returningInterventionId);
          } else {
            setError('commercial:interventionUnavailable');
          }
        }
      }
    }).catch((cause: unknown) => { if (active) setError(getErrorKey(cause, 'api:requestFailed')); });
    return () => { active = false; };
  }, [returningInterventionId]);

  useEffect(() => {
    if (!returningInterventionId) return;
    const resetTimeout = window.setTimeout(() => {
      setInterventionId('');
      setPreview(null);
      setPreviewDifference(null);
      setPdfUrl(currentPdfUrl => {
        if (currentPdfUrl) URL.revokeObjectURL(currentPdfUrl);
        return null;
      });
    }, 0);
    return () => window.clearTimeout(resetTimeout);
  }, [returningInterventionId]);

  async function run(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError('');
    try { await operation(); } catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      const validationCode = cause instanceof ApiError ? Object.values(cause.validationErrors).flat()[0] : undefined;
      const serverFieldErrors = mapApiValidationErrors(cause,
        ['interventionId', 'paymentTerms', 'amount', 'method'],
        { intervention_id: 'interventionId', payment_terms: 'paymentTerms', amount_cents: 'amount', payment_method: 'method' });
      if (Object.keys(serverFieldErrors).length) setFieldErrors(serverFieldErrors);
      const validationMessages: Record<string, string> = {
        SELLER_ADDRESS_REQUIRED: 'commercial:missingSellerAddress',
        PAYMENT_TERMS_REQUIRED: 'commercial:missingPaymentTerms',
        GST_NUMBER_REQUIRED: 'commercial:missingGstNumber',
        QST_NUMBER_REQUIRED: 'commercial:missingQstNumber',
      };
      setError(Object.keys(serverFieldErrors).length ? '' : validationCode && validationMessages[validationCode] ? validationMessages[validationCode]
        : ['pendingOperation', 'missingTaxNumber', 'missingPaymentTerms', 'missingSellerAddress', 'missingGstNumber', 'missingQstNumber'].includes(message) ? `commercial:${message}`
          : getErrorKey(cause, 'api:requestFailed'));
    }
    finally { setBusy(false); }
  }

  async function buildInvoiceInput(): Promise<Omit<IssueInvoiceInput, 'id' | 'previewHash'>> {
    const [latestInterventions, , company] = await Promise.all([loadApiInterventions(), refreshClientVehicleSnapshot(), loadCompanySettings()]);
    const intervention = latestInterventions.find(record => record.id === interventionId);
    const client = getClients().find(record => record.id === intervention?.clientId);
    const vehicle = getVehicles().find(record => record.id === intervention?.vehicleId && record.clientId === intervention?.clientId);
    if (!intervention || !client || !vehicle) throw new Error('Missing invoice associations.');
    const date = new Date().toLocaleDateString('en-CA');
    const taxesEffective = !company.taxEffectiveDate || date >= company.taxEffectiveDate;
    const gstRate = taxesEffective && company.gstRegistered ? company.gstRate : 0;
    const qstRate = taxesEffective && company.qstRegistered ? company.qstRate : 0;
    const payload = { interventionId, gstRate, qstRate,
      sellerName: company.tradeName, customerName: `${client.firstName} ${client.lastName}`.trim(),
      vehicleDescription: `${vehicle.year} ${vehicle.make} ${vehicle.model}`,
      details: {
        sellerLegalName: company.legalName,
        sellerAddress: company.street && company.city ? [company.street, company.city, company.province, company.postalCode, company.country].filter(Boolean).join(', ') : null,
        sellerPhone: company.phone, sellerEmail: company.email,
        gstNumber: gstRate ? company.gstNumber : null, qstNumber: qstRate ? company.qstNumber : null,
        customerAddress: client.address?.formatted || null, customerPhone: client.phone || null, customerEmail: client.email || null,
        vehicleVin: vehicle.vin || null, vehiclePlate: vehicle.licensePlate || null,
        paymentTerms: paymentTerms.trim() || company.defaultPaymentTerms,
      },
    };
    return payload;
  }

  async function showPdf(invoice: ServerInvoiceDetail | ServerInvoicePreview): Promise<void> {
    const pdf = await buildServerInvoicePdf(invoice, documentLanguage);
    setPdfUrl(URL.createObjectURL(pdf.output('blob')));
  }

  async function previewInvoice(): Promise<void> {
    const input = await buildInvoiceInput();
    const invoice = await previewServerInvoice(input);
    await showPdf(invoice);
    setPreview({ invoice, input });
    setPreviewDifference(null);
  }

  function describePreviewChanges(nextInvoice: ServerInvoicePreview, nextInput: Omit<IssueInvoiceInput, 'id' | 'previewHash'>): string {
    if (!preview) return '';
    const changedFields: Array<[boolean, string]> = [
      [preview.input.sellerName !== nextInput.sellerName ||
        preview.invoice.snapshot.document.sellerName !== nextInvoice.snapshot.document.sellerName ||
        JSON.stringify(preview.invoice.snapshot.document.details) !== JSON.stringify(nextInvoice.snapshot.document.details) ||
        JSON.stringify([preview.input.details.sellerLegalName, preview.input.details.sellerAddress, preview.input.details.sellerPhone, preview.input.details.sellerEmail]) !==
        JSON.stringify([nextInput.details.sellerLegalName, nextInput.details.sellerAddress, nextInput.details.sellerPhone, nextInput.details.sellerEmail]), t('pdf.seller')],
      [preview.input.customerName !== nextInput.customerName ||
        JSON.stringify([preview.input.details.customerAddress, preview.input.details.customerPhone, preview.input.details.customerEmail]) !==
        JSON.stringify([nextInput.details.customerAddress, nextInput.details.customerPhone, nextInput.details.customerEmail]), t('pdf.customer')],
      [preview.input.vehicleDescription !== nextInput.vehicleDescription ||
        preview.input.details.vehicleVin !== nextInput.details.vehicleVin || preview.input.details.vehiclePlate !== nextInput.details.vehiclePlate, t('pdf.vehicle')],
      [preview.input.details.paymentTerms !== nextInput.details.paymentTerms, t('pdf.paymentTerms')],
      [JSON.stringify(preview.invoice.snapshot.document.intervention) !== JSON.stringify(nextInvoice.snapshot.document.intervention), t('lineKinds.labor')],
      [JSON.stringify(preview.invoice.snapshot.document.parts) !== JSON.stringify(nextInvoice.snapshot.document.parts), t('lines')],
      [preview.input.gstRate !== nextInput.gstRate || preview.input.qstRate !== nextInput.qstRate, t('taxes')],
    ];
    const changedLabels = changedFields.filter(([changed]) => changed).map(([, label]) => label);
    const amounts = `${t('subtotal')}: ${formatCurrency(preview.invoice.subtotalCents / 100)} → ${formatCurrency(nextInvoice.subtotalCents / 100)} · ${t('total')}: ${formatCurrency(preview.invoice.totalCents / 100)} → ${formatCurrency(nextInvoice.totalCents / 100)}`;
    return `${changedLabels.join(', ')}. ${amounts}`;
  }

  async function requestIssueConfirmation(): Promise<void> {
    if (!preview) return;
    const input = await buildInvoiceInput();
    if (!input.details.paymentTerms) throw new Error('missingPaymentTerms');
    if (!input.details.sellerAddress) throw new Error('missingSellerAddress');
    if (input.gstRate && !input.details.gstNumber) throw new Error('missingGstNumber');
    if (input.qstRate && !input.details.qstNumber) throw new Error('missingQstNumber');
    const invoice = await previewServerInvoice(input);
    if (invoice.previewHash !== preview.invoice.previewHash) {
      setPreviewDifference(describePreviewChanges(invoice, input));
      await showPdf(invoice);
      setPreview({ invoice, input });
      return;
    }
    setConfirmationOpen(true);
  }

  async function issueInvoice() {
    if (!preview) return;
    if (!preview.input.details.paymentTerms) throw new Error('missingPaymentTerms');
    const payload = { ...preview.input, previewHash: preview.invoice.previewHash };
    const identity = JSON.stringify(payload);
    const pending = await prepareWorkflowOperation('invoice', identity);
    let writeSucceeded = false;
    try {
      await issueServerInvoice({ ...payload, id: pending.id }, pending.key);
      writeSucceeded = true;
      const issuedInvoice = await getServerInvoice(pending.id);
      setDetail(issuedInvoice);
      setInvoices(await listServerInvoices());
      completeWorkflowOperation('invoice');
      setConfirmationOpen(false);
      setPreview(null);
      await showPdf(issuedInvoice);
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 409) {
        completeWorkflowOperation('invoice');
        setConfirmationOpen(false);
        const input = await buildInvoiceInput();
        const invoice = await previewServerInvoice(input);
        setPreviewDifference(describePreviewChanges(invoice, input));
        await showPdf(invoice);
        setPreview({ invoice, input });
        return;
      }
      if (!writeSucceeded && cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) completeWorkflowOperation('invoice');
      throw cause;
    }
  }

  async function viewIssuedInvoice(): Promise<void> {
    if (!detail) return;
    setPreview(null);
    await showPdf(await getServerInvoice(detail.id));
  }

  function printInvoice(): void {
    if (!pdfUrl) return;
    const printWindow = window.open(pdfUrl, '_blank');
    printWindow?.addEventListener('load', () => printWindow.print(), { once: true });
  }

  const previewDetails = preview?.invoice.snapshot.document.details;
  const previewWarnings = preview ? [
    !previewDetails?.sellerAddress ? t('missingSellerAddress') : null,
    !previewDetails?.paymentTerms ? t('missingPaymentTerms') : null,
    preview.invoice.snapshot.gstRate && !previewDetails?.gstNumber ? t('missingGstNumber') : null,
    preview.invoice.snapshot.qstRate && !previewDetails?.qstNumber ? t('missingQstNumber') : null,
  ].filter(Boolean) : [];

  async function printIssuedInvoice(): Promise<void> {
    if (!detail) return;
    const printWindow = window.open('', '_blank');
    if (!printWindow) throw new Error('Unable to open the invoice print window.');
    const invoice = await getServerInvoice(detail.id);
    const pdf = await buildServerInvoicePdf(invoice, documentLanguage);
    const printUrl = URL.createObjectURL(pdf.output('blob'));
    printWindow.addEventListener('load', () => { printWindow.print(); setTimeout(() => URL.revokeObjectURL(printUrl), 60_000); }, { once: true });
    printWindow.location.href = printUrl;
  }

  async function recordPayment() {
    if (!detail || !amount || !Number.isSafeInteger(amount) || amount < 1) throw new Error('Invalid payment amount.');
    const identity = JSON.stringify({ invoiceId: detail.id, amount, method });
    const pending = await prepareWorkflowOperation('payment', identity);
    let writeSucceeded = false;
    try {
      await recordServerPayment(detail.id, pending.id, amount, method, pending.key);
      writeSucceeded = true;
      setDetail(await getServerInvoice(detail.id));
      setAmount(null);
      completeWorkflowOperation('payment');
    } catch (cause) {
      if (!writeSucceeded && cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) completeWorkflowOperation('payment');
      throw cause;
    }
  }

  return <Stack spacing={2}>
    <Typography variant="h5">{t(kind)}</Typography>
    <Alert severity="info">{t('serverSource')}</Alert>
    {error && <Alert severity="error">{t(error)}</Alert>}
    <TextField select label={t('documentLanguage')} value={documentLanguage} onChange={event => setDocumentLanguage(event.target.value as 'fr-CA' | 'en-CA')} sx={{ maxWidth: 260 }}>
      <MenuItem value="fr-CA">Français</MenuItem><MenuItem value="en-CA">English</MenuItem>
    </TextField>
    {kind === 'invoice' && <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'stretch' } }}>
      <TextField required select label={t('interventionId')} value={interventionId} error={Boolean(fieldErrors.interventionId)} helperText={fieldErrors.interventionId ? t(fieldErrors.interventionId) : undefined} onChange={event => { setInterventionId(event.target.value); setFieldErrors(previousErrors => Object.fromEntries(Object.entries(previousErrors).filter(([fieldName]) => fieldName !== 'interventionId'))); }} sx={{ width: { xs: '100%', md: 'auto' }, flex: { md: 1 }, minWidth: 0 }}>
        {interventions.map(intervention => <MenuItem key={intervention.id} value={intervention.id}>{intervention.startDate} · {intervention.description}</MenuItem>)}
      </TextField>
      <TextField label={t('terms')} value={paymentTerms} error={Boolean(fieldErrors.paymentTerms)} helperText={fieldErrors.paymentTerms ? t(fieldErrors.paymentTerms) : undefined} onChange={event => { setPaymentTerms(event.target.value); setFieldErrors(previousErrors => Object.fromEntries(Object.entries(previousErrors).filter(([fieldName]) => fieldName !== 'paymentTerms'))); }} sx={{ width: { xs: '100%', md: 'auto' }, flex: { md: 1 }, minWidth: 0 }} />
      <Button variant="contained" disabled={busy || !interventionId} onClick={() => void run(previewInvoice)} sx={{ whiteSpace: 'nowrap', flexShrink: 0, px: 2 }}>{t('preview')}</Button>
      <Button variant="outlined" disabled={busy || !interventionId} onClick={() => void run(previewInvoice)} sx={{ whiteSpace: 'nowrap', flexShrink: 0, px: 2 }}>{t('issue')}</Button>
    </Stack>}
    <TextField select label={t('invoice')} value={detail?.id ?? ''} onChange={event => void run(async () => setDetail(await getServerInvoice(event.target.value)))}>
      {invoices.map(invoice => <MenuItem key={invoice.id} value={invoice.id}>{invoice.number} · {invoice.snapshot.document.customerName} · {formatCurrency(invoice.totalCents / 100)}</MenuItem>)}
    </TextField>
    {detail && <Stack spacing={1}>
      <Typography>{t('number')}: {detail.number} · {detail.snapshot.document.customerName} · {detail.snapshot.document.vehicleDescription}</Typography>
      {detail.snapshot.document.parts?.map(part => <Typography key={part.id}>{part.sku} · {i18n.resolvedLanguage?.startsWith('en') ? part.nameEn || part.nameFr : part.nameFr} · {part.quantityUnits / 1000} × {formatCurrency(part.unitPriceCents / 100)} = {formatCurrency(part.totalCents / 100)}</Typography>)}
      <Typography>{t('subtotal')}: {formatCurrency(detail.subtotalCents / 100)} · {t('gst')}: {formatCurrency(detail.gstCents / 100)} · {t('qst')}: {formatCurrency(detail.qstCents / 100)}</Typography>
      <Typography>{t('total')}: {formatCurrency(detail.totalCents / 100)} · {t('balance')}: {formatCurrency(detail.balanceCents / 100)}</Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
        <Button disabled={busy} onClick={() => void run(viewIssuedInvoice)}>{t('viewInvoice')}</Button>
        <Button disabled={busy} onClick={() => void run(printIssuedInvoice)}>{t('printInvoice')}</Button>
        <Button disabled={busy} onClick={() => void run(async () => downloadServerInvoicePdf(await getServerInvoice(detail.id), documentLanguage))}>{t('downloadPdf')}</Button>
      </Stack>
      {detail.payments.map(payment => <Typography key={payment.id}>{payment.paidAt} · {formatCurrency(payment.amountCents / 100)} · {t(`methods.${payment.method}`)}</Typography>)}
      {detail.balanceCents > 0 && <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <MoneyField key={`${detail.id}-${detail.paidCents}`} required label={t('total')} value={amount} error={Boolean(fieldErrors.amount)} helperText={fieldErrors.amount ? t(fieldErrors.amount) : undefined} onChange={nextAmount => { setAmount(nextAmount); if (nextAmount && nextAmount > 0) setFieldErrors(previousErrors => Object.fromEntries(Object.entries(previousErrors).filter(([fieldName]) => fieldName !== 'amount'))); }} />
        <TextField required select label={t('method')} value={method} error={Boolean(fieldErrors.method)} helperText={fieldErrors.method ? t(fieldErrors.method) : undefined} onChange={event => { setMethod(event.target.value); setFieldErrors(previousErrors => Object.fromEntries(Object.entries(previousErrors).filter(([fieldName]) => fieldName !== 'method'))); }}>{paymentMethods.map(paymentMethod => <MenuItem key={paymentMethod} value={paymentMethod}>{t(`methods.${paymentMethod}`)}</MenuItem>)}</TextField>
        <Button disabled={busy} onClick={() => { if (amount === null || !Number.isSafeInteger(amount) || amount <= 0) { setFieldErrors(previousErrors => ({ ...previousErrors, amount: 'validation:required' })); return; } void run(recordPayment); }}>{t('payment')}</Button>
      </Stack>}
    </Stack>}
    <Dialog open={pdfUrl !== null} onClose={() => { setPdfUrl(null); setPreview(null); setPreviewDifference(null); }} fullWidth maxWidth="lg">
      <DialogTitle>{preview ? t('pdf.draftTitle') : t('viewInvoice')}</DialogTitle>
      <DialogContent>
        {preview && <Alert severity="warning">{t('pdf.draftTitle')} — {t('pdf.notIssued')}</Alert>}
        {previewWarnings.map(warning => <Alert key={warning} severity="info">{warning}</Alert>)}
        {previewDifference && <Alert severity="warning">{t('previewChanged')} {previewDifference}</Alert>}
        {pdfUrl && <iframe title={preview ? t('pdf.draftTitle') : t('viewInvoice')} src={pdfUrl} style={{ width: '100%', height: '70vh', border: 0 }} />}
      </DialogContent>
      <DialogActions>
        <Button onClick={() => { setPdfUrl(null); setPreview(null); setPreviewDifference(null); }}>{t('close')}</Button>
        {preview ? <>
          <Button onClick={() => {
            setPdfUrl(null);
            navigate(`/interventions/${encodeURIComponent(preview.invoice.interventionId)}/edit`);
          }}>{t('returnToIntervention')}</Button>
          <Button onClick={() => { setPdfUrl(null); navigate('/settings'); }}>{t('editCompanySettings')}</Button>
          <Button onClick={printInvoice}>{t('printInvoice')}</Button>
          <Button variant="contained" disabled={busy || !preview.input.details.paymentTerms} onClick={() => void run(requestIssueConfirmation)}>{t('issue')}</Button>
        </> : <>
          <Button onClick={printInvoice}>{t('printInvoice')}</Button>
          {detail && <Button onClick={() => void run(async () => downloadServerInvoicePdf(await getServerInvoice(detail.id), documentLanguage))}>{t('downloadPdf')}</Button>}
        </>}
      </DialogActions>
    </Dialog>
    <Dialog open={confirmationOpen} onClose={() => setConfirmationOpen(false)}>
      <DialogTitle>{t('issue')}</DialogTitle>
      <DialogContent><Typography>{t('confirmIssue')}</Typography></DialogContent>
      <DialogActions>
        <Button onClick={() => setConfirmationOpen(false)}>{t('close')}</Button>
        <Button variant="contained" disabled={busy} onClick={() => void run(issueInvoice)}>{t('confirm')}</Button>
      </DialogActions>
    </Dialog>
  </Stack>;
}
