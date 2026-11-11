import type { AddressProvider, AddressSuggestion, LocationQuery } from './address.types';
import { emptyAddress, normalizeAddress } from './address.utils';

// The API key is public client configuration, never a server secret.
export function createGeoapifyProvider(apiKey: string, request: typeof fetch = (...args) => fetch(...args)): AddressProvider {
  return { async search(query: LocationQuery): Promise<AddressSuggestion[]> {
    if (query.text.trim().length < 3) return [];
    if (!apiKey.trim()) throw new Error('missingKey');
    const url = new URL('https://api.geoapify.com/v1/geocode/autocomplete');
    const country = query.countryCode?.toLowerCase();
    url.search = new URLSearchParams({ text: query.text.trim(), format: 'json', limit: '5',
      lang: query.language.startsWith('en') ? 'en' : 'fr', apiKey,
      bias: country && country !== 'ca' ? `countrycode:${country}` : 'countrycode:ca|proximity:-72.75,46.57',
    }).toString();
    if (query.type) url.searchParams.set('type', query.type);
    // State lookups belong to the selected country; address and city searches remain international.
    if (query.type === 'state' && country) url.searchParams.set('filter', `countrycode:${country}`);
    let response: Response;
    try { response = await request(url.toString(), { signal: query.signal }); }
    catch (error) { if (query.signal?.aborted) throw error; throw new Error('network', { cause: error }); }
    if (!response.ok) throw new Error(response.status === 401 || response.status === 403 ? 'invalidKey' : response.status === 429 ? 'rateLimit' : 'network');
    let data: unknown;
    try { data = await response.json(); } catch { throw new Error('network'); }
    if (!data || typeof data !== 'object' || !('results' in data) || !Array.isArray(data.results)) throw new Error('network');
    const seen = new Set<string>();
    const results: AddressSuggestion[] = [];
    for (const raw of data.results) {
      if (!raw || typeof raw !== 'object') continue;
      const p = raw as Record<string, unknown>;
      const field = (name: string) => typeof p[name] === 'string' ? p[name] as string : '';
      const address = normalizeAddress({ ...emptyAddress(), formatted: field('formatted'), houseNumber: field('housenumber'), street: field('street'), city: field('city'), province: field('state'), postalCode: field('postcode'), country: field('country'), countryCode: field('country_code').toUpperCase(), provinceCode: field('state_code'),
        latitude: typeof p.lat === 'number' && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 ? p.lat : undefined,
        longitude: typeof p.lon === 'number' && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180 ? p.lon : undefined,
        source: 'geoapify', manualConfirmed: false,
      });
      if (query.type === 'city' && !address.city || query.type === 'state' && !address.province) continue;
      const label = query.type === 'city' ? [address.city, address.province, address.country].filter(Boolean).join(', ')
        : query.type === 'state' ? [address.province, address.country].filter(Boolean).join(', ')
        : address.formatted || [field('address_line1'), field('address_line2')].filter(Boolean).join(', ');
      if (!label) continue;
      const identity = [label, address.countryCode, address.provinceCode].join('|');
      if (seen.has(identity)) continue;
      seen.add(identity);
      results.push({ id: field('place_id') || identity, label, address: { ...address, formatted: address.formatted || label } });
      if (results.length === 5) break;
    }
    return results;
  } };
}
export const addressProvider = createGeoapifyProvider(import.meta.env.VITE_GEOAPIFY_API_KEY ?? '');
