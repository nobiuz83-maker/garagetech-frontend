import regions from '../addresses/regions.json';
import { z } from 'zod';
import type { GarageSettings, ServicePricing } from './settings.types';
import { addressSchema, isCanada, needsConfirmation, validCanadianPostalCode } from '../addresses/address.utils';
export interface SettingsIssue { path: string; key: string; params?: Record<string, string | number> }

export const settingsValidationLimits = { businessNameMax: 150, legalNameMax: 150 };
export const normalizeTaxNumber = (value: string) => value.replace(/\s/g, '').toUpperCase();
export const normalizeNeq = (value: string) => value.replace(/\s/g, '');
export const validNeq = (value: string) => !value.trim() || /^\d{10}$/.test(normalizeNeq(value));
export const validGst = (value: string) => !value.trim() || /^\d{9}RT\d{4}$/.test(normalizeTaxNumber(value));
export const validQst = (value: string) => !value.trim() || /^\d{10}TQ\d{4}$/.test(normalizeTaxNumber(value));
export const validEmail = (value: string) => !value.trim() || z.email().safeParse(value.trim()).success;
export function validWebsite(value: string) {
  if (!value.trim()) return true;
  try {
    const url = new URL(value.trim());
    return ['http:', 'https:'].includes(url.protocol) && !!url.hostname;
  } catch {
    return false;
  }
}

