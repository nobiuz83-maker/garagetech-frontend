import { z } from 'zod';
export const financeDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => { const d = new Date(v); return !isNaN(d.valueOf()) && d.toISOString().slice(0, 10) === v; });
export const centsSchema = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const percent = z.number().min(0).max(100);
export const classifications = ['current', 'inventory', 'capital', 'personal', 'mixed', 'other'] as const;
export const billInputSchema = z.object({
  kind: z.enum(['expense', 'supplierInvoice']), date: financeDate, documentDate: financeDate, dueDate: financeDate,
  supplierId: z.string(), number: z.string().trim().min(1), description: z.string().trim().min(1), categoryId: z.string().min(1),
  classification: z.enum(classifications), netCents: centsSchema, gstCents: centsSchema, qstCents: centsSchema, otherTaxCents: centsSchema,
  businessPercent: percent, gstEligiblePercent: percent, qstEligiblePercent: percent, eligibilityReason: z.string(), evidenceReference: z.string(),
  purchaseId: z.string(), receiptId: z.string(), notes: z.string(),
});
export const billSchema = billInputSchema.extend({ id: z.uuid(), status: z.enum(['draft', 'posted', 'cancelled']), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
  postedTaxStatus: z.object({ gstRegistered: z.boolean(), qstRegistered: z.boolean(), gstCreditCents: centsSchema, qstCreditCents: centsSchema }).optional(),
});
export const financialAccountSchema = z.object({ id: z.string().min(1), name: z.string().trim().min(1), type: z.enum(['bank', 'cash', 'creditCard', 'other']), currency: z.literal('CAD'), openingDate: financeDate, openingCents: centsSchema, active: z.boolean() });
export const billPaymentSchema = z.object({ id: z.uuid(), billId: z.uuid(), date: financeDate, amountCents: centsSchema.positive(), accountId: z.string(), method: z.string().min(1), reference: z.string().trim().min(1), notes: z.string() });
export const billCreditSchema = z.object({ id: z.uuid(), billId: z.uuid(), date: financeDate, reason: z.string().trim().min(1) });
export const transferSchema = z.object({ id: z.uuid(), date: financeDate, fromId: z.string(), toId: z.string(), amountCents: centsSchema.positive(), reference: z.string().trim().min(1), description: z.string().trim().min(1) });
export const tripInputSchema = z.object({ date: financeDate, vehicleId: z.string().min(1), startKm: centsSchema, endKm: centsSchema, origin: z.string().trim().min(1), destination: z.string().trim().min(1), purpose: z.string().trim().min(1), clientId: z.string(), interventionId: z.string(), business: z.boolean(), notes: z.string() });
export const tripSchema = tripInputSchema.extend({ id: z.uuid(), createdAt: z.iso.datetime() });
export const odometerSchema = z.object({ id: z.uuid(), vehicleId: z.string().min(1), year: z.number().int().min(1900).max(9999), startKm: centsSchema, endKm: centsSchema });
export const thresholdSaleSchema = z.object({ id: z.uuid(), date: financeDate, amountCents: centsSchema, reference: z.string().trim().min(1), notes: z.string().trim().min(1) });
export const financeSchema = z.object({
  bills: z.array(billSchema).default([]), billPayments: z.array(billPaymentSchema).default([]), billCredits: z.array(billCreditSchema).default([]),
  financialAccounts: z.array(financialAccountSchema).default(financialAccountSchema.array().parse([
    { id: 'bank', name: '', type: 'bank', currency: 'CAD', openingDate: '1900-01-01', openingCents: 0, active: true },
    { id: 'cash', name: '', type: 'cash', currency: 'CAD', openingDate: '1900-01-01', openingCents: 0, active: true },
    { id: 'creditCard', name: '', type: 'creditCard', currency: 'CAD', openingDate: '1900-01-01', openingCents: 0, active: true },
  ].map(a => ({ ...a, name: a.id })))),
  transfers: z.array(transferSchema).default([]), trips: z.array(tripSchema).default([]), odometers: z.array(odometerSchema).default([]),
  paymentAccounts: z.record(z.string(), z.string()).default({}), thresholdExcludedInvoiceIds: z.array(z.string()).default([]), thresholdSales: z.array(thresholdSaleSchema).default([]),
  taxFrequency: z.enum(['monthly', 'quarterly', 'annual']).default('quarterly'), thresholdCents: centsSchema.positive().default(3000000),
});
export type BillInput = z.infer<typeof billInputSchema>;
export type Bill = z.infer<typeof billSchema>;
export type FinancialAccount = z.infer<typeof financialAccountSchema>;
export type BillPayment = z.infer<typeof billPaymentSchema>;
export type TripInput = z.infer<typeof tripInputSchema>;
export type FinanceState = z.infer<typeof financeSchema>;
