// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTestStorage } from '../../test/storage';
import { createGeoapifyProvider } from './geoapify.service';
import { emptyAddress, manualEdit, normalizeAddress, normalizePostalCode, validCanadianPostalCode, validateAddress } from './address.utils';
import { getSettings, saveSettings } from '../settings/settings.storage';
import { addClient, getClients, updateClient } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { getAppointments, saveAppointment, saveIntervention, getInterventions } from '../service/service.storage';
export const geoResult = { place_id: 'place-1', formatted: '123 Rue Test, Shawinigan, QC G9N 1A1, Canada', housenumber: '123', street: 'Rue Test', city: 'Shawinigan', state: 'Québec', state_code: 'QC', postcode: 'g9n1a1', country: 'Canada', country_code: 'ca', lat: 46.57, lon: -72.75 };
const response = (results: unknown[]) => ({ ok: true, json: async () => ({ results }) }) as Response;
beforeEach(() => vi.stubGlobal('localStorage', createTestStorage()));
afterEach(() => vi.unstubAllGlobals());
describe('provider adapter', () => {
  it('requests five localized suggestions with Canadian/Quebec bias and maps all fields without inventing absent data', async () => {
    const request = vi.fn().mockResolvedValue(response([geoResult, geoResult, { place_id: 'partial', formatted: 'Some street' }]));
    const controller = new AbortController();
    const options = await createGeoapifyProvider('public-test-key', request).search({ text: '123 Test', language: 'fr-CA', signal: controller.signal });
    const url = new URL(request.mock.calls[0][0]);
    expect(url.protocol).toBe('https:'); expect(url.searchParams.get('limit')).toBe('5');
    expect(url.searchParams.get('lang')).toBe('fr'); expect(url.searchParams.get('bias')).toContain('countrycode:ca');
    expect(url.searchParams.get('bias')).toContain('proximity:'); expect(url.searchParams.has('filter')).toBe(false);
    expect(request.mock.calls[0][1].signal).toBe(controller.signal);
    expect(options).toHaveLength(2); expect(options[0].address).toMatchObject({ houseNumber: '123', street: 'Rue Test', city: 'Shawinigan', province: 'Québec', provinceCode: 'QC', countryCode: 'CA', postalCode: 'G9N 1A1', latitude: 46.57, longitude: -72.75 });
    expect(options[1].address.city).toBe(''); expect(options[1].address.latitude).toBeUndefined();
  });
  it('searches international cities and country-specific subdivisions and distinguishes cities with the same name', async () => {
    const request = vi.fn().mockResolvedValue(response([{ ...geoResult, city: 'Paris', state: 'Île-de-France', country: 'France', country_code: 'fr' }, { ...geoResult, place_id: 'other', city: 'Paris', state: 'Texas', country: 'United States', country_code: 'us' }]));
    const provider = createGeoapifyProvider('public-test-key', request);
    const cities = await provider.search({ text: 'Paris', type: 'city', language: 'en-CA', countryCode: 'FR' });
    let url = new URL(request.mock.calls[0][0]); expect(url.searchParams.get('type')).toBe('city'); expect(url.searchParams.get('lang')).toBe('en'); expect(url.searchParams.get('bias')).toBe('countrycode:fr');
    expect(cities.map(c => c.label)).toEqual(['Paris, Île-de-France, France', 'Paris, Texas, United States']);
    await provider.search({ text: 'Île', type: 'state', language: 'fr-CA', countryCode: 'FR' });
    url = new URL(request.mock.calls[1][0]); expect(url.searchParams.get('type')).toBe('state'); expect(url.searchParams.get('filter')).toBe('countrycode:fr');
  });
  it.each([[401, 'invalidKey'], [403, 'invalidKey'], [429, 'rateLimit'], [500, 'network']])('handles API status %s', async (status, error) => {
    const request = vi.fn().mockResolvedValue({ ok: false, status });
    await expect(createGeoapifyProvider('public-test-key', request).search({ text: '123', language: 'fr-CA' })).rejects.toThrow(String(error));
  });
  it('handles missing keys, short input, network and malformed responses', async () => {
    const request = vi.fn(); const provider = createGeoapifyProvider('', request);
    expect(await provider.search({ text: 'ab', language: 'fr' })).toEqual([]);
    await expect(provider.search({ text: 'abc', language: 'fr' })).rejects.toThrow('missingKey'); expect(request).not.toHaveBeenCalled();
    request.mockRejectedValueOnce(new TypeError('offline'));
    await expect(createGeoapifyProvider('public-test-key', request).search({ text: 'abc', language: 'fr' })).rejects.toThrow('network');
    request.mockResolvedValueOnce({ ok: true, json: async () => ({ wrong: [] }) });
    await expect(createGeoapifyProvider('public-test-key', request).search({ text: 'abc', language: 'fr' })).rejects.toThrow('network');
  });
});
describe('address validation and persistence', () => {
  it.each(['g9n1a1', 'G9N 1A1', 'h2x 1y4'])('accepts Canadian postal code %s and normalizes case and space', input => {
    expect(validCanadianPostalCode(input)).toBe(true); expect(normalizePostalCode(input)).toMatch(/^[A-Z]\d[A-Z] \d[A-Z]\d$/);
  });
  it.each(['D1A 1A1', 'H0O 1A1', '12345', 'H2X', 'W1A 1A1'])('rejects invalid Canadian format %s', input => expect(validCanadianPostalCode(input)).toBe(false));
  it('invalidates coordinates on manual edits, preserves unrelated fields and requires explicit confirmation', () => {
    const original = { ...emptyAddress('Full address'), street: 'Rue Test', city: 'Shawinigan', country: 'Canada', countryCode: 'CA', latitude: 46, longitude: -72, source: 'geoapify' as const };
    const edited = manualEdit(original, { street: 'New street' });
    expect(edited.city).toBe(original.city); expect(edited.latitude).toBeUndefined(); expect(edited.longitude).toBeUndefined();
    expect(() => validateAddress(edited)).toThrow('addressConfirmation');
    expect(() => validateAddress({ ...edited, manualConfirmed: true })).not.toThrow();
    expect(() => validateAddress({ ...edited, manualConfirmed: true, postalCode: 'bad' })).toThrow('postalInvalid');
    expect(normalizeAddress({ ...edited, postalCode: 'g9n1a1' }).postalCode).toBe('G9N 1A1');
  });
  it('preserves legacy garage/client/appointment data and stores new optional addresses in all modules', () => {
    const client = addClient({ firstName: 'Ada', lastName: 'Test', phone: '', email: '' }, { make: 'Toyota', model: 'Yaris', year: 2020, vin: '', licensePlate: '' });
    const clientsRaw = localStorage.getItem('garagetech.clients'); expect(getClients()[0].address).toBeUndefined(); expect(localStorage.getItem('garagetech.clients')).toBe(clientsRaw);
    const address = { ...emptyAddress('123 Anywhere'), source: 'manual' as const, manualConfirmed: true };
    updateClient(client.id, { firstName: client.firstName, lastName: client.lastName, phone: '', email: '', address }); expect(getClients()[0].address).toEqual(address);
    const settings = getSettings(); settings.garage.legalName='Ada Test'; settings.garage.street = 'Legacy address'; saveSettings(settings);
    expect(getSettings().garage.street).toBe('Legacy address'); expect(getSettings().garage.addressDetails).toBeUndefined();
    const appointment = saveAppointment({ clientId: client.id, vehicleId: getVehicles()[0].id, serviceId: 'ENGINE_OIL_CHANGE', serviceType: 'Oil', date: '2026-11-11', startTime: '09:00', endTime: '10:00', description: 'Work', address: '123 Anywhere', addressDetails: address, notes: '', status: 'scheduled' });
    expect(getAppointments()[0].addressDetails).toEqual(address);
    saveIntervention({ clientId: client.id, vehicleId: appointment.vehicleId, appointmentId: appointment.id, startDate: '2026-11-11', endDate: '', description: 'Work', diagnosis: '', parts: [], laborHours: 1, hourlyRate: 80, status: 'planned', notes: '', address: address.formatted, addressDetails: address });
    expect(getInterventions()[0].addressDetails).toEqual(address);
  });
});
