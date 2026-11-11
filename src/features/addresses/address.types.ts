export interface Address {
  formatted: string;
  houseNumber: string;
  street: string;
  city: string;
  province: string;
  postalCode: string;
  country: string;
  countryCode: string;
  provinceCode: string;
  latitude?: number;
  longitude?: number;
  source?: 'geoapify' | 'manual';
  manualConfirmed?: boolean;
}
export interface AddressSuggestion { id: string; label: string; address: Address }
export interface LocationQuery {
  text: string; language: string; countryCode?: string; type?: 'city' | 'state'; signal?: AbortSignal;
}
export interface AddressProvider { search(query: LocationQuery): Promise<AddressSuggestion[]> }