export function validCanadianPhone(value: string) {
  if (!value.trim()) return true;
  const main = value.trim().replace(/\s*(?:ext\.?|extension|poste|x|#)\s*\d{1,10}$/i, '');
  if (!/^\+?[\d\s().-]+$/.test(main)) return false;
  const digits = main.replace(/\D/g, '');
  const national = digits.length === 11 && digits.startsWith('1') ? digits.slice(1) : digits;
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(national) && (!main.startsWith('+') || digits.length === 11 && digits.startsWith('1'));
}

export const validCents = (value: number) => Number.isSafeInteger(value) && value >= 0;
const validTime = (value: string) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const minutes = (value: string) => {
  const [h, m] = value.split(':').map(Number);
  return h * 60 + m;
};
const dateValid = (value: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
};
export function validateSettings(value: GarageSettings, limits = settingsValidationLimits): SettingsIssue[] {
  const issues: SettingsIssue[] = [];
  const add = (path: string, key: string, params?: SettingsIssue['params']) => issues.push({ path, key, params });
  const g = value.garage;
  for (const [field, max] of [['tradeName', limits.businessNameMax], ['legalName', limits.legalNameMax]] as const) {
    if (!g[field].trim()) add(`garage.${field}`, `${field}Required`); else if (g[field].trim().length > max) add(`garage.${field}`, 'maxLength', { max });
  }
  if (!validEmail(g.email)) add('garage.email', 'email');
  if (!validWebsite(g.website)) add('garage.website', 'website');
  if (!validCanadianPhone(g.phone)) add('garage.phone', 'phone');
  if (!validNeq(g.neq)) add('garage.neq', 'neq', { count: normalizeNeq(g.neq).length });
  if (!validGst(g.gstNumber)) add('garage.gstNumber', /^\d{9}$/.test(normalizeTaxNumber(g.gstNumber)) ? 'gstBnOnly' : 'gst');
  if (!validQst(g.qstNumber)) add('garage.qstNumber', 'qst');
  if (g.logo && !(g.logo.length <= 700000 && /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(g.logo))) add('garage.logo', 'logo');
  if (g.currency !== 'CAD') add('garage.currency', 'currency');
  const a = g.addressDetails;
  if (a) {
    if (!addressSchema.safeParse(a).success) add('garage.addressDetails', 'address');
    else {
      if (a.countryCode && !regions.countryCodes.includes(a.countryCode.toUpperCase())) add('garage.addressDetails.country', 'countryCode');
      if (isCanada(a) && a.postalCode && !validCanadianPostalCode(a.postalCode)) add('garage.addressDetails.postalCode', 'postal');
      if (a.countryCode.toUpperCase() === 'US' && a.postalCode && !/^\d{5}(-\d{4})?$/.test(a.postalCode.trim())) add('garage.addressDetails.postalCode', 'postalUs');
      if (['CA', 'US'].includes(a.countryCode.toUpperCase()) && a.provinceCode && !regions.subdivisions.some(region => region.countryCode === a.countryCode.toUpperCase() && region.code === a.provinceCode.toUpperCase())) add('garage.addressDetails.province', 'province');
      if (needsConfirmation(a)) add('garage.addressDetails', 'addressConfirmation');
    }
  } else if ((g.country.toLowerCase() === 'canada') && g.postalCode && !validCanadianPostalCode(g.postalCode)) add('garage.addressDetails.postalCode', 'postal');
  if (!validCents(value.generalHourlyRateCents)) add('generalHourlyRateCents', 'money');
  for (const [key, amount] of Object.entries(value.pricingAdjustments ?? {})) if (!validCents(amount)) add(`pricingAdjustments.${key}`, 'money');
  const s = value.appointments;
  if (!s.workDays.length || s.workDays.some(day => !Number.isInteger(day) || day < 0 || day > 6) || new Set(s.workDays).size !== s.workDays.length) add('appointments.workDays', 'workDays');
  for (const key of ['openingTime', 'closingTime'] as const) if (!validTime(s[key])) add(`appointments.${key}`, 'time');
  if (validTime(s.openingTime) && validTime(s.closingTime) && s.closingTime <= s.openingTime) add('appointments.closingTime', 'closingTime');
  if (!Number.isInteger(s.defaultDurationMinutes) || s.defaultDurationMinutes <= 0 || s.defaultDurationMinutes > 1439) add('appointments.defaultDurationMinutes', 'duration');
  else if (validTime(s.openingTime) && validTime(s.closingTime) && s.closingTime > s.openingTime && s.defaultDurationMinutes > minutes(s.closingTime) - minutes(s.openingTime)) add('appointments.defaultDurationMinutes', 'durationWindow');
  if (!Number.isInteger(s.intervalMinutes) || s.intervalMinutes < 0 || s.intervalMinutes > 1439) add('appointments.intervalMinutes', 'interval');
  if (s.bookingLeadMinutes !== undefined && (!Number.isInteger(s.bookingLeadMinutes) || s.bookingLeadMinutes < 0 || s.bookingLeadMinutes > 525600)) add('appointments.bookingLeadMinutes', 'leadTime');
  for (const key of ['breakStart', 'breakEnd'] as const) if (s[key] && !validTime(s[key])) add(`appointments.${key}`, 'time');
  if (s.breakStart && !s.breakEnd) add('appointments.breakEnd', 'breakRequired');
  if (s.breakEnd && !s.breakStart) add('appointments.breakStart', 'breakRequired');
  if (validTime(s.breakStart) && validTime(s.breakEnd)) {
    if (s.breakEnd <= s.breakStart) add('appointments.breakEnd', 'breakOrder');
    if (s.breakStart < s.openingTime || s.breakStart >= s.closingTime) add('appointments.breakStart', 'breakWindow');
    if (s.breakEnd > s.closingTime || s.breakEnd <= s.openingTime) add('appointments.breakEnd', 'breakWindow');
  }
  for (const key of ['gst', 'qst'] as const) {
    const tax = value.taxes[key];
    if (!Number.isFinite(tax.ratePercent) || tax.ratePercent < 0 || tax.ratePercent > 100) add(`taxes.${key}.ratePercent`, 'rate');
    if (tax.registered && !g[key === 'gst' ? 'gstNumber' : 'qstNumber'].trim()) add(`garage.${key === 'gst' ? 'gstNumber' : 'qstNumber'}`, `${key}Required`);
    for (const dateKey of ['registrationEffectiveDate', 'rateEffectiveDate'] as const) if (tax[dateKey] && !dateValid(tax[dateKey]!)) add(`taxes.${key}.${dateKey}`, 'date');
  }
  if (!['short', 'long'].includes(value.preferences.dateFormat)) add('preferences.dateFormat', 'preference');
  return issues;
}

export function validateServicePrice(value: ServicePricing): SettingsIssue[] {
  const errors: SettingsIssue[] = [];
  if (!['fixed', 'hourly', 'estimate'].includes(value.method)) errors.push({ path: 'method', key: 'method' });
  if (!validCents(value.fixedPriceCents)) errors.push({ path: 'fixedPriceCents', key: 'money' });
  if (value.hourlyRateCents !== null && !validCents(value.hourlyRateCents)) errors.push({ path: 'hourlyRateCents', key: 'money' });
  if (!Number.isInteger(value.estimatedMinutes) || value.estimatedMinutes <= 0 || value.estimatedMinutes > 1439) errors.push({ path: 'estimatedMinutes', key: 'duration' });
  return errors;
}

export function normalizedSettings(value: GarageSettings): GarageSettings {
  return { ...value, garage: { ...value.garage, tradeName: value.garage.tradeName.trim(), legalName: value.garage.legalName.trim(), email: value.garage.email.trim(), website: value.garage.website.trim(), phone: value.garage.phone.trim(), neq: normalizeNeq(value.garage.neq), gstNumber: normalizeTaxNumber(value.garage.gstNumber), qstNumber: normalizeTaxNumber(value.garage.qstNumber), ...(value.garage.addressDetails ? { addressDetails: { ...value.garage.addressDetails, countryCode: value.garage.addressDetails.countryCode.toUpperCase(), provinceCode: value.garage.addressDetails.provinceCode.toUpperCase() } } : {}) } };
}

export class SettingsValidationError extends Error {
  issues: SettingsIssue[]; constructor(issues: SettingsIssue[]) {
    super('settingsInvalid');
    this.issues = issues;
  }
}
