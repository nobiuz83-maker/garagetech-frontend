// @vitest-environment jsdom
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import i18n from '../../app/i18n';
import { createTestStorage } from '../../test/storage';
import ServiceAutocomplete from './ServiceAutocomplete';
import { addCustomService, getAllServices, getServiceById } from './catalog.storage';
import AppointmentsPage from '../appointments/AppointmentsPage';
import { addClient } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { getAppointments } from '../service/service.storage';
vi.mock('@mui/icons-material', () => ({ Add: () => null, Delete: () => null, Edit: () => null }));

beforeEach(async () => {
  vi.stubGlobal('localStorage', createTestStorage());
  await i18n.changeLanguage('fr-CA');
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
function Harness({ initialId }: { initialId?: string }) {
  const [id, setId] = useState(initialId);
  return <><ServiceAutocomplete serviceId={id} onChange={service => setId(service?.id)} error /><output data-testid="selected">{id}</output></>;
}
it('lists grouped services and filters French, English, unaccented and category queries', async () => {
  const user = userEvent.setup(); render(<Harness />);
  const input = screen.getByRole('combobox', { name: /Type de service/ });
  await user.click(input);
  expect(await screen.findByRole('option', { name: 'Vérification générale' })).toBeTruthy();
  expect(screen.getByText('Système de freinage')).toBeTruthy();
  for (const query of ['ÉQUILIBRAGE', 'equilibrage', 'wheel balancing']) {
    fireEvent.change(input, { target: { value: query } });
    expect(await screen.findByRole('option', { name: 'Équilibrage des roues' })).toBeTruthy();
  }
  await user.keyboard('{Escape}');
  await user.click(screen.getByRole('combobox', { name: 'Filtrer les services par catégorie' }));
  await user.click(screen.getByRole('option', { name: 'Système de freinage' }));
  await user.clear(input); await user.type(input, 'ABS');
  expect(await screen.findByRole('option', { name: 'Diagnostic ABS' })).toBeTruthy();
  expect(screen.queryByRole('option', { name: 'Équilibrage des roues' })).toBeNull();
});
it('selects by keyboard, updates the selected language without changing the ID, and clears with required validation', async () => {
  const user = userEvent.setup(); render(<Harness />);
  expect(screen.getByText('Sélectionnez un type de service.')).toBeTruthy();
  const input = screen.getByRole('combobox', { name: /Type de service/ });
  await user.type(input, 'Vérification générale');
  await user.keyboard('{ArrowDown}{Enter}');
  expect(screen.getByTestId('selected').textContent).toBe('GENERAL_INSPECTION');
  await act(async () => { await i18n.changeLanguage('en-CA'); });
  expect((screen.getByRole('combobox', { name: /Service type/ }) as HTMLInputElement).value).toBe('General inspection');
  expect(screen.getByTestId('selected').textContent).toBe('GENERAL_INSPECTION');
  await user.click(screen.getByRole('button', { name: 'Clear selection' }));
  expect(screen.getByTestId('selected').textContent).toBe('');
  expect(screen.getByText('Select a service type.')).toBeTruthy();
});
it('creates a custom service in a dialog, auto-selects it, and restores it on remount with name fallback', async () => {
  const user = userEvent.setup(); const view = render(<Harness />);
  await user.type(screen.getByRole('combobox', { name: /Type de service/ }), 'Nettoyage de remorque');
  await user.click(await screen.findByRole('option', { name: 'Ajouter un nouveau service : Nettoyage de remorque' }));
  const dialog = screen.getByRole('dialog');
  expect((within(dialog).getByLabelText('Nom français') as HTMLInputElement).value).toBe('Nettoyage de remorque');
  await user.click(within(dialog).getByRole('combobox', { name: /Catégorie/ }));
  await user.click(screen.getByRole('option', { name: 'Services mobiles' }));
  await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  const service = getAllServices().find(s => s.custom)!;
  expect(service.categoryId).toBe('mobile');
  expect(screen.getByTestId('selected').textContent).toBe(service.id);
  view.unmount();
  await i18n.changeLanguage('en-CA');
  render(<Harness initialId={service.id} />);
  expect((screen.getByRole('combobox', { name: /Service type/ }) as HTMLInputElement).value).toBe('Nettoyage de remorque');
  expect(getServiceById(service.id)?.nameEn).toBe('');
});
it('shows a translated error for duplicate names without selecting or persisting a second service', async () => {
  const user = userEvent.setup();
  addCustomService({ nameFr: 'Nettoyage spécial', nameEn: 'Special cleaning', categoryId: 'other' });
  render(<Harness />);
  await user.type(screen.getByRole('combobox', { name: /Type de service/ }), 'Nouvelle tâche');
  await user.click(await screen.findByRole('option', { name: /Ajouter un nouveau service : Nouvelle tâche/ }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText('Nom français'), { target: { value: '  NETTOYAGE SPÉCIAL  ' } });
  await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  expect(within(dialog).getByText(i18n.t('catalog:duplicate')).textContent).toContain('existe déjà');
  expect(within(dialog).queryByRole('alert')).toBeNull();
  expect(getAllServices().filter(s => s.custom)).toHaveLength(1);
  expect(screen.getByTestId('selected').textContent).toBe('');
});
it('edits a legacy appointment, preserves original data, then replaces its label with a catalog selection', async () => {
  const user = userEvent.setup();
  const client = addClient({ firstName: 'Ada', lastName: 'Test', phone: '', email: '' }, { make: 'Toyota', model: 'Yaris', year: 2020, vin: '', licensePlate: '' });
  const legacy = { id: 'old', clientId: client.id, vehicleId: getVehicles()[0].id, date: '2026-11-11', startTime: '09:00', endTime: '10:00', serviceType: 'Ancien service libre', description: 'Original work', notes: 'Keep notes', address: '123 Test', status: 'scheduled', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' };
  const raw = JSON.stringify([legacy]); localStorage.setItem('garagetech.appointments', raw);
  render(<AppointmentsPage />);
  expect(localStorage.getItem('garagetech.appointments')).toBe(raw);
  await user.click(screen.getByRole('button', { name: 'Modifier' }));
  let dialog = screen.getByRole('dialog');
  expect((within(dialog).getByRole('combobox', { name: /Type de service/ }) as HTMLInputElement).value).toBe(legacy.serviceType);
  fireEvent.change(within(dialog).getByLabelText(/Description des travaux/), { target: { value: 'Updated work' } });
  await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  expect(getAppointments()[0].serviceType).toBe(legacy.serviceType);
  await user.click(await screen.findByRole('button', { name: 'Modifier' }));
  dialog = screen.getByRole('dialog');
  const input = within(dialog).getByRole('combobox', { name: /Type de service/ });
  await user.clear(input); await user.type(input, 'Key programming');
  await user.click(await screen.findByRole('option', { name: 'Programmation de clé' }));
  await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  const saved = getAppointments()[0];
  expect(saved.serviceId).toBe('KEY_PROGRAMMING');
  expect(saved.description).toBe('Updated work');
  expect(saved.createdAt).toBe(legacy.createdAt);
  expect(saved.address).toBe(legacy.address);
  expect(saved.notes).toBe(legacy.notes);
  expect(getAppointments()).toHaveLength(1);
});
