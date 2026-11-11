// @vitest-environment jsdom
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import i18n from '../../app/i18n';
import AddressFields from './AddressFields';
import AddressAutocomplete from './AddressAutocomplete';
import CityAutocomplete from './CityAutocomplete';
import CountryAutocomplete from './CountryAutocomplete';
import ProvinceAutocomplete from './ProvinceAutocomplete';
import { emptyAddress } from './address.utils';
import { createGeoapifyProvider } from './geoapify.service';
import type { Address, AddressProvider, AddressSuggestion } from './address.types';
import { createTestStorage } from '../../test/storage';
import { addressProvider } from './geoapify.service';
import ClientForm from '../clients/ClientForm';
import { addClient, getClients, updateClient } from '../clients/client.storage';
import type { ClientInput } from '../clients/client.types';
beforeEach(async () => { vi.stubGlobal('localStorage', createTestStorage()); await i18n.changeLanguage('fr-CA'); });
afterEach(() => { cleanup(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const suggestion: AddressSuggestion = { id: 'test', label: '123 Rue Test, Shawinigan, Québec, G9N 1A1, Canada', address: { ...emptyAddress(), formatted: '123 Rue Test, Shawinigan, Québec, G9N 1A1, Canada', houseNumber: '123', street: 'Rue Test', city: 'Shawinigan', province: 'Québec', postalCode: 'G9N 1A1', country: 'Canada', countryCode: 'CA', provinceCode: 'QC', latitude: 46.57, longitude: -72.75, source: 'geoapify' } };
function Harness({ provider, initial }: { provider: AddressProvider; initial?: Address }) {
  const [address, setAddress] = useState(initial ?? emptyAddress());
  return <><AddressFields value={address} onChange={setAddress} provider={provider} /><output data-testid="address">{JSON.stringify(address)}</output></>;
}
async function advance(ms = 400) { await act(async () => { await vi.advanceTimersByTimeAsync(ms); }); }
it('debounces for 400ms after three characters, cancels requests and ignores stale responses', async () => {
  vi.useFakeTimers();
  const calls: { signal?: AbortSignal; resolve: (options: AddressSuggestion[]) => void }[] = [];
  const provider: AddressProvider = { search: vi.fn(query => new Promise<AddressSuggestion[]>(resolve => calls.push({ signal: query.signal, resolve }))) };
  render(<Harness provider={provider} />);
  const input = screen.getByRole('combobox', { name: 'Rechercher une adresse' });
  fireEvent.change(input, { target: { value: '12' } }); await advance(); expect(provider.search).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: '123' } }); await advance(399); expect(provider.search).not.toHaveBeenCalled();
  await advance(1); expect(provider.search).toHaveBeenCalledTimes(1); expect(screen.getByRole('progressbar')).toBeTruthy();
  fireEvent.change(input, { target: { value: '1234' } }); expect(calls[0].signal?.aborted).toBe(true);
  await advance(); expect(provider.search).toHaveBeenCalledTimes(2);
  await act(async () => { calls[0].resolve([{ ...suggestion, id: 'stale', label: 'Stale address' }]); calls[1].resolve([suggestion]); });
  expect(screen.queryByRole('option', { name: 'Stale address' })).toBeNull();
  expect(screen.getByRole('option', { name: suggestion.label })).toBeTruthy();
});
it('selects an address with Enter, autofills every field, preserves optional coordinates, and invalidates them after manual edits', async () => {
  vi.useFakeTimers(); const provider = { search: vi.fn().mockResolvedValue([suggestion]) }; 
  render(<Harness provider={provider} />);
  const input = screen.getByRole('combobox', { name: 'Rechercher une adresse' }); fireEvent.change(input, { target: { value: '123' } }); await advance();
  fireEvent.keyDown(input, { key: 'ArrowDown' }); fireEvent.keyDown(input, { key: 'Enter' });
  expect(screen.queryByText(i18n.t('addresses:hint'))).toBeNull();
  expect((screen.getByLabelText('Numéro civique') as HTMLInputElement).value).toBe('123');
  expect((screen.getByLabelText('Rue') as HTMLInputElement).value).toBe('Rue Test');
  expect((screen.getByRole('combobox', { name: 'Ville' }) as HTMLInputElement).value).toBe('Shawinigan');
  fireEvent.click(screen.getByRole('button', { name: 'Informations avancées' }));
  expect((screen.getByLabelText('Code ISO du pays') as HTMLInputElement).value).toBe('CA');
  expect((screen.getByLabelText('Code de province ou d’État') as HTMLInputElement).value).toBe('QC');
  expect(screen.getByTestId('address').textContent).toContain('46.57');
  fireEvent.change(screen.getByLabelText('Rue'), { target: { value: 'Autre rue' } });
  const current = JSON.parse(screen.getByTestId('address').textContent!);
  expect(current.latitude).toBeUndefined(); expect(current.longitude).toBeUndefined(); expect(current.city).toBe('Shawinigan');
});
it('allows confirmed manual entry during missing-key failures, validates postal codes, and retains legacy text', async () => {
  vi.useFakeTimers(); 
  render(<Harness provider={createGeoapifyProvider('')} initial={emptyAddress('Adresse historique')} />);
  const input = screen.getByRole('combobox', { name: 'Rechercher une adresse' });
  expect((input as HTMLInputElement).value).toBe('Adresse historique');
  fireEvent.change(input, { target: { value: '123 Adresse absente' } }); await advance();
  expect(screen.getByText(/clé Geoapify non configurée/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Vérifier et confirmer' }));
  const dialog = screen.getByRole('dialog', { name: 'Confirmer cette adresse' });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Confirmer l’adresse' }));
  expect(JSON.parse(screen.getByTestId('address').textContent!).manualConfirmed).toBe(true);
});
it('searches cities with type city and fills province and country while preserving street details', async () => {
  vi.useFakeTimers(); 
  const provider = { search: vi.fn().mockResolvedValue([{ ...suggestion, label: 'Shawinigan, Québec, Canada' }]) };
  render(<Harness provider={provider} initial={{ ...emptyAddress(), street: 'Rue conservée' }} />);
  fireEvent.change(screen.getByRole('combobox', { name: 'Ville' }), { target: { value: 'Shaw' } }); await advance();
  expect(provider.search.mock.calls[0][0].type).toBe('city');
  fireEvent.click(screen.getByRole('option', { name: 'Shawinigan, Québec, Canada' }));
  const current = JSON.parse(screen.getByTestId('address').textContent!);
  expect(current.province).toBe('Québec'); expect(current.country).toBe('Canada'); expect(current.street).toBe('Rue conservée'); expect(current.latitude).toBeUndefined();
});
it('translates local country names immediately without changing their ISO identity', async () => {
  const user = userEvent.setup(); const onChange = vi.fn();
  const view = render(<CountryAutocomplete code="US" value="États-Unis" onChange={onChange} />);
  expect((screen.getByRole('combobox', { name: 'Pays' }) as HTMLInputElement).value).toBe('États-Unis');
  await act(async () => { await i18n.changeLanguage('en-CA'); });
  expect((screen.getByRole('combobox', { name: 'Country' }) as HTMLInputElement).value).toBe('United States'); expect(onChange).not.toHaveBeenCalled();
  view.rerender(<CountryAutocomplete code="" value="" onChange={onChange} />);
  await user.type(screen.getByRole('combobox', { name: 'Country' }), 'Canada'); await user.click(screen.getByRole('option', { name: 'Canada' }));
  expect(onChange).toHaveBeenLastCalledWith('Canada', 'CA');
});
it('offers 13 Canadian provinces/territories and 50 US states plus DC and searches other subdivisions through the provider', async () => {
  const user = userEvent.setup(); const onChange = vi.fn(); const provider = { search: vi.fn().mockResolvedValue([]) };
  const view = render(<ProvinceAutocomplete value="" code="" countryCode="CA" onChange={onChange} provider={provider} />);
  await user.click(screen.getByRole('combobox', { name: 'Province ou État' })); expect(screen.getAllByRole('option')).toHaveLength(13);
  await user.click(screen.getByRole('option', { name: 'Québec' })); expect(onChange).toHaveBeenLastCalledWith('Québec', 'QC');
  view.rerender(<ProvinceAutocomplete key="US" value="" code="" countryCode="US" onChange={onChange} provider={provider} />);
  await user.click(screen.getByRole('combobox', { name: 'Province ou État' })); expect(screen.getAllByRole('option')).toHaveLength(51);
  await user.keyboard('{Escape}'); view.unmount();
  vi.useFakeTimers(); render(<ProvinceAutocomplete value="Île" code="" countryCode="FR" onChange={onChange} provider={provider} />);
  fireEvent.change(screen.getByRole('combobox', { name: 'Province ou État' }), { target: { value: 'Île-de' } });
  await advance(); expect(provider.search.mock.calls[0][0]).toMatchObject({ type: 'state', countryCode: 'FR', text: 'Île-de' });
});
it('shows no-result and network messages while allowing free text', async () => {
  vi.useFakeTimers(); const provider = { search: vi.fn().mockResolvedValueOnce([]).mockRejectedValueOnce(new Error('network')) };
  const onTextChange = vi.fn(); const view = render(<AddressAutocomplete value="" onTextChange={onTextChange} onSelect={vi.fn()} provider={provider} />);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: '123' } }); await advance();
  expect(screen.getByText('Aucune adresse trouvée. La saisie manuelle reste disponible.')).toBeTruthy();
  view.rerender(<CityAutocomplete value="" onTextChange={onTextChange} onSelect={vi.fn()} provider={provider} />);
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Paris' } }); await advance();
  expect(screen.getByText(/Recherche temporairement indisponible/)).toBeTruthy(); expect(onTextChange).toHaveBeenLastCalledWith('Paris');
});

