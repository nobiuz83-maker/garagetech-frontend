import { z } from 'zod';
export const categorySchema = z.object({
  id: z.uuid(), code: z.string().trim().min(1), parentId: z.uuid().nullable(),
  nameFr: z.string().trim(), nameEn: z.string().trim(), active: z.boolean(),
}).refine(category => !!category.nameFr || !!category.nameEn);
const cents = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const compatibilitySchema = z.object({
  id: z.uuid(), make: z.string().trim().min(1), model: z.string().trim().min(1), generation: z.string(),
  yearFrom: z.number().int().min(1886).max(9999), yearTo: z.number().int().min(1886).max(9999),
  engine: z.string(), notes: z.string(), source: z.string(), verified: z.boolean(),
}).refine(value => value.yearTo >= value.yearFrom && (!value.verified || !!value.source.trim()));
export const productInputSchema = z.object({
  sku: z.string().trim().min(1), name: z.string().trim().min(1), description: z.string(),
  categoryId: z.uuid(), subcategoryId: z.union([z.literal(''), z.uuid()]), brand: z.string(),
  manufacturerPartNumber: z.string(), oemReference: z.string(), alternativeReferences: z.array(z.string()), barcode: z.string(),
  primarySupplierId: z.union([z.literal(''), z.uuid()]), unit: z.string().trim().min(1), kind: z.enum(['stocked', 'consumable', 'nonStocked']),
  purchasePriceCents: cents, salePriceCents: cents, currency: z.literal('CAD'),
  minimumQuantity: z.number().finite().nonnegative(), location: z.string(), notes: z.string(), active: z.boolean(),
  photo: z.string().refine(value => !value || value.length <= 1400000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(value)),
  locksmith: z.object({
    transponderType: z.string(), radioFrequency: z.string(), bladeType: z.string(), fccId: z.string(), icReference: z.string(),
    buttonCount: z.number().int().min(0).max(100).nullable(), remoteType: z.string(), manufacturerCompatibility: z.string(), compatibleYears: z.string(), xhorseReference: z.string(), autelReference: z.string(),
  }),
  compatibilities: z.array(compatibilitySchema).refine(entries => new Set(entries.map(entry => entry.id)).size === entries.length),
});
export const productSchema = productInputSchema.extend({ id: z.uuid(), createdAt: z.iso.datetime(), updatedAt: z.iso.datetime(), priceHistory: z.array(z.object({ timestamp: z.iso.datetime(), purchasePriceCents: cents, salePriceCents: cents })).optional() });
