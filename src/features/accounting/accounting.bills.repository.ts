import { z } from 'zod';
import { ApiError, requestApi } from '../../app/api/httpClient';
import { workflowHeaders } from '../interventions/intervention.repository';
import type { BillInput, Bill, BillPayment, FinancialAccount, FinanceState } from './finance.schema';
import type { Account } from './accounting';

const billSchema = z.object({
  id: z.uuid(), kind: z.enum(['expense', 'supplierInvoice']), date: z.string(), documentDate: z.string(), dueDate: z.string(),
  supplierId: z.uuid().nullable(), number: z.string(), description: z.string(), categoryId: z.string(),
  classification: z.enum(['current', 'inventory', 'capital', 'personal', 'mixed', 'other']),
  netCents: z.number().int().nonnegative().safe(), gstCents: z.number().int().nonnegative().safe(),
  qstCents: z.number().int().nonnegative().safe(), otherTaxCents: z.number().int().nonnegative().safe(),
  businessPercent: z.number().min(0).max(100), gstEligiblePercent: z.number().min(0).max(100), qstEligiblePercent: z.number().min(0).max(100),
  eligibilityReason: z.string(), evidenceReference: z.string(), purchaseId: z.uuid().nullable(), receiptId: z.uuid().nullable(), notes: z.string(),
  status: z.enum(['draft', 'posted', 'cancelled']), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
  postedTaxStatus: z.object({ gstRegistered: z.boolean(), qstRegistered: z.boolean(), gstCreditCents: z.number().int().nonnegative().safe(), qstCreditCents: z.number().int().nonnegative().safe() }).optional(),
}).strict();
const paymentSchema = z.object({
  id: z.uuid(), billId: z.uuid(), date: z.string(), amountCents: z.number().int().positive().safe(), accountId: z.string(),
  method: z.string(), reference: z.string(), notes: z.string(),
}).strict();
const creditSchema = z.object({ id: z.uuid(), billId: z.uuid(), date: z.string(), reason: z.string() }).strict();
const financialAccountSchema = z.object({
  id: z.string(), name: z.string(), type: z.enum(['bank', 'cash', 'creditCard', 'other']), currency: z.literal('CAD'),
  openingDate: z.string(), openingCents: z.number().int().nonnegative().safe(), active: z.boolean(),
}).strict();
const taxPolicySchema = z.object({
  gstRegistered: z.boolean(), gstEffectiveDate: z.string().nullable(), qstRegistered: z.boolean(), qstEffectiveDate: z.string().nullable(),
  taxFrequency: z.enum(['monthly', 'quarterly', 'annual']), thresholdCents: z.number().int().positive().safe(),
  thresholdExcludedInvoiceIds: z.array(z.string()), version: z.number().int().nonnegative(),
}).strict();
const billLedgerSchema = z.object({
  accounts: z.array(z.object({ id: z.string(), number: z.string(), name: z.string(), type: z.enum(['asset', 'liability', 'equity', 'revenue', 'expense']), active: z.boolean() }).strict()),
  bills: z.array(billSchema), payments: z.array(paymentSchema), credits: z.array(creditSchema),
  financialAccounts: z.array(financialAccountSchema), taxPolicy: taxPolicySchema,
}).strict();
const billResponseSchema = z.object({ data: billSchema }).strict();
const paymentResponseSchema = z.object({ data: paymentSchema }).strict();
const taxPolicyResponseSchema = z.object({ data: taxPolicySchema }).strict();

export interface ApiAccountingBillLedger {
  accounts: Account[];
  bills: Bill[];
  payments: BillPayment[];
  credits: FinanceState['billCredits'];
  financialAccounts: FinancialAccount[];
  taxPolicy: z.infer<typeof taxPolicySchema>;
}

function parseResponse<T>(schema: z.ZodType<T>, response: unknown): T {
  const parsed = schema.safeParse(response);
  if (!parsed.success) throw new ApiError(200, 'api:invalidResponse');
  return parsed.data;
}

export async function loadApiAccountingBillLedger(): Promise<ApiAccountingBillLedger> {
  const response = parseResponse(billLedgerSchema, await requestApi(
    '/api/v1/accounting/bills', 'GET', undefined, 'protected', workflowHeaders(),
  ));
  return {
    accounts: response.accounts as Account[], bills: response.bills as Bill[], payments: response.payments as BillPayment[],
    credits: response.credits, financialAccounts: response.financialAccounts as FinancialAccount[], taxPolicy: response.taxPolicy,
  };
}

export async function saveApiAccountingBillDraft(
  input: BillInput, billId: string, idempotencyKey: string, updatedAt?: string,
): Promise<Bill> {
  const response = parseResponse(billResponseSchema, await requestApi(
    '/api/v1/accounting/bills', 'POST', { ...input, id: billId, ...(updatedAt ? { updatedAt } : {}) },
    'protected', workflowHeaders(idempotencyKey),
  ));
  return response.data as Bill;
}

export async function postApiAccountingBill(billId: string, idempotencyKey: string): Promise<Bill> {
  const response = parseResponse(billResponseSchema, await requestApi(
    `/api/v1/accounting/bills/${billId}/post`, 'POST', {}, 'protected', workflowHeaders(idempotencyKey),
  ));
  return response.data as Bill;
}

export async function cancelApiAccountingBillDraft(billId: string, idempotencyKey: string): Promise<Bill> {
  const response = parseResponse(billResponseSchema, await requestApi(
    `/api/v1/accounting/bills/${billId}/cancel`, 'POST', {}, 'protected', workflowHeaders(idempotencyKey),
  ));
  return response.data as Bill;
}

export async function recordApiAccountingBillPayment(
  billId: string, input: Omit<BillPayment, 'billId'>, idempotencyKey: string,
): Promise<BillPayment> {
  const response = parseResponse(paymentResponseSchema, await requestApi(
    `/api/v1/accounting/bills/${billId}/payments`, 'POST', input, 'protected', workflowHeaders(idempotencyKey),
  ));
  return response.data as BillPayment;
}

export async function saveApiAccountingTaxPolicy(
  policy: Omit<ApiAccountingBillLedger['taxPolicy'], 'version'> & { version: number }, idempotencyKey: string,
): Promise<ApiAccountingBillLedger['taxPolicy']> {
  const response = parseResponse(taxPolicyResponseSchema, await requestApi(
    '/api/v1/accounting/tax-policy', 'PUT', policy, 'protected', workflowHeaders(idempotencyKey),
  ));
  return response.data;
}