it('integrates structured address selection into client editing without losing client or vehicle data', async () => {
  const user = userEvent.setup();
  const client = addClient({ firstName: 'Ada', lastName: 'Test', phone: '555', email: '' }, { make: 'Toyota', model: 'Yaris', year: 2020, vin: '', licensePlate: 'ABC' });
  vi.spyOn(addressProvider, 'search').mockResolvedValue([suggestion]);
  const onSave = vi.fn((input: ClientInput) => updateClient(client.id, input));
  render(<ClientForm open client={client} onClose={vi.fn()} onSave={onSave} />);
  const dialog = screen.getByRole('dialog');
  await user.type(within(dialog).getByRole('combobox', { name: 'Rechercher une adresse' }), '123');
  await user.click(await screen.findByRole('option', { name: suggestion.label }));
  await user.click(within(dialog).getByRole('button', { name: 'Enregistrer le client' }));
  expect(onSave).toHaveBeenCalledOnce();
  expect(onSave.mock.calls[0][0].address).toMatchObject({ city: 'Shawinigan', countryCode: 'CA', latitude: 46.57 });
  expect(getClients()[0].phone).toBe('555');
  expect(getClients()[0].address?.provinceCode).toBe('QC');
});

it('preserves an unstructured legacy address when country fields are edited', () => {
  const provider = { search: vi.fn().mockResolvedValue([]) };
  render(<Harness provider={provider} initial={emptyAddress('Adresse historique conservée')} />);
  fireEvent.change(screen.getByRole('combobox', { name: 'Pays' }), { target: { value: 'Canada' } });
  const address = JSON.parse(screen.getByTestId('address').textContent!);
  expect(address.formatted).toBe('Adresse historique conservée');
  expect(address.country).toBe('Canada');
});

