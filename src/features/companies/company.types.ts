import { z } from 'zod';

const companyDataSchema = z.object({
  schemaVersion: z.literal(1),
  address: z.object({
    line1: z.string().max(200).nullable().optional(),
    line2: z.string().max(200).nullable().optional(),
    city: z.string().max(120).nullable().optional(),
    region: z.string().max(120).nullable().optional(),
    postalCode: z.string().max(32).nullable().optional(),
    country: z.string().length(2).nullable().optional(),
  }).strict().nullable().optional(),
  contact: z.object({
    email: z.string().email().max(254).nullable().optional(),
    phone: z.string().max(40).nullable().optional(),
    website: z.string().url().max(255).nullable().optional(),
  }).strict().nullable().optional(),
  tax: z.object({
    gstNumber: z.string().max(32).nullable().optional(),
    qstNumber: z.string().max(32).nullable().optional(),
  }).strict().nullable().optional(),
}).strict();

export const companySchema = z.object({
  id: z.uuid(),
  displayName: z.string(),
  status: z.enum(['active', 'archived']),
  authorizationVersion: z.number().int().positive(),
  data: companyDataSchema.nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
}).strict();

export type Company = z.infer<typeof companySchema>;
export type CompanyData = z.infer<typeof companyDataSchema>;

export interface CompanyCreationInput {
  displayName: string;
  data?: CompanyData;
}
