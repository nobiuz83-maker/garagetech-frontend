import { z } from 'zod';
import seed from './catalog.seed.json';
import type { CustomServiceInput, GarageService, ServiceCategory } from './catalog.types';

export const CATALOG_STORAGE_KEY = 'garagetech.serviceCatalog.v1';
export const serviceCategories: ServiceCategory[] = seed.categories;
const predefined: GarageService[] = seed.services;
const categoryIds = new Set(serviceCategories.map(category => category.id));
const storedSchema = z.array(z.object({
  id: z.string().min(1), code: z.string().min(1), categoryId: z.string(),
  categoryIds: z.array(z.string()).min(1), nameFr: z.string(), nameEn: z.string(),
  keywords: z.array(z.string()), active: z.boolean(), custom: z.boolean(),
  createdAt: z.string().optional(),
}));

// Shared normalization also makes typographic apostrophes and repeated spaces equivalent.
export function normalizeSearch(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[’‘]/g, "'").trim().replace(/\s+/g, ' ').toLowerCase();
}

export function serviceName(service: Pick<GarageService, 'nameFr' | 'nameEn'>, language: string): string {
  return language.startsWith('en') ? service.nameEn || service.nameFr : service.nameFr || service.nameEn;
}

function readOverrides(): GarageService[] {
  try {
    const raw = localStorage.getItem(CATALOG_STORAGE_KEY);
    if (!raw) return [];
    const parsed = storedSchema.parse(JSON.parse(raw));
    if (parsed.some(s => !categoryIds.has(s.categoryId) || s.categoryIds.some(id => !categoryIds.has(id))) || new Set(parsed.map(s => s.id)).size !== parsed.length) throw new Error('invalid');
    return parsed;
  } catch {
    throw new Error('catalogStorage');
  }
}

function writeOverrides(services: GarageService[]) {
  try {
    localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(services));
  } catch {
    throw new Error('catalogStorage');
  }
}

export function getAllServices(): GarageService[] {
  const overrides = readOverrides();
  const merged = predefined.map(service => ({ ...service, active: overrides.find(s => s.id === service.id)?.active ?? service.active }));
  return [...merged, ...overrides.filter(s => s.custom && !predefined.some(p => p.id === s.id))];
}

export const getActiveServices = () => getAllServices().filter(service => service.active);
export const getServiceById = (id: string) => getAllServices().find(service => service.id === id);

export function searchServices(query: string, categoryId?: string): GarageService[] {
  const words = normalizeSearch(query).split(' ').filter(Boolean);
  return getActiveServices().filter(service => {
    if (categoryId && !service.categoryIds.includes(categoryId)) return false;
    const categories = serviceCategories.filter(category => service.categoryIds.includes(category.id));
    const haystack = normalizeSearch([service.nameFr, service.nameEn, service.code, ...service.keywords,
      ...categories.flatMap(category => [category.nameFr, category.nameEn])].join(' '));
    return words.every(word => haystack.includes(word));
  });
}

function validateCustom(input: CustomServiceInput, exceptId?: string): CustomServiceInput {
  const clean = { ...input, nameFr: input.nameFr.trim(), nameEn: input.nameEn.trim() };
  if (!clean.nameFr && !clean.nameEn) throw new Error('nameRequired');
  if (!categoryIds.has(clean.categoryId)) throw new Error('categoryRequired');
  const names = [clean.nameFr, clean.nameEn].filter(Boolean).map(normalizeSearch);
  if (getAllServices().some(s => s.id !== exceptId && [s.nameFr, s.nameEn].some(name => name && names.includes(normalizeSearch(name))))) throw new Error('duplicate');
  return clean;
}

export function addCustomService(input: CustomServiceInput): GarageService {
  const clean = validateCustom(input);
  const id = crypto.randomUUID();
  const service: GarageService = {
    ...clean, id, code: `CUSTOM_${id}`, categoryIds: [clean.categoryId],
    keywords: clean.keywords ?? [], active: true, custom: true, createdAt: new Date().toISOString(),
  };
  writeOverrides([...readOverrides(), service]);
  return service;
}

export function updateCustomService(id: string, input: CustomServiceInput): GarageService {
  const existing = getServiceById(id);
  if (!existing?.custom) throw new Error('customOnly');
  const clean = validateCustom(input, id);
  const updated = { ...existing, ...clean, categoryIds: [clean.categoryId], keywords: clean.keywords ?? existing.keywords };
  writeOverrides(readOverrides().map(service => service.id === id ? updated : service));
  return updated;
}

// Active flags for predefined entries are overrides; seed codes and labels never change.
export function setServiceActive(id: string, active: boolean): void {
  const service = getServiceById(id);
  if (!service) throw new Error('serviceMissing');
  writeOverrides([...readOverrides().filter(s => s.id !== id), { ...service, active }]);
}

export const deactivateService = (id: string) => setServiceActive(id, false);
