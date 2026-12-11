import { useEffect, useState } from 'react';
import { Alert, Button, Checkbox, FormControlLabel, MenuItem, Stack, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from '@mui/material';
import { useTranslation } from 'react-i18next';
import { ApiError } from '../../app/api/httpClient';
import { completeWorkflowOperation, prepareWorkflowOperation } from '../../app/api/pendingWorkflowOperation';
import { getErrorKey } from '../../app/i18n/errors';
import { formatCurrency } from '../../app/i18n/formatters';
import type { Supplier } from '../suppliers/supplier.types';
import { loadApiSuppliers } from '../suppliers/supplier.repository';
import type { ApiAccountingBillLedger } from './accounting.bills.repository';
import { cancelApiAccountingBillDraft, loadApiAccountingBillLedger, postApiAccountingBill, recordApiAccountingBillPayment, saveApiAccountingBillDraft, saveApiAccountingTaxPolicy } from './accounting.bills.repository';
import type { Bill, BillInput } from './finance.schema';

interface ServerAccountingBillsPageProps {
  onChanged: () => Promise<void>;
}

const today = (): string => new Date().toLocaleDateString('en-CA');

export default function ServerAccountingBillsPage({ onChanged }: ServerAccountingBillsPageProps) {
  const { t } = useTranslation('accounting');
  const [ledger, setLedger] = useState<ApiAccountingBillLedger | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [selectedBillId, setSelectedBillId] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<BillInput['kind']>('expense');
  const [date, setDate] = useState(today());
  const [documentDate, setDocumentDate] = useState(today());
  const [dueDate, setDueDate] = useState(today());
  const [supplierId, setSupplierId] = useState('');
  const [number, setNumber] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('supplies');
  const [classification, setClassification] = useState<BillInput['classification']>('current');
  const [netCents, setNetCents] = useState('');
  const [gstCents, setGstCents] = useState('');
  const [qstCents, setQstCents] = useState('');
  const [otherTaxCents, setOtherTaxCents] = useState('');
  const [businessPercent, setBusinessPercent] = useState('100');
  const [gstEligiblePercent, setGstEligiblePercent] = useState('0');
  const [qstEligiblePercent, setQstEligiblePercent] = useState('0');
  const [eligibilityReason, setEligibilityReason] = useState('');
  const [evidenceReference, setEvidenceReference] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentDate, setPaymentDate] = useState(today());
  const [paymentAmountCents, setPaymentAmountCents] = useState('');
  const [paymentAccountId, setPaymentAccountId] = useState('bank');
  const [paymentMethod, setPaymentMethod] = useState('bank');
  const [paymentReference, setPaymentReference] = useState('');
  const [paymentNotes, setPaymentNotes] = useState('');
  const [gstRegistered, setGstRegistered] = useState(false);
  const [gstEffectiveDate, setGstEffectiveDate] = useState('');
  const [qstRegistered, setQstRegistered] = useState(false);
  const [qstEffectiveDate, setQstEffectiveDate] = useState('');
  const [taxFrequency, setTaxFrequency] = useState<'monthly' | 'quarterly' | 'annual'>('quarterly');
  const [thresholdCents, setThresholdCents] = useState('3000000');
  const [policyVersion, setPolicyVersion] = useState(0);

  async function reload(): Promise<void> {
    const [loadedLedger, loadedSuppliers] = await Promise.all([loadApiAccountingBillLedger(), loadApiSuppliers()]);
    setLedger(loadedLedger);
    setSuppliers(loadedSuppliers.filter((supplier) => supplier.active && supplier.currency === 'CAD'));
    setGstRegistered(loadedLedger.taxPolicy.gstRegistered);
    setGstEffectiveDate(loadedLedger.taxPolicy.gstEffectiveDate ?? '');
    setQstRegistered(loadedLedger.taxPolicy.qstRegistered);
    setQstEffectiveDate(loadedLedger.taxPolicy.qstEffectiveDate ?? '');
    setTaxFrequency(loadedLedger.taxPolicy.taxFrequency);
    setThresholdCents(String(loadedLedger.taxPolicy.thresholdCents));
    setPolicyVersion(loadedLedger.taxPolicy.version);
    if (!loadedLedger.accounts.some((account) => account.id === categoryId && account.active)) {
      setCategoryId(loadedLedger.accounts.find((account) => account.active && account.type === 'expense')?.id ?? '');
    }
  }

  useEffect(() => {
    let active = true;
    Promise.all([loadApiAccountingBillLedger(), loadApiSuppliers()]).then(([loadedLedger, loadedSuppliers]) => {
      if (!active) return;
      setLedger(loadedLedger);
      setSuppliers(loadedSuppliers.filter((supplier) => supplier.active && supplier.currency === 'CAD'));
      setGstRegistered(loadedLedger.taxPolicy.gstRegistered);
      setGstEffectiveDate(loadedLedger.taxPolicy.gstEffectiveDate ?? '');
      setQstRegistered(loadedLedger.taxPolicy.qstRegistered);
      setQstEffectiveDate(loadedLedger.taxPolicy.qstEffectiveDate ?? '');
      setTaxFrequency(loadedLedger.taxPolicy.taxFrequency);
      setThresholdCents(String(loadedLedger.taxPolicy.thresholdCents));
      setPolicyVersion(loadedLedger.taxPolicy.version);
    }).catch((cause: unknown) => {
      if (active) setError(getErrorKey(cause, 'api:requestFailed'));
    });
    return () => { active = false; };
  }, []);

  const selectedBill = ledger?.bills.find((bill) => bill.id === selectedBillId);

  function selectBill(billId: string): void {
    setSelectedBillId(billId);
    const bill = ledger?.bills.find((candidate) => candidate.id === billId);
    if (!bill || bill.status !== 'draft') return;
    setKind(bill.kind); setDate(bill.date); setDocumentDate(bill.documentDate); setDueDate(bill.dueDate);
    setSupplierId(bill.supplierId ?? ''); setNumber(bill.number); setDescription(bill.description);
    setCategoryId(bill.categoryId); setClassification(bill.classification); setNetCents(String(bill.netCents));
    setGstCents(String(bill.gstCents)); setQstCents(String(bill.qstCents)); setOtherTaxCents(String(bill.otherTaxCents));
    setBusinessPercent(String(bill.businessPercent)); setGstEligiblePercent(String(bill.gstEligiblePercent));
    setQstEligiblePercent(String(bill.qstEligiblePercent)); setEligibilityReason(bill.eligibilityReason);
    setEvidenceReference(bill.evidenceReference); setNotes(bill.notes);
  }

  function startNewBill(): void {
    setSelectedBillId(''); setKind('expense'); setDate(today()); setDocumentDate(today()); setDueDate(today());
    setSupplierId(''); setNumber(''); setDescription(''); setNetCents(''); setGstCents(''); setQstCents('');
    setOtherTaxCents(''); setBusinessPercent('100'); setGstEligiblePercent('0'); setQstEligiblePercent('0');
    setEligibilityReason(''); setEvidenceReference(''); setNotes('');
  }

  function selectClassification(value: BillInput['classification']): void {
    setClassification(value);
    if (value === 'inventory') setCategoryId('inventory');
    else if (value === 'capital') setCategoryId('equipment');
    else if (value === 'personal') setCategoryId('drawings');
    else if (['inventory', 'equipment', 'drawings'].includes(categoryId)) setCategoryId('supplies');
    setBusinessPercent(value === 'personal' ? '0' : '100');
  }

  async function run(operation: () => Promise<void>): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await operation();
      await reload();
      await onChanged();
    } catch (cause) {
      setError(getErrorKey(cause, 'api:requestFailed'));
    } finally {
      setBusy(false);
    }
  }

  function buildBillInput(): BillInput {
    return {
      kind, date, documentDate, dueDate, supplierId, number: number.trim(), description: description.trim(), categoryId,
      classification, netCents: Number(netCents), gstCents: Number(gstCents || '0'), qstCents: Number(qstCents || '0'),
      otherTaxCents: Number(otherTaxCents || '0'), businessPercent: Number(businessPercent),
      gstEligiblePercent: Number(gstEligiblePercent), qstEligiblePercent: Number(qstEligiblePercent),
      eligibilityReason, evidenceReference, purchaseId: '', receiptId: '', notes,
    };
  }

  async function saveDraft(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const input = buildBillInput();
    await run(async () => {
      const operation = 'accounting-bill-save';
      const pending = await prepareWorkflowOperation(operation, JSON.stringify({ ...input, updatedAt: selectedBill?.updatedAt }), selectedBill?.id);
      try {
        const savedBill = await saveApiAccountingBillDraft(input, pending.id, pending.key, selectedBill?.updatedAt);
        setSelectedBillId(savedBill.id);
        completeWorkflowOperation(operation);
      } catch (cause) {
        if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) completeWorkflowOperation(operation);
        throw cause;
      }
    });
  }

  async function postBill(bill: Bill): Promise<void> {
    await run(async () => {
      const operation = 'accounting-bill-post';
      const pending = await prepareWorkflowOperation(operation, bill.id, bill.id);
      try {
        await postApiAccountingBill(bill.id, pending.key);
        completeWorkflowOperation(operation);
      } catch (cause) {
        if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) completeWorkflowOperation(operation);
        throw cause;
      }
    });
  }

  async function cancelBill(bill: Bill): Promise<void> {
    await run(async () => {
      const operation = 'accounting-bill-cancel';
      const pending = await prepareWorkflowOperation(operation, bill.id, bill.id);
      await cancelApiAccountingBillDraft(bill.id, pending.key);
      completeWorkflowOperation(operation);
      setSelectedBillId('');
    });
  }

  async function recordPayment(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!selectedBill) return;
    await run(async () => {
      const operation = 'accounting-bill-payment';
      const payment = { date: paymentDate, amountCents: Number(paymentAmountCents), accountId: paymentAccountId,
        method: paymentMethod.trim(), reference: paymentReference.trim(), notes: paymentNotes };
      const pending = await prepareWorkflowOperation(operation, JSON.stringify({ billId: selectedBill.id, ...payment }));
      try {
        await recordApiAccountingBillPayment(selectedBill.id, { ...payment, id: pending.id }, pending.key);
        completeWorkflowOperation(operation);
        setPaymentAmountCents(''); setPaymentReference(''); setPaymentNotes('');
      } catch (cause) {
        if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) completeWorkflowOperation(operation);
        throw cause;
      }
    });
  }

  async function saveTaxPolicy(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!ledger) return;
    await run(async () => {
      const operation = 'accounting-tax-policy-save';
      const policy = { gstRegistered, gstEffectiveDate: gstEffectiveDate || null, qstRegistered,
        qstEffectiveDate: qstEffectiveDate || null, taxFrequency, thresholdCents: Number(thresholdCents),
        thresholdExcludedInvoiceIds: ledger.taxPolicy.thresholdExcludedInvoiceIds, version: policyVersion };
      const pending = await prepareWorkflowOperation(operation, JSON.stringify(policy));
      try {
        const savedPolicy = await saveApiAccountingTaxPolicy(policy, pending.key);
        setPolicyVersion(savedPolicy.version);
        completeWorkflowOperation(operation);
      } catch (cause) {
        if (cause instanceof ApiError && cause.status >= 400 && cause.status < 500 && cause.status !== 409) completeWorkflowOperation(operation);
        throw cause;
      }
    });
  }

  if (!ledger) {
    return <Stack spacing={2}>{error && <Alert severity="error">{t(error)}</Alert>}</Stack>;
  }

  const paidCents = selectedBill ? ledger.payments.filter((payment) => payment.billId === selectedBill.id).reduce((total, payment) => total + payment.amountCents, 0) : 0;
  const billTotal = selectedBill ? selectedBill.netCents + selectedBill.gstCents + selectedBill.qstCents + selectedBill.otherTaxCents : 0;

  return <Stack spacing={2}>
    <Typography variant="h5">{t('expenses')}</Typography>
    <Alert severity="info">{t('serverBillsIntro')}</Alert>
    <Alert severity="warning">{t('serverBillInventoryLinkNotice')}</Alert>
    {error && <Alert severity="error">{t(error, { defaultValue: t('error') })}</Alert>}
    <Button onClick={startNewBill} disabled={busy}>{t('newBill')}</Button>
    <Stack component="form" spacing={2} onSubmit={(event) => { void saveDraft(event); }}>
      <TextField select label={t('kind')} value={kind} onChange={(event) => setKind(event.target.value as BillInput['kind'])}>
        <MenuItem value="expense">{t('expense')}</MenuItem><MenuItem value="supplierInvoice">{t('supplierInvoices')}</MenuItem>
      </TextField>
      <TextField type="date" required label={t('date')} value={date} onChange={(event) => setDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      <TextField type="date" required label={t('documentDate')} value={documentDate} onChange={(event) => setDocumentDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      <TextField type="date" required label={t('dueDate')} value={dueDate} onChange={(event) => setDueDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      <TextField select required={kind === 'supplierInvoice'} label={t('supplierId')} value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
        <MenuItem value="">{t('none')}</MenuItem>{suppliers.map((supplier) => <MenuItem key={supplier.id} value={supplier.id}>{supplier.tradeName}</MenuItem>)}
      </TextField>
      <TextField required label={t('number')} value={number} onChange={(event) => setNumber(event.target.value)} />
      <TextField required label={t('description')} value={description} onChange={(event) => setDescription(event.target.value)} />
      <TextField select required label={t('classification')} value={classification} onChange={(event) => selectClassification(event.target.value as BillInput['classification'])}>
        {['current', 'inventory', 'capital', 'personal', 'mixed', 'other'].map((value) => <MenuItem key={value} value={value}>{t(`classifications.${value}`)}</MenuItem>)}
      </TextField>
      <TextField select required label={t('categoryId')} value={categoryId} onChange={(event) => setCategoryId(event.target.value)}>
        {ledger.accounts.filter((account) => account.active && (account.type === 'expense' || ['inventory', 'equipment', 'drawings'].includes(account.id))).map((account) =>
          <MenuItem key={account.id} value={account.id}>{account.number} — {t(`accounts.${account.id}`, { defaultValue: account.name })}</MenuItem>)}
      </TextField>
      <TextField required type="number" label={t('netCents')} value={netCents} onChange={(event) => setNetCents(event.target.value)} />
      <TextField type="number" label={t('gstCents')} value={gstCents} onChange={(event) => setGstCents(event.target.value)} />
      <TextField type="number" label={t('qstCents')} value={qstCents} onChange={(event) => setQstCents(event.target.value)} />
      <TextField type="number" label={t('otherTaxCents')} value={otherTaxCents} onChange={(event) => setOtherTaxCents(event.target.value)} />
      <TextField type="number" label={t('businessPercent')} value={businessPercent} onChange={(event) => setBusinessPercent(event.target.value)} />
      <TextField type="number" label={t('gstEligiblePercent')} value={gstEligiblePercent} onChange={(event) => setGstEligiblePercent(event.target.value)} />
      <TextField type="number" label={t('qstEligiblePercent')} value={qstEligiblePercent} onChange={(event) => setQstEligiblePercent(event.target.value)} />
      <TextField label={t('eligibilityReason')} value={eligibilityReason} onChange={(event) => setEligibilityReason(event.target.value)} />
      <TextField label={t('evidenceReference')} value={evidenceReference} onChange={(event) => setEvidenceReference(event.target.value)} />
      <TextField multiline label={t('notes')} value={notes} onChange={(event) => setNotes(event.target.value)} />
      <Button type="submit" variant="contained" disabled={busy || (!!selectedBill && selectedBill.status !== 'draft')}>{t('saveDraft')}</Button>
    </Stack>
    <TextField select label={t('selectBill')} value={selectedBillId} onChange={(event) => selectBill(event.target.value)}>
      <MenuItem value="">{t('none')}</MenuItem>{ledger.bills.map((bill) => <MenuItem key={bill.id} value={bill.id}>{bill.number} · {bill.description} · {t(`statuses.${bill.status}`)}</MenuItem>)}
    </TextField>
    {selectedBill && <Stack spacing={2}>
      <Typography>{selectedBill.number} · {formatCurrency(billTotal / 100)} · {t('balance')}: {formatCurrency(Math.max(0, billTotal - paidCents) / 100)}</Typography>
      {selectedBill.status === 'draft' && <Stack direction="row" spacing={2}>
        <Button disabled={busy} onClick={() => void postBill(selectedBill)}>{t('postBill')}</Button>
        <Button disabled={busy} onClick={() => void cancelBill(selectedBill)}>{t('cancelDraft')}</Button>
      </Stack>}
      {selectedBill.status === 'posted' && <Stack component="form" spacing={2} onSubmit={(event) => { void recordPayment(event); }}>
        <TextField required type="date" label={t('date')} value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
        <TextField required type="number" label={t('amountCents')} value={paymentAmountCents} onChange={(event) => setPaymentAmountCents(event.target.value)} />
        <TextField select label={t('account')} value={paymentAccountId} onChange={(event) => setPaymentAccountId(event.target.value)}>
          {ledger.financialAccounts.filter((account) => account.active).map((account) => <MenuItem key={account.id} value={account.id}>{account.name}</MenuItem>)}
        </TextField>
        <TextField required label={t('method')} value={paymentMethod} onChange={(event) => setPaymentMethod(event.target.value)} />
        <TextField required label={t('reference')} value={paymentReference} onChange={(event) => setPaymentReference(event.target.value)} />
        <TextField multiline label={t('notes')} value={paymentNotes} onChange={(event) => setPaymentNotes(event.target.value)} />
        <Button type="submit" disabled={busy}>{t('payBill')}</Button>
        <Table><TableHead><TableRow><TableCell>{t('date')}</TableCell><TableCell>{t('reference')}</TableCell><TableCell>{t('amount')}</TableCell></TableRow></TableHead>
          <TableBody>{ledger.payments.filter((payment) => payment.billId === selectedBill.id).map((payment) => <TableRow key={payment.id}>
            <TableCell>{payment.date}</TableCell><TableCell>{payment.reference}</TableCell><TableCell>{formatCurrency(payment.amountCents / 100)}</TableCell>
          </TableRow>)}</TableBody></Table>
      </Stack>}
    </Stack>}
    <Typography variant="h6">{t('taxSettings')}</Typography>
    <Stack component="form" spacing={2} onSubmit={(event) => { void saveTaxPolicy(event); }}>
      <FormControlLabel control={<Checkbox checked={gstRegistered} onChange={(event) => setGstRegistered(event.target.checked)} />} label="TPS" />
      <TextField type="date" label={t('registrationEffectiveDate')} value={gstEffectiveDate} onChange={(event) => setGstEffectiveDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      <FormControlLabel control={<Checkbox checked={qstRegistered} onChange={(event) => setQstRegistered(event.target.checked)} />} label="TVQ" />
      <TextField type="date" label={t('registrationEffectiveDate')} value={qstEffectiveDate} onChange={(event) => setQstEffectiveDate(event.target.value)} slotProps={{ inputLabel: { shrink: true } }} />
      <TextField select label={t('taxFrequency')} value={taxFrequency} onChange={(event) => setTaxFrequency(event.target.value as typeof taxFrequency)}>
        {['monthly', 'quarterly', 'annual'].map((value) => <MenuItem key={value} value={value}>{t(value)}</MenuItem>)}
      </TextField>
      <TextField type="number" label={t('thresholdCents')} value={thresholdCents} onChange={(event) => setThresholdCents(event.target.value)} />
      <Button type="submit" disabled={busy}>{t('saveTaxSettings')}</Button>
    </Stack>
  </Stack>;
}
