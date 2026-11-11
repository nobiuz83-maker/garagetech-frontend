import { z } from 'zod';
import regions from './regions.json';
import type { Address } from './address.types';
export const addressSchema = z.object({
  formatted: z.string(), houseNumber: z.string(), street: z.string(), city: z.string(), province: z.string(),
  postalCode: z.string(), country: z.string(), countryCode: z.string(), provinceCode: z.string(),
  latitude: z.number().min(-90).max(90).optional(), longitude: z.number().min(-180).max(180).optional(),
  source: z.enum(['geoapify', 'manual']).optional(), manualConfirmed: z.boolean().optional(),
});
export function emptyAddress(formatted = ''): Address {
  return { formatted, houseNumber: '', street: '', city: '', province: '', postalCode: '', country: '', countryCode: '', provinceCode: '' };
}
export function normalizePostalCode(value: string): string {
  const compact = value.replace(/\s/g, '').toUpperCase();
  return compact.length === 6 ? `${compact.slice(0, 3)} ${compact.slice(3)}` : value.trim().toUpperCase();
}
export function validCanadianPostalCode(value: string): boolean {
  return /^[ABCEGHJ-NPRSTVXY]\d[ABCEGHJ-NPRSTV-Z] ?\d[ABCEGHJ-NPRSTV-Z]\d$/i.test(value.trim());
}
export function isCanada(address: Address): boolean {
  return address.countryCode.toUpperCase() === 'CA' || !address.countryCode && /^canada$/i.test(address.country.trim());
}
export function hasAddress(address: Address): boolean {
  return [address.formatted, address.houseNumber, address.street, address.city, address.province, address.postalCode, address.country].some(value => value.trim());
}
export function incompleteAddress(address: Address): boolean {
  return !address.houseNumber || !address.street || !address.city || !address.country;
}
export function needsConfirmation(address?: Address): boolean {
  return !!address && hasAddress(address) && !address.manualConfirmed && (address.source === 'manual' || address.source === 'geoapify' && incompleteAddress(address));
}
export function validateAddress(address?: Address): void {
  if (!address) return;
  if (!addressSchema.safeParse(address).success) throw new Error('addressInvalid');
  if (isCanada(address) && address.postalCode && !validCanadianPostalCode(address.postalCode)) throw new Error('postalInvalid');
  if (needsConfirmation(address)) throw new Error('addressConfirmation');
}
export function normalizeAddress(address: Address): Address {
  return { ...address, postalCode: isCanada(address) ? normalizePostalCode(address.postalCode) : address.postalCode };
}
export function manualEdit(address: Address, changes: Partial<Address>): Address {
  return { ...address, ...changes, source: 'manual', manualConfirmed: false, latitude: undefined, longitude: undefined };
}
export function addressLine(address: Address): string {
  return [address.houseNumber, address.street].filter(Boolean).join(' ');
}
export function formatAddress(address: Address): string {
  return [addressLine(address), address.city, address.province, address.postalCode, address.country].filter(Boolean).join(', ');
}
const countryNames = new Map<string, Map<string, string>>();
export function countryName(code: string, language: string): string {
  let names = countryNames.get(language);
  if (!names) {
    const display = new Intl.DisplayNames([language], { type: 'region' });
    names = new Map(regions.countryCodes.map(code => [code, display.of(code) ?? code]));
    countryNames.set(language, names);
  }
  return names.get(code) ?? code;
}
export function inferCountryCode(name: string): string {
  const key = name.trim().toLocaleLowerCase();
  if (!key) return ''; 
  return regions.countryCodes.find(code => ['fr-CA', 'en-CA'].some(language => countryName(code, language).toLocaleLowerCase() === key)) ?? '';
}
