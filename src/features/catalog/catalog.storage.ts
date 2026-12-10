import { z } from 'zod';
import { getActiveCompanyId } from '../companies/companySelection';
import seed from './catalog.seed.json';
import type { CustomServiceInput, GarageService, ServiceCategory } from './catalog.types';
export const CATALOG_STORAGE_KEY = 'garagetech.serviceCatalog.v1';
export const serviceCategories: ServiceCategory[] = seed.categories;
const predefined: GarageService[] = seed.services;
export const isServerCatalogEnabled = import.meta.env.VITE_WORKFLOW_API === 'true';
let serverOverrides: { companyId: string; services: GarageService[] } | null = null;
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
  const activeCompanyId = getActiveCompanyId();
  const overrides = isServerCatalogEnabled
    ? serverOverrides?.companyId === activeCompanyId ? serverOverrides.services : null
    : readOverrides();
  if (overrides === null) throw new Error('catalogLoading');
  const merged = predefined.map(service => ({ ...service, ...overrides.find(s => s.id === service.id), id: service.id, code: service.code, custom: false }));
  return [...merged, ...overrides.filter(s => s.custom && !predefined.some(p => p.id === s.id))];
}

export function replaceServerCatalogOverrides(companyId: string, services: GarageService[]): void {
  serverOverrides = { companyId, services };
}

export function upsertServerCatalogOverride(service: GarageService): void {
  if (serverOverrides === null || serverOverrides.companyId !== getActiveCompanyId()) throw new Error('catalogLoading');
  serverOverrides = {
    ...serverOverrides,
    services: [...serverOverrides.services.filter((existingService) => existingService.id !== service.id), service],
  };
}

export function clearServerCatalogOverrides(): void {
  serverOverrides = null;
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

export interface CustomServiceIssue { field: 'nameFr' | 'nameEn' | 'categoryId'; code: 'nameRequired' | 'duplicate' | 'categoryRequired' }

export function getCustomServiceIssues(input: CustomServiceInput, services: GarageService[], exceptId?: string): CustomServiceIssue[] {
  const issues: CustomServiceIssue[] = [];
  if (!input.nameFr.trim() && !input.nameEn.trim()) {
    issues.push({ field: 'nameFr', code: 'nameRequired' }, { field: 'nameEn', code: 'nameRequired' });
  }
  if (!categoryIds.has(input.categoryId)) issues.push({ field: 'categoryId', code: 'categoryRequired' });
  for (const field of ['nameFr', 'nameEn'] as const) if (input[field].trim() && services.some(service => service.id !== exceptId && [service.nameFr, service.nameEn].some(name => name && normalizeSearch(name) === normalizeSearch(input[field])))) issues.push({ field, code: 'duplicate' });
  return issues;
}
function validateCustom(input: CustomServiceInput, exceptId?: string): CustomServiceInput {
  const clean = { ...input, nameFr: input.nameFr.trim(), nameEn: input.nameEn.trim() };
  const issue = getCustomServiceIssues(clean, getAllServices(), exceptId)[0];
  if (issue) throw new Error(issue.code);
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

export function updateService(id: string, input: CustomServiceInput): GarageService {
  const existing = getServiceById(id);
  if (!existing) throw new Error('serviceMissing');
  const clean = validateCustom(input, id);
  const updated = { ...existing, ...clean, categoryIds: [...new Set([clean.categoryId, ...existing.categoryIds.filter(category => category !== existing.categoryId)])], keywords: clean.keywords ?? existing.keywords };
  writeOverrides([...readOverrides().filter(service => service.id !== id), updated]);
  return updated;
}

export function updateCustomService(id: string, input: CustomServiceInput): GarageService {
  if (!getServiceById(id)?.custom) throw new Error('customOnly');
  return updateService(id, input);
}
// Predefined entries use overrides; their permanent identifiers and codes never change.
export function setServiceActive(id: string, active: boolean): void {
  const service = getServiceById(id);
  if (!service) throw new Error('serviceMissing');
  writeOverrides([...readOverrides().filter(s => s.id !== id), { ...service, active }]);
}

export const deactivateService = (id: string) => setServiceActive(id, false);
