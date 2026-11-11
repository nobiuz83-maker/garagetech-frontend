import { z } from 'zod';
import { documentKinds, lineKinds, paymentMethods, approvalMethods } from './commercial.types';
import type { CommercialDocument, CommercialState } from './commercial.types';
const cents = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine(v => !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v);
const optionalDate = z.union([z.literal(''), date]);
const tax = z.object({ registered: z.boolean(), ratePercent: z.number().min(0).max(100), registrationEffectiveDate: optionalDate.optional(), rateEffectiveDate: optionalDate.optional() });
export const lineSchema = z.object({ id: z.string().min(1), type: z.enum(lineKinds), description: z.string().trim().min(1), quantity: z.number().positive().finite(), unit: z.string(), unitPriceCents: cents, discountCents: cents, gst: z.boolean(), qst: z.boolean(), taxReason: z.string(), productId: z.string(), serviceId: z.string(), costCents: cents });
export const draftSchema = z.object({ amendmentOf: z.string().optional(), clientId: z.string().min(1), vehicleId: z.string().min(1), appointmentId: z.string(), interventionId: z.string(), date, dueDate: optionalDate, mileage: cents.nullable(), technician: z.string(), problem: z.string(), proposedWork: z.string(), diagnosis: z.string(), performedWork: z.string(), actualMinutes: cents, recommendations: z.string(), terms: z.string(), internalNotes: z.string(), lines: z.array(lineSchema).min(1) }).refine(v => !v.dueDate || v.dueDate >= v.date);
const documentSchema: z.ZodType<CommercialDocument> = z.lazy(() => z.object({
  ...draftSchema.shape, frozenTotals: totalsSchema.optional(), id: z.string().min(1), kind: z.enum(documentKinds), number: z.string().min(1), status: z.string(), revision: cents.positive(), sourceId: z.string(),
  taxes: z.object({ gst: tax, qst: tax }), seller: z.object({ tradeName: z.string(), legalName: z.string(), currency: z.literal('CAD') }).passthrough(),
  customer: z.object({ id: z.string(), firstName: z.string(), lastName: z.string() }).passthrough(), vehicle: z.object({ id: z.string(), clientId: z.string(), make: z.string(), model: z.string() }).passthrough(),
  approvals: z.array(z.object({ id: z.string(), timestamp: z.iso.datetime(), name: z.string().min(1), method: z.enum(approvalMethods), comment: z.string(), proof: z.string(), revision: cents, snapshot: documentSchema })),
  revisions: z.array(z.object({ revision: cents, timestamp: z.iso.datetime(), snapshot: documentSchema, reason: z.string().min(1) })),
  createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(),
})) as unknown as z.ZodType<CommercialDocument>;
const paymentFields = { id: z.string().min(1), date, amountCents: cents.positive(), method: z.enum(paymentMethods), reference: z.string(), notes: z.string(), actor: z.string() };
const signedCents = z.number().int().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER);
const totalsSchema = z.object({ lines: z.array(z.object({ id: z.string(), netCents: signedCents })), subtotalCents: signedCents, discountCents: cents, gstBaseCents: signedCents, qstBaseCents: signedCents, gstCents: signedCents, qstCents: signedCents, totalCents: cents });
export const commercialSchema = z.object({
  version: z.literal(1), documents: z.array(documentSchema),
  payments: z.array(z.object({ ...paymentFields, invoiceId: z.string() })),
  refunds: z.array(z.object({ ...paymentFields, paymentId: z.string(), reason: z.string().trim().min(1), creditNoteId: z.string() })),
  creditNotes: z.array(z.object({ id: z.string(), number: z.string().min(1), invoiceId: z.string(), date, reason: z.string().trim().min(1), lines: z.array(lineSchema).min(1), taxes: z.object({ gst: tax, qst: tax }), totalCents: cents.positive(), totals: totalsSchema })),
  sequences: z.array(z.object({ kind: z.enum([...documentKinds, 'creditNote']), year: cents, value: cents })),
  audit: z.array(z.object({ id: z.string(), documentId: z.string(), timestamp: z.iso.datetime(), action: z.string(), detail: z.string() })),
  prefixes: z.object({ estimate: z.string().regex(/^[A-Z0-9-]{1,12}$/), workOrder: z.string().regex(/^[A-Z0-9-]{1,12}$/), invoice: z.string().regex(/^[A-Z0-9-]{1,12}$/), creditNote: z.string().regex(/^[A-Z0-9-]{1,12}$/) }),
}) as z.ZodType<CommercialState>;