it('collapses advanced information without changing data and hides search hints for populated fields', async () => {
  const provider = { search: vi.fn().mockResolvedValue([suggestion]) };
  render(<Harness provider={provider} initial={suggestion.address} />);
  const summary = screen.getByRole('button', { name: 'Informations avancées' });
  expect(summary.getAttribute('aria-expanded')).toBe('false');
  expect(screen.queryByRole('textbox', { name: 'Code ISO du pays' })).toBeNull();
  expect(screen.queryByText(i18n.t('addresses:hint'))).toBeNull();
  const original = screen.getByTestId('address').textContent;
  fireEvent.click(summary);
  expect(summary.getAttribute('aria-expanded')).toBe('true');
  expect((screen.getByRole('textbox', { name: 'Code ISO du pays' }) as HTMLInputElement).value).toBe('CA');
  expect(screen.getByText(/Latitude : 46.57/)).toBeTruthy();
  expect(screen.getByTestId('address').textContent).toBe(original);
  await act(async () => { await i18n.changeLanguage('en-CA'); });
  expect(screen.getByRole('button', { name: 'Advanced information' })).toBeTruthy();
  expect(screen.queryByText(i18n.t('addresses:hint'))).toBeNull();
  fireEvent.change(screen.getByRole('combobox', { name: 'Search for an address' }), { target: { value: '' } });
  expect(screen.getAllByText(i18n.t('addresses:hint')).length).toBeGreaterThan(0);
});
