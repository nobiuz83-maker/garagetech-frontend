import { useEffect, useState } from 'react';
import { Alert, Button, MenuItem, Paper, Stack, Table, TableBody, TableCell, TableContainer, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import FinanceForm from './FinanceForm';
import type { FinanceField } from './FinanceForm';
import { accountingRepository, trialBalance, safeSum } from './accounting';
import { commercialRepository } from '../commercial/commercial.repository';
import { billBalance, billTotal, saveBill, postBill, cancelDraftBill, payBill, creditBill, createFinancialAccount, transferMoney, syncCommercial, saveTrip, saveOdometer, configureTaxes, addThresholdSale, receivables, mileageSummary } from './finance.service';
import { financialReport, taxReport, thresholdReport, supplierAging, ledgerRows, taxPeriod, customerStatement } from './finance.reports';
import { classifications } from './finance.schema';
import type { BillInput, FinancialAccount } from './finance.schema';
import { getSuppliers } from '../suppliers/supplier.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { getClients } from '../clients/client.storage';
import { getInterventions } from '../service/service.storage';
import { getInventory } from '../inventory/inventory.storage';
import { getSettings } from '../settings/settings.storage';
import { toCents } from '../settings/money';
import { totalsFor } from '../commercial/commercial.math';
import { downloadFile, reportCsv, reportXlsx, reportPdf } from './finance.exports';
import type { ExportReport, ReportCell } from './finance.exports';
import { exportAccountingBackup, importAccountingBackup } from './finance.backup';
import BillAttachments from './BillAttachments';

import type { FinanceTab } from './finance.tabs';
const today = () => new Date().toLocaleDateString('en-CA');
const cad = (v: string) => toCents(v.trim().replace(',', '.'));
export default function FinanceWorkspace({ tab }: { tab: FinanceTab }) {
  const { t, i18n } = useTranslation('accounting');
  const [snapshot, setSnapshot] = useState<ReturnType<typeof read> | null>(null);
  const [error, setError] = useState(''); const [success, setSuccess] = useState(false);
  const [start, setStart] = useState(''); const [end, setEnd] = useState('');
  const [search, setSearch] = useState(''); const [client, setClient] = useState('');
  const [billId, setBillId] = useState(''); const [vehicle, setVehicle] = useState('');
  const [year, setYear] = useState(new Date().getFullYear()); const [ledgerAccount, setLedgerAccount] = useState('bank');
  const [paymentAccount, setPaymentAccount] = useState('bank');
  const [assignments, setAssignments] = useState<Record<string, string>>({});
  function read() { return { accounting: accountingRepository.read(), commercial: commercialRepository.read(), suppliers: getSuppliers(), vehicles: getVehicles(), clients: getClients(), interventions: getInterventions(), inventory: getInventory(), settings: getSettings() }; }
  useEffect(() => {
    const load = () => { try { setSnapshot(read()); setError(''); } catch { setError('storage'); } };
    load();
    for (const event of ['accounting-change', 'commercial-change', 'storage']) window.addEventListener(event, load);
    return () => { for (const event of ['accounting-change', 'commercial-change', 'storage']) window.removeEventListener(event, load); };
  }, []);
  const run = (action: () => void | Promise<void>) => { setSuccess(false); Promise.resolve().then(action).then(() => { setSnapshot(read()); setError(''); setSuccess(true); }).catch(e => setError(e instanceof Error ? e.message : 'invalid')); };
  const money = (n: number) => new Intl.NumberFormat(i18n.language, { style: 'currency', currency: 'CAD' }).format(n / 100);
  const accountName = (id: string) => t(`accounts.${id}`, { defaultValue: snapshot?.accounting.accounts.find(a => a.id === id)?.name ?? id });
  const option = (value: string, label: string) => ({ value, label });
  const text = (key: string, optional = false, initial = ''): FinanceField => ({ key, optional, initial });
  const date = (key: string, initial = today()): FinanceField => ({ key, type: 'date', initial });
  const number = (key: string, initial = '0'): FinanceField => ({ key, type: 'number', initial });
  const select = (key: string, options: { value: string; label: string }[], initial = '', optional = false): FinanceField => ({ key, options, initial, optional });
  const table = (report: ExportReport) => <Stack spacing={1}><Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>{['csv', 'xlsx', 'pdf'].map(format => <Button key={format} disabled={!!start && !!end && start > end} onClick={() => run(async () => { const data = format === 'csv' ? reportCsv(report) : format === 'xlsx' ? reportXlsx(report) : await reportPdf(report); downloadFile(`ViCarTech-${tab}.${format}`, data, format === 'csv' ? 'text/csv;charset=utf-8' : format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'); })}>{t('export')} {format.toUpperCase()}</Button>)}</Stack><TableContainer component={Paper}><Table size="small"><TableHead><TableRow>{report.headers.map((h, i) => <TableCell key={i}>{h}</TableCell>)}</TableRow></TableHead><TableBody>{report.rows.map((r, i) => <TableRow key={i}>{r.map((v, j) => <TableCell key={j}>{v}</TableCell>)}</TableRow>)}{!report.rows.length && <TableRow><TableCell colSpan={report.headers.length}>{t('empty')}</TableCell></TableRow>}</TableBody></Table></TableContainer></Stack>;
  const report = (headers: string[], rows: ReportCell[][], title = t(tab)): ExportReport => ({ title, headers: headers.map(h => t(h)), rows, note: `${t('provisional')} ${start || '…'} — ${end || '…'}` });
  const inPeriod = (date: string) => (!start || date >= start) && (!end || date <= end);
  if (!snapshot) return <Alert severity="error">{t('errors.storage')}</Alert>;
  const { accounting: s, commercial: c, suppliers, vehicles, clients, interventions, inventory, settings } = snapshot;
  const financialOptions = s.financialAccounts.filter(a => a.active).map(a => option(a.id, accountName(a.id)));
  const supplierOptions = [option('', t('none')), ...suppliers.filter(a => a.active && a.currency === 'CAD').map(a => option(a.id, a.tradeName))];
  const vehicleOptions = vehicles.map(v => option(v.id, `${v.make} ${v.model} ${v.licensePlate}`));
  const clientOptions = [option('', t('all')), ...clients.map(v => option(v.id, `${v.firstName} ${v.lastName}`))];
  const bills = s.bills.filter(b => (tab === 'supplierInvoices' ? b.kind === 'supplierInvoice' : b.kind === 'expense') && inPeriod(b.date) && `${b.number} ${b.description} ${suppliers.find(v => v.id === b.supplierId)?.tradeName ?? ''}`.toLowerCase().includes(search.toLowerCase()));
  const selectedBill = s.bills.find(b => b.id === billId);
  const financial = financialReport(s, start, end || undefined), taxes = taxReport(s, start, end || undefined), threshold = thresholdReport(s, c, end || today());
  const unsynced = [...c.documents.filter(d => d.kind === 'invoice' && ['issued', 'credited'].includes(d.status)).map(d => ({ source: 'invoice', id: d.id })), ...c.payments.map(p => ({ source: 'payment', id: p.id })), ...c.creditNotes.map(p => ({ source: 'creditNote', id: p.id })), ...c.refunds.map(p => ({ source: 'refund', id: p.id }))].filter(v => !s.entries.some(e => e.source === v.source && e.reference === v.id));
  const form = (fields: FinanceField[], submit: string, onSubmit: (v: Record<string, string>) => void, key?: string) => <FinanceForm key={key} fields={fields} submit={submit} onSubmit={v => run(() => onSubmit(v))} />;
  const categories = s.accounts.filter(a => ['expense'].includes(a.type) || ['inventory', 'equipment', 'drawings'].includes(a.id)).map(a => option(a.id, accountName(a.id)));
  return <Stack spacing={3}>
    <Typography variant="h5">{t(tab)}</Typography>
    {error && <Alert severity="error">{t(`errors.${error}`, { defaultValue: t('errors.invalid') })}</Alert>}
    {success && <Alert severity="success">{t('saved')}</Alert>}
    {unsynced.length > 0 && <Alert severity="warning">{t('pendingSync', { count: unsynced.length })}</Alert>}
    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 2 }}>
      <TextField type="date" label={t('start')} value={start} onChange={e => setStart(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      <TextField type="date" label={t('end')} value={end} onChange={e => setEnd(e.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      <TextField label={t('search')} value={search} onChange={e => setSearch(e.target.value)} />
    </Stack>
    {start && end && start > end && <Alert severity="error">{t('errors.invalid')}</Alert>}
    {tab === 'overview' && <>
      {table(report(['metric', 'amount'], [[t('revenues'), money(financial.revenueCents)], [t('expenses'), money(financial.expenseCents)], [t('profit'), money(financial.profitCents)], [t('receivables'), money(safeSum(receivables(c, today()).map(r => r.balanceCents)))], [t('payables'), money(safeSum(s.bills.map(b => billBalance(s, b))))], [t('cashIn'), money(financial.cashInCents)], [t('cashOut'), money(financial.cashOutCents)], [t('netCash'), money(financial.cashInCents - financial.cashOutCents)], [t('taxEstimate'), money(taxes.estimatedCents)]]))}
      <Alert severity="info">{t('syncHelp')}</Alert><Button variant="contained" onClick={() => run(() => { syncCommercial(); })}>{t('sync')}</Button>
    </>}
    {(tab === 'revenues' || tab === 'receivables') && <>
      <Alert severity="info">{t('syncHelp')}</Alert>
      <Button component={Link} to="/payments">{t('managePayments')}</Button>
      <TextField select label={t('clientId')} value={client} onChange={e => setClient(e.target.value)}>{clientOptions.map(o => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}</TextField>
      {table(report(['reference', 'clientId', 'date', 'dueDate', 'net', 'gst', 'qst', 'total', 'paid', 'balance', 'daysLate', 'aging'], receivables(c, today()).filter(r => inPeriod(r.document.date) && (!client || r.document.clientId === client) && `${r.document.number} ${r.document.customer.firstName} ${r.document.customer.lastName}`.toLowerCase().includes(search.toLowerCase())).map(r => { const d = r.document, total = totalsFor(d); return [d.number, `${d.customer.firstName} ${d.customer.lastName}`, d.date, d.dueDate, money(total.subtotalCents), money(total.gstCents), money(total.qstCents), money(total.totalCents), money(r.paidCents), money(r.balanceCents), r.days, t(`agingBuckets.${r.bucket}`)]; })))}
      {table(report(['aging', 'amount'], ['current', '1-30', '31-60', '61-90', '90+'].map(bucket => [t(`agingBuckets.${bucket}`), money(safeSum(receivables(c, today()).filter(r => r.bucket === bucket && (!client || r.document.clientId === client) && inPeriod(r.document.date)).map(r => Math.max(0, r.balanceCents))))])))}
      {client && table(report(['date', 'type', 'reference', 'amount', 'balance'], customerStatement(c, client).map(e => [e.date, t(e.type), e.reference, money(e.amountCents), money(e.balanceCents)]), t('statement')))}
    </>}
    {(tab === 'expenses' || tab === 'supplierInvoices') && <>
      <Alert severity="info">{t('billHelp')}</Alert>
      <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}><Button onClick={() => setBillId('')}>{t('newBill')}</Button><Button component={Link} to="/suppliers">{t('manageSuppliers')}</Button></Stack>
      {form([
        date('date', selectedBill?.date), date('documentDate', selectedBill?.documentDate), date('dueDate', selectedBill?.dueDate),
        select('supplierId', supplierOptions, selectedBill?.supplierId, true), text('number', false, selectedBill?.number), text('description', false, selectedBill?.description),
        select('classification', classifications.map(v => option(v, t(`classifications.${v}`))), selectedBill?.classification ?? 'current'),
        select('categoryId', categories, selectedBill?.categoryId ?? 'otherExpense'),
        number('netAmount', String((selectedBill?.netCents ?? 0) / 100)), number('gstAmount', String((selectedBill?.gstCents ?? 0) / 100)), number('qstAmount', String((selectedBill?.qstCents ?? 0) / 100)), number('otherTaxAmount', String((selectedBill?.otherTaxCents ?? 0) / 100)),
        number('businessPercent', String(selectedBill?.businessPercent ?? 100)), number('gstEligiblePercent', String(selectedBill?.gstEligiblePercent ?? 0)), number('qstEligiblePercent', String(selectedBill?.qstEligiblePercent ?? 0)),
        text('eligibilityReason', true, selectedBill?.eligibilityReason), text('evidenceReference', true, selectedBill?.evidenceReference),
        select('purchaseId', [option('', t('none')), ...inventory.orders.map(o => option(o.id, o.number))], selectedBill?.purchaseId, true),
        select('receiptId', [option('', t('none')), ...inventory.receipts.map(o => option(o.id, o.reference))], selectedBill?.receiptId, true), text('notes', true, selectedBill?.notes),
      ], selectedBill?.status === 'draft' ? 'saveDraft' : 'newBill', v => {
        const input: BillInput = { kind: tab === 'expenses' ? 'expense' : 'supplierInvoice', date: v.date, documentDate: v.documentDate, dueDate: v.dueDate, supplierId: v.supplierId, number: v.number, description: v.description, categoryId: v.categoryId, classification: v.classification as BillInput['classification'], netCents: cad(v.netAmount), gstCents: cad(v.gstAmount), qstCents: cad(v.qstAmount), otherTaxCents: cad(v.otherTaxAmount), businessPercent: Number(v.businessPercent), gstEligiblePercent: Number(v.gstEligiblePercent), qstEligiblePercent: Number(v.qstEligiblePercent), eligibilityReason: v.eligibilityReason, evidenceReference: v.evidenceReference, purchaseId: v.purchaseId, receiptId: v.receiptId, notes: v.notes };
        const b = saveBill(input, selectedBill?.status === 'draft' ? selectedBill.id : undefined); setBillId(b.id);
      }, `${tab}-${billId}`)}
      <TextField select label={t('selectBill')} value={billId} onChange={e => setBillId(e.target.value)}><MenuItem value="">{t('none')}</MenuItem>{bills.map(b => <MenuItem key={b.id} value={b.id}>{b.number} · {b.description} · {t(`statuses.${b.status}`)}</MenuItem>)}</TextField>
      {selectedBill && <Paper sx={{ p: 2 }}><Stack spacing={2}><Typography>{selectedBill.number} · {money(billTotal(selectedBill))} · {t('balance')}: {money(billBalance(s, selectedBill))}</Typography>
        {selectedBill.status === 'draft' && <Stack direction="row" spacing={1}><Button onClick={() => run(() => { postBill(selectedBill.id); })}>{t('postBill')}</Button><Button onClick={() => { if (window.confirm(t('confirmCancel'))) run(() => cancelDraftBill(selectedBill.id)); }}>{t('cancelDraft')}</Button></Stack>}
        {selectedBill.status === 'posted' && <>{form([date('date'), number('paymentAmount'), select('accountId', financialOptions, paymentAccount), text('method', false, 'bank'), text('reference'), text('notes', true)], 'payBill', v => { payBill({ billId: selectedBill.id, date: v.date, amountCents: cad(v.paymentAmount), accountId: v.accountId, method: v.method, reference: v.reference, notes: v.notes }); })}
          {form([date('creditDate'), text('reason')], 'creditBill', v => { if (window.confirm(t('confirmCredit'))) creditBill(selectedBill.id, v.creditDate, v.reason); })}
        </>}
        <BillAttachments billId={selectedBill.id} onError={() => setError('attachment')} />
        {table(report(['date', 'reference', 'amount', 'account'], s.billPayments.filter(p => p.billId === selectedBill.id).map(p => [p.date, p.reference, money(p.amountCents), accountName(p.accountId)]), t('paymentHistory')))}
      </Stack></Paper>}
      {table(report(['reference', 'supplierId', 'description', 'classification', 'date', 'dueDate', 'total', 'paid', 'balance', 'status', 'aging'], supplierAging(s, today()).filter(r => bills.some(b => b.id === r.bill.id)).map(r => [r.bill.number, suppliers.find(v => v.id === r.bill.supplierId)?.tradeName ?? '', r.bill.description, t(`classifications.${r.bill.classification}`), r.bill.date, r.bill.dueDate, money(r.totalCents), money(r.totalCents - r.balanceCents - (s.billCredits.some(c => c.billId === r.bill.id) ? r.totalCents : 0)), money(r.balanceCents), s.billCredits.some(c => c.billId === r.bill.id) ? t('creditNote') : t(`statuses.${r.bill.status}`), t(`agingBuckets.${r.bucket}`)])))}
    </>}
    {tab === 'treasury' && <>
      <Alert severity="info">{t('cashHelp')}</Alert>
      {table(report(['account', 'type', 'openingDate', 'opening', 'balance'], s.financialAccounts.map(a => { const row = trialBalance(s, '', end || undefined).find(r => r.account.id === a.id); return [accountName(a.id), t(`accountTypes.${a.type}`), a.openingDate, money(a.openingCents), money(row?.balanceCents ?? 0)]; })))}
      {form([text('name'), select('accountType', ['bank', 'cash', 'creditCard', 'other'].map(v => option(v, t(`accountTypes.${v}`))), 'bank'), date('openingDate'), number('openingAmount')], 'createAccount', v => { createFinancialAccount({ name: v.name, type: v.accountType as FinancialAccount['type'], currency: 'CAD', openingDate: v.openingDate, openingCents: cad(v.openingAmount), active: true }); })}
      <Typography variant="h6">{t('transfer')}</Typography>
      {form([date('date'), select('fromId', financialOptions, 'bank'), select('toId', financialOptions, 'cash'), number('transferAmount'), text('reference'), text('description')], 'transfer', v => { transferMoney({ date: v.date, fromId: v.fromId, toId: v.toId, amountCents: cad(v.transferAmount), reference: v.reference, description: v.description }); })}
      <Typography variant="h6">{t('paymentAssignment')}</Typography><Alert severity="info">{t('assignmentHelp')}</Alert>
      <TextField select label={t('defaultAccount')} value={paymentAccount} onChange={e => setPaymentAccount(e.target.value)}>{financialOptions.map(o => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}</TextField>
      {[...c.payments.map(p => ({ ...p, type: 'payment' })), ...c.refunds.map(p => ({ ...p, type: 'refund' }))].map(p => <TextField key={p.id} select disabled={!!s.paymentAccounts[p.id]} label={`${t(p.type)} · ${p.date} · ${money(p.amountCents)} · ${p.reference || p.id}`} value={s.paymentAccounts[p.id] ?? assignments[p.id] ?? (p.method === 'cash' ? 'cash' : paymentAccount)} onChange={e => setAssignments(v => ({ ...v, [p.id]: e.target.value }))}>{financialOptions.map(o => <MenuItem key={o.value} value={o.value}>{o.label}</MenuItem>)}</TextField>)}
      <Button variant="contained" onClick={() => run(() => { const maps = Object.fromEntries([...c.payments, ...c.refunds].filter(p => !s.paymentAccounts[p.id]).map(p => [p.id, assignments[p.id] ?? (p.method === 'cash' ? 'cash' : paymentAccount)])); syncCommercial(c, maps); })}>{t('sync')}</Button>
      {table(report(['date', 'reference', 'description', 'amount'], s.transfers.filter(v => inPeriod(v.date)).map(v => [v.date, v.reference, `${accountName(v.fromId)} → ${accountName(v.toId)} · ${v.description}`, money(v.amountCents)])))}
    </>}
    {tab === 'taxes' && <>
      <Alert severity="warning">{t('taxHelp')}</Alert>
      <Button onClick={() => { const p = taxPeriod(today(), s.taxFrequency); setStart(p.start); setEnd(p.end); }}>{t('currentTaxPeriod')}</Button>
      <Typography>{t('registrationStatus')}: TPS {settings.taxes.gst.registered ? t('yes') : t('no')} · TVQ {settings.taxes.qst.registered ? t('yes') : t('no')}</Typography>
      <Button component={Link} to="/settings">{t('taxSettings')}</Button>
      {table(report(['metric', 'amount'], Object.entries(taxes).map(([k, v]) => [t(`taxMetrics.${k}`), money(v)])))}
      {form([select('taxFrequency', ['monthly', 'quarterly', 'annual'].map(v => option(v, t(v))), s.taxFrequency), number('thresholdAmount', String(s.thresholdCents / 100)), text('excludedInvoices', true, s.thresholdExcludedInvoiceIds.join(', '))], 'saveTaxSettings', v => configureTaxes({ taxFrequency: v.taxFrequency as typeof s.taxFrequency, thresholdCents: cad(v.thresholdAmount), thresholdExcludedInvoiceIds: v.excludedInvoices.split(',').map(v => v.trim()).filter(Boolean) }))}
      <Alert severity={threshold.needsReview ? 'warning' : 'info'}>{t(threshold.needsReview ? 'thresholdAlert' : 'thresholdHelp')}</Alert>
      {table(report(['quarter', 'sales', 'rollingSales', 'review'], threshold.quarters.map(q => [q.quarter, money(q.cents), money(q.rollingCents), q.exceededQuarter || q.exceededRolling ? t('yes') : t('no')])))}
      {table(report(['month', 'sales'], threshold.months.map(m => [m.month, money(m.cents)])))}
      {form([date('date'), number('saleAmount'), text('reference'), text('notes')], 'addThresholdSale', v => addThresholdSale({ date: v.date, amountCents: cad(v.saleAmount), reference: v.reference, notes: v.notes }))}
    </>}
    {tab === 'mileage' && <>
      <Alert severity="info">{t('mileageHelp')}</Alert>
      {form([date('date'), select('vehicleId', vehicleOptions), number('startKm'), number('endKm'), text('origin'), text('destination'), text('purpose'), select('business', [option('yes', t('yes')), option('no', t('no'))], 'yes'), select('clientId', clientOptions, '', true), select('interventionId', [option('', t('none')), ...interventions.map(v => option(v.id, v.description || v.id))], '', true), text('notes', true)], 'saveTrip', v => { saveTrip({ date: v.date, vehicleId: v.vehicleId, startKm: Number(v.startKm), endKm: Number(v.endKm), origin: v.origin, destination: v.destination, purpose: v.purpose, clientId: v.clientId, interventionId: v.interventionId, business: v.business === 'yes', notes: v.notes }); })}
      <Typography variant="h6">{t('annualOdometer')}</Typography>
      {form([select('vehicleId', vehicleOptions), number('year', String(year)), number('startKm'), number('endKm')], 'saveOdometer', v => { saveOdometer({ vehicleId: v.vehicleId, year: Number(v.year), startKm: Number(v.startKm), endKm: Number(v.endKm) }); })}
      <TextField select label={t('vehicleId')} value={vehicle} onChange={e => setVehicle(e.target.value)}><MenuItem value="">{t('all')}</MenuItem>{vehicleOptions.map(v => <MenuItem key={v.value} value={v.value}>{v.label}</MenuItem>)}</TextField>
      <TextField type="number" label={t('year')} value={year} onChange={e => setYear(Number(e.target.value))} />
      {vehicle && (() => { const m = mileageSummary(s, vehicle, year); return <Typography>{t('businessKm')}: {m.businessKm} · {t('totalKm')}: {m.totalKm ?? t('unknown')} · {t('businessPercent')}: {m.businessPercent?.toFixed(2) ?? t('unknown')} %</Typography>; })()}
      {table(report(['date', 'vehicleId', 'origin', 'destination', 'purpose', 'startKm', 'endKm', 'distance', 'business', 'clientId', 'interventionId'], s.trips.filter(v => (!vehicle || v.vehicleId === vehicle) && Number(v.date.slice(0, 4)) === year && inPeriod(v.date) && `${v.purpose} ${v.destination}`.toLowerCase().includes(search.toLowerCase())).map(v => [v.date, vehicleOptions.find(o => o.value === v.vehicleId)?.label ?? v.vehicleId, v.origin, v.destination, v.purpose, v.startKm, v.endKm, v.endKm - v.startKm, v.business ? t('yes') : t('no'), clients.find(c => c.id === v.clientId)?.firstName ?? '', interventions.find(i => i.id === v.interventionId)?.description ?? ''])))}
    </>}
    {tab === 'reports' && <>
      <Alert severity={financial.balanced ? 'success' : 'error'}>{t(financial.balanced ? 'balanced' : 'unbalanced')}</Alert>
      {table(report(['metric', 'amount'], [[t('revenues'), money(financial.revenueCents)], [t('expenses'), money(financial.expenseCents)], [t('profit'), money(financial.profitCents)], [t('assets'), money(financial.assetsCents)], [t('liabilities'), money(financial.liabilitiesCents)], [t('equity'), money(financial.equityCents)], [t('accumulatedProfit'), money(financial.accumulatedProfitCents)], [t('cashIn'), money(financial.cashInCents)], [t('cashOut'), money(financial.cashOutCents)]], t('financialStatements')))}
      {table(report(['account', 'opening', 'debit', 'credit', 'balance'], financial.rows.map(r => [accountName(r.account.id), money(r.openingCents), money(r.debitCents), money(r.creditCents), money(r.balanceCents)]), t('trialBalance')))}
      <TextField select label={t('account')} value={ledgerAccount} onChange={e => setLedgerAccount(e.target.value)}>{s.accounts.map(a => <MenuItem key={a.id} value={a.id}>{accountName(a.id)}</MenuItem>)}</TextField>
      {table(report(['date', 'reference', 'description', 'debit', 'credit', 'balance'], ledgerRows(s, ledgerAccount, start, end || undefined).map(r => [r.date, r.reference, r.description, money(r.debitCents), money(r.creditCents), money(r.balanceCents)]), accountName(ledgerAccount)))}
      {table(report(['date', 'reference', 'source', 'description', 'account', 'debit', 'credit'], s.entries.filter(e => inPeriod(e.date)).flatMap(e => e.lines.map(l => [e.date, e.reference, t(`sources.${e.source}`, { defaultValue: e.source }), e.description, accountName(l.accountId), money(l.debitCents), money(l.creditCents)])), t('journal')))}
      <Button onClick={() => run(() => { downloadFile('ViCarTech-accounting.json', exportAccountingBackup(), 'application/json'); })}>{t('backup')}</Button>
      <Button component="label">{t('importBackup')}<input type="file" hidden accept="application/json,.json" onChange={e => { const file = e.target.files?.[0]; if (file && window.confirm(t('confirmImport'))) run(async () => { importAccountingBackup(await file.text()); }); e.target.value = ''; }} /></Button>
      <Alert severity="warning">{t('backupHelp')}</Alert>
    </>}
  </Stack>;
}
