import { z } from 'zod';
import { ApiError, requestApi } from '../../app/api/httpClient';
import { workflowHeaders } from '../interventions/intervention.repository';

const optionalText = z.string().nullable();
export const companySettingsSchema = z.object({
  version: z.number().int().nonnegative(), tradeName: z.string(), legalName: optionalText,
  legalForm: z.enum(['sole_proprietorship', 'corporation']), neq: optionalText,
  street: optionalText, city: optionalText, province: optionalText, postalCode: optionalText,
  country: z.string(), phone: optionalText, secondaryPhone: optionalText,
  email: optionalText, website: optionalText, currency: z.literal('CAD'),
  gstRegistered: z.boolean(), gstNumber: optionalText, gstRate: z.number().int().nonnegative(),
  qstRegistered: z.boolean(), qstNumber: optionalText, qstRate: z.number().int().nonnegative(),
  taxEffectiveDate: optionalText, invoicePrefix: z.string(), defaultPaymentTerms: optionalText,
  paymentDueDays: z.number().int().nonnegative().nullable(), notes: optionalText,
  thankYouMessage: optionalText, warrantyTerms: optionalText,
  defaultLanguage: z.enum(['fr-CA', 'en-CA']), logo: optionalText,
});

export type CompanySettings = z.infer<typeof companySettingsSchema>;

function parseSettings(response: unknown): CompanySettings {
  const result = z.object({ data: companySettingsSchema }).safeParse(response);
  if (!result.success) throw new ApiError(200, 'api:invalidResponse');
  return result.data.data;
}

export async function loadCompanySettings(): Promise<CompanySettings> {
  return parseSettings(await requestApi('/api/v1/invoices/company-settings', 'GET', undefined, 'protected', workflowHeaders()));
}

export async function saveCompanySettings(settings: CompanySettings): Promise<CompanySettings> {
  return parseSettings(await requestApi('/api/v1/invoices/company-settings', 'PUT', settings, 'protected', workflowHeaders(crypto.randomUUID())));
}

export async function uploadCompanyLogo(file: File, logo: string): Promise<CompanySettings> {
  if (file.size > 500000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new ApiError(422, 'api:validation', { logo: ['LOGO_INVALID'] });
  }
  const current = await loadCompanySettings();
  return saveCompanySettings({ ...current, logo });
}
