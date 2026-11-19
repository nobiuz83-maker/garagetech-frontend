import { z } from 'zod';
import { ApiError, requestApi } from '../../app/api/httpClient';
import { workflowHeaders } from '../interventions/intervention.repository';

const cents = z.number().int().nonnegative().safe();
const optionalHistoricalText = z.string().nullable();
const invoiceDetailsSchema = z.object({
  sellerLegalName: optionalHistoricalText, sellerAddress: optionalHistoricalText, sellerPhone: optionalHistoricalText,
  sellerEmail: optionalHistoricalText, gstNumber: optionalHistoricalText, qstNumber: optionalHistoricalText,
  customerAddress: optionalHistoricalText, customerPhone: optionalHistoricalText, customerEmail: optionalHistoricalText,
  vehicleVin: optionalHistoricalText, vehiclePlate: optionalHistoricalText,
  paymentTerms: optionalHistoricalText,
  sellerLogo: optionalHistoricalText.optional(), invoicePrefix: optionalHistoricalText.optional(),
  commercialNotes: optionalHistoricalText.optional(), thankYouMessage: optionalHistoricalText.optional(),
  warrantyTerms: optionalHistoricalText.optional(),
  sellerWebsite: optionalHistoricalText.optional(), sellerSecondaryPhone: optionalHistoricalText.optional(),
  sellerNeq: optionalHistoricalText.optional(), paymentDueDays: z.number().int().nonnegative().nullable().optional(),
  documentLanguage: z.enum(['fr-CA', 'en-CA']).optional(),
});
const invoicePartSchema = z.object({
  id: z.uuid(), productId: z.uuid(), sku: z.string(), nameFr: z.string(), nameEn: z.string().nullable(),
  quantityUnits: z.number().int().positive().safe(), unitPriceCents: cents, totalCents: cents,
});
const invoiceDocumentSchema = z.object({ sellerName: z.string(), customerName: z.string(), vehicleDescription: z.string(),
  details: invoiceDetailsSchema.optional(),
  parts: z.array(invoicePartSchema).optional(),
  intervention: z.object({ id: z.uuid(), description: z.string(), laborHours: z.string(), laborRateCents: cents }) });
const invoiceSnapshotSchema = z.discriminatedUnion('schemaVersion', [
  z.object({ schemaVersion: z.literal(1), gstRate: z.number().int(), qstRate: z.number().int(), document: invoiceDocumentSchema }),
  z.object({ schemaVersion: z.literal(2), gstRate: z.number().int(), qstRate: z.number().int(), document: invoiceDocumentSchema.extend({ details: invoiceDetailsSchema }) }),
  z.object({ schemaVersion: z.literal(3), gstRate: z.number().int(), qstRate: z.number().int(), document: invoiceDocumentSchema.extend({ details: invoiceDetailsSchema, parts: z.array(invoicePartSchema) }) }),
]);
const invoiceSchema = z.object({
  id: z.uuid(), interventionId: z.uuid(), number: z.number().int().positive(), subtotalCents: cents,
  gstCents: cents, qstCents: cents, totalCents: cents, issuedAt: z.string(),
  snapshot: invoiceSnapshotSchema,
});
const detailSchema = invoiceSchema.extend({ paidCents: cents, balanceCents: cents,
  payments: z.array(z.object({ id: z.uuid(), amountCents: cents, method: z.string(), paidAt: z.string() })) });
const previewSchema = z.object({ interventionId: z.uuid(), subtotalCents: cents, gstCents: cents,
  qstCents: cents, totalCents: cents, previewHash: z.string().regex(/^[a-f0-9]{64}$/),
  snapshot: invoiceSnapshotSchema });
export type ServerInvoice = z.infer<typeof invoiceSchema>;
export type ServerInvoiceDetail = z.infer<typeof detailSchema>;
export type ServerInvoicePreview = z.infer<typeof previewSchema>;
export interface IssueInvoiceInput {
  id: string; interventionId: string; gstRate: number; qstRate: number;
  sellerName: string; customerName: string; vehicleDescription: string;
  details: z.infer<typeof invoiceDetailsSchema>;
  previewHash?: string;
}

export async function previewServerInvoice(input: Omit<IssueInvoiceInput, 'id' | 'previewHash'>): Promise<ServerInvoicePreview> {
  const parsed = z.object({ data: previewSchema }).safeParse(await requestApi('/api/v1/invoices/preview', 'POST', input, 'protected', workflowHeaders(crypto.randomUUID())));
  if (!parsed.success || parsed.data.data.interventionId !== input.interventionId) throw new ApiError(200, 'api:invalidResponse');
  return parsed.data.data;
}

export async function listServerInvoices(): Promise<ServerInvoice[]> {
  const invoices: ServerInvoice[] = [];
  let page = 1;
  let lastPage = 1;
  let total: number | undefined;
  do {
    const parsed = z.object({ data: z.array(invoiceSchema), meta: z.object({ currentPage: z.number().int().positive(), lastPage: z.number().int().positive(), total: z.number().int().nonnegative() }) })
      .safeParse(await requestApi(`/api/v1/invoices?page=${page}`, 'GET', undefined, 'protected', workflowHeaders()));
    if (!parsed.success || parsed.data.meta.currentPage !== page || (total !== undefined && (total !== parsed.data.meta.total || lastPage !== parsed.data.meta.lastPage))) throw new ApiError(200, 'api:invalidResponse');
    total = parsed.data.meta.total;
    lastPage = parsed.data.meta.lastPage;
    invoices.push(...parsed.data.data);
    page++;
  } while (page <= lastPage);
  if (invoices.length !== total || new Set(invoices.map(invoice => invoice.id)).size !== invoices.length) throw new ApiError(200, 'api:invalidResponse');
  return invoices;
}

export async function getServerInvoice(id: string): Promise<ServerInvoiceDetail> {
  const parsed = z.object({ data: detailSchema }).safeParse(await requestApi(`/api/v1/invoices/${id}`, 'GET', undefined, 'protected', workflowHeaders()));
  if (!parsed.success || parsed.data.data.id !== id) throw new ApiError(200, 'api:invalidResponse');
  return parsed.data.data;
}

export async function issueServerInvoice(input: IssueInvoiceInput, idempotencyKey: string): Promise<void> {
  const parsed = z.object({ data: z.object({ id: z.uuid() }) }).safeParse(await requestApi('/api/v1/invoices', 'POST', input, 'protected', workflowHeaders(idempotencyKey)));
  if (!parsed.success || parsed.data.data.id !== input.id) throw new ApiError(200, 'api:invalidResponse');
}

export async function recordServerPayment(invoiceId: string, id: string, amountCents: number, method: string, idempotencyKey: string): Promise<void> {
  const parsed = z.object({ data: z.object({ id: z.uuid(), invoiceId: z.uuid(), balanceCents: cents }) })
    .safeParse(await requestApi(`/api/v1/invoices/${invoiceId}/payments`, 'POST', { id, amountCents, method }, 'protected', workflowHeaders(idempotencyKey)));
  if (!parsed.success || parsed.data.data.id !== id || parsed.data.data.invoiceId !== invoiceId) throw new ApiError(200, 'api:invalidResponse');
}
