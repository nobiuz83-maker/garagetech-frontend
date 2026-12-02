// @vitest-environment jsdom
import { cleanup, render, screen, within, fireEvent } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import i18n from '../../app/i18n';
import { createTestStorage } from '../../test/storage';
import { addClient } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import AppointmentsPage from '../appointments/AppointmentsPage';
import InterventionsPage from '../interventions/InterventionsPage';
import VehicleHistory from '../vehicles/VehicleHistory';
import { getAppointments, getInterventions, saveAppointment } from './service.storage';
vi.mock('@mui/icons-material', () => ({ Add: () => null, Delete: () => null, Edit: () => null }));
beforeEach(async () => {
  vi.stubGlobal('localStorage', createTestStorage());
  await i18n.changeLanguage('fr-CA');
  addClient({ firstName: 'Ada', lastName: 'Test', phone: '', email: '' }, { make: 'Toyota', model: 'Yaris', year: 2020, vin: '', licensePlate: 'ABC' });
});
afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
async function selectOwner(user: ReturnType<typeof userEvent.setup>, dialog: HTMLElement) {
  await user.click(within(dialog).getByRole('combobox', { name: /Client/ }));
  await user.click(await screen.findByRole('option', { name: 'Ada Test' }));
  await user.click(within(dialog).getByRole('combobox', { name: /Véhicule/ }));
  await user.click(await screen.findByRole('option', { name: /Toyota Yaris/ }));
}
it('creates, edits, cancels and deletes through the appointment UI', async () => {
  const user = userEvent.setup(); render(<AppointmentsPage />);
  await user.click(screen.getByRole('button', { name: 'Ajouter un rendez-vous' }));
  const dialog = screen.getByRole('dialog');
  await selectOwner(user, dialog);
  fireEvent.change(within(dialog).getByLabelText(/^Date/), { target: { value: '2027-01-12' } });
  await user.type(within(dialog).getByRole('combobox', { name: /Type de service/ }), 'Oil');
  await user.click(await screen.findByRole('option', { name: "Changement d'huile moteur" }));
  await user.type(within(dialog).getByLabelText(/Description des travaux/), 'Change filter');
  await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  expect(getAppointments()[0].description).toBe('Change filter');
  await user.click(await screen.findByRole('button', { name: 'Modifier' }));
  const edit = screen.getByRole('dialog');
  await user.clear(within(edit).getByLabelText(/Description des travaux/));
  await user.type(within(edit).getByLabelText(/Description des travaux/), 'New filter');
  await user.click(within(edit).getByRole('button', { name: 'Enregistrer' }));
  expect(getAppointments()[0].description).toBe('New filter');
  await user.click(await screen.findByRole('button', { name: 'Annuler le rendez-vous' }));
  expect(getAppointments()[0].status).toBe('cancelled');
  await user.click(screen.getByRole('button', { name: 'Supprimer' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Supprimer' }));
  expect(getAppointments()).toEqual([]);
});
it('creates an intervention, calculates costs and displays vehicle history', async () => {
  const user = userEvent.setup(); const view = render(<MemoryRouter><InterventionsPage /></MemoryRouter>);
  await user.click(screen.getByRole('button', { name: 'Ajouter une intervention' }));
  const dialog = screen.getByRole('dialog'); await selectOwner(user, dialog);
  await user.type(within(dialog).getByLabelText(/Description des travaux/), 'Repair brakes');
  fireEvent.change(within(dialog).getByLabelText('Heures de travail'), { target: { value: '2' } });
  fireEvent.change(within(dialog).getByLabelText('Taux horaire'), { target: { value: '80' } });
  await user.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));
  expect(getInterventions()[0].laborHours).toBe(2);
  view.unmount(); render(<VehicleHistory vehicleId={getVehicles()[0].id} />);
  expect(screen.getByText('Repair brakes')).toBeTruthy();
  expect(screen.getByText(/160/)).toBeTruthy();
});
it('copies an appointment address into a new intervention and preserves a manual address through save and reload', async () => {
  const user = userEvent.setup();
  const vehicle = getVehicles()[0];
  const appointmentAddress = {
    formatted: '123 Main Street, Québec, Québec, G1A 1A1, Canada', houseNumber: '123', street: 'Main Street',
    city: 'Québec', province: 'Québec', postalCode: 'G1A 1A1', country: 'Canada', countryCode: 'CA', provinceCode: 'QC',
    source: 'geoapify' as const, manualConfirmed: true,
  };
  saveAppointment({
    clientId: vehicle.clientId, vehicleId: vehicle.id, date: '2026-11-25', startTime: '09:00', endTime: '10:00',
    serviceId: 'ENGINE_OIL_CHANGE', serviceType: 'Oil', description: 'Electrical check', address: appointmentAddress.formatted, addressDetails: appointmentAddress,
    notes: '', status: 'confirmed',
  });
  const secondAppointment = saveAppointment({
    clientId: vehicle.clientId, vehicleId: vehicle.id, date: '2026-11-26', startTime: '09:00', endTime: '10:00',
    serviceId: 'ENGINE_OIL_CHANGE', serviceType: 'Oil', description: 'Second appointment', address: '789 Pine Road',
    notes: '', status: 'confirmed',
  });
  render(<MemoryRouter><InterventionsPage /></MemoryRouter>);
  await user.click(screen.getByRole('button', { name: 'Ajouter une intervention' }));
  const editor = screen.getByRole('dialog');
  await selectOwner(user, editor);
  await user.click(within(editor).getByRole('combobox', { name: 'Rendez-vous associé' }));
  await user.click(await screen.findByRole('option', { name: /2026-11-25/ }));

  const addressField = within(editor).getByRole('combobox', { name: 'Adresse de l’intervention' });
  expect((addressField as HTMLInputElement).value).toBe(appointmentAddress.formatted);
  expect((within(editor).getByRole('textbox', { name: 'Numéro civique' }) as HTMLInputElement).value).toBe('123');
  expect((within(editor).getByRole('textbox', { name: 'Rue' }) as HTMLInputElement).value).toBe('Main Street');
  expect((within(editor).getByRole('combobox', { name: 'Ville' }) as HTMLInputElement).value).toBe('Québec');
  expect((within(editor).getByRole('combobox', { name: 'Province ou État' }) as HTMLInputElement).value).toBe('Québec');
  expect((within(editor).getByRole('textbox', { name: 'Code postal' }) as HTMLInputElement).value).toBe('G1A 1A1');
  expect((within(editor).getByRole('combobox', { name: 'Pays' }) as HTMLInputElement).value).toBe('Canada');

  await user.clear(addressField);
  await user.type(addressField, '456 Oak Avenue, Lévis, Québec, G6V 1A1, Canada');
  await user.click(within(editor).getByRole('combobox', { name: 'Rendez-vous associé' }));
  await user.click(await screen.findByRole('option', { name: /2026-11-26/ }));
  expect((addressField as HTMLInputElement).value).toBe('456 Oak Avenue, Lévis, Québec, G6V 1A1, Canada');
  await user.type(within(editor).getByLabelText(/Description des travaux/), 'Replace wiring');
  await user.click(within(editor).getByRole('button', { name: 'Enregistrer' }));
  await user.click(within(editor).getByRole('button', { name: 'Vérifier et confirmer' }));
  await user.click(within(screen.getByRole('dialog', { name: 'Confirmer cette adresse' })).getByRole('button', { name: 'Confirmer l’adresse' }));
  await user.click(await screen.findByRole('button', { name: 'Enregistrer' }));

  const savedIntervention = getInterventions().find(record => record.appointmentId === secondAppointment.id);
  expect(savedIntervention?.address).toBe('456 Oak Avenue, Lévis, Québec, G6V 1A1, Canada');
  expect(savedIntervention?.addressDetails?.houseNumber).toBe('');
  await user.click(await screen.findByRole('button', { name: 'Modifier' }));
  const editDialog = screen.getByRole('dialog');
  const savedAddressField = within(editDialog).getByRole('combobox', { name: 'Adresse de l’intervention' });
  expect((savedAddressField as HTMLInputElement).value)
    .toBe('456 Oak Avenue, Lévis, Québec, G6V 1A1, Canada');
  await user.click(within(editDialog).getByRole('combobox', { name: 'Rendez-vous associé' }));
  await user.click(await screen.findByRole('option', { name: /2026-11-25/ }));
  expect((savedAddressField as HTMLInputElement).value).toBe('456 Oak Avenue, Lévis, Québec, G6V 1A1, Canada');
});
it('keeps the current address when a selected appointment has no address', async () => {
  const user = userEvent.setup();
  const vehicle = getVehicles()[0];
  saveAppointment({
    clientId: vehicle.clientId, vehicleId: vehicle.id, date: '2026-11-25', startTime: '09:00', endTime: '10:00',
    serviceId: 'ENGINE_OIL_CHANGE', serviceType: 'Oil', description: 'No address', address: '', notes: '', status: 'confirmed',
  });
  render(<MemoryRouter><InterventionsPage /></MemoryRouter>);
  await user.click(screen.getByRole('button', { name: 'Ajouter une intervention' }));
  const editor = screen.getByRole('dialog');
  await selectOwner(user, editor);
  await user.click(within(editor).getByRole('combobox', { name: 'Rendez-vous associé' }));
  await user.click(await screen.findByRole('option', { name: /2026-11-25/ }));
  expect((within(editor).getByRole('combobox', { name: 'Adresse de l’intervention' }) as HTMLInputElement).value).toBe('');
});
it('switches calendar views and translates the open UI without reloading', async () => {
  const user = userEvent.setup();
  const vehicle = getVehicles()[0];
  saveAppointment({ clientId: vehicle.clientId, vehicleId: vehicle.id, date: '2026-11-11', startTime: '09:00', endTime: '10:00', serviceId: 'ENGINE_OIL_CHANGE', serviceType: 'Oil', description: 'User text', address: '', notes: '', status: 'confirmed' });
  render(<AppointmentsPage />);
  await user.click(screen.getByRole('button', { name: 'Calendrier' }));
  fireEvent.change(screen.getAllByLabelText('Date')[1], { target: { value: '2026-11-11' } });
  await user.click(screen.getByRole('combobox', { name: 'Vue' }));
  await user.click(screen.getByRole('option', { name: 'Jour' }));
  await user.click(screen.getByRole('button', { name: /09:00–10:00/ }));
  expect(within(screen.getByRole('dialog')).getByText('User text', { exact: false })).toBeTruthy();
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Fermer' }));
  const { act } = await import('@testing-library/react');
  await act(async () => { await i18n.changeLanguage('en-CA'); });
  expect(await screen.findByRole('button', { name: 'Add appointment' })).toBeTruthy();
  expect(screen.getByRole('combobox', { name: 'View' })).toBeTruthy();
});
