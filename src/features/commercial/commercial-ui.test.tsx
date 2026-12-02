// @vitest-environment jsdom
import { beforeEach, afterEach, it, expect, vi } from 'vitest';
import { render, screen, cleanup, fireEvent, within, act } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { createTestStorage } from '../../test/storage';
import i18n from '../../app/i18n';
import CommercialPage from './CommercialPage';
import CommercialDashboard from './CommercialDashboard';
import { commercialService, blankDraft, blankLine } from './commercial.service';
import { addClient } from '../clients/client.storage';
import { getVehicles } from '../vehicles/vehicle.storage';
import { commercialRepository } from './commercial.repository';
beforeEach(async () => {
  vi.stubGlobal('localStorage', createTestStorage());

  await i18n.changeLanguage('fr-CA');
});
afterEach(() => {
  cleanup();

  vi.unstubAllGlobals();
});
it('shows the four responsive lists and switches language immediately', async () => {
  const view = render(<MemoryRouter>

    <CommercialPage kind="estimate" />

  </MemoryRouter>);

  expect(screen.getByRole('heading', { name: 'Soumissions' })).toBeTruthy();

  await act(() => i18n.changeLanguage('en-CA'));

  expect(screen.getByRole('heading', { name: 'Estimates' })).toBeTruthy();

  view.unmount();

  for (const kind of ['workOrder', 'invoice', 'payments'] as const) {
    const page = render(<MemoryRouter>

      <CommercialPage kind={kind} />

    </MemoryRouter>);

    expect(screen.getByRole('heading')).toBeTruthy();

    page.unmount();
  }
});
it('validates an empty document without writing and offers dynamic lines', () => {
  render(<MemoryRouter>

    <CommercialPage kind="estimate" />

  </MemoryRouter>);

  fireEvent.click(screen.getByRole('button', { name: 'Créer' }));

  const dialog = screen.getByRole('dialog');

  fireEvent.change(within(dialog).getByLabelText(/Date/), { target: { value: '' } });

  fireEvent.click(within(dialog).getByRole('button', { name: 'Enregistrer' }));

  expect(within(dialog).getByLabelText(/Client/).getAttribute('aria-invalid')).toBe('true');
  expect(within(dialog).getByLabelText(/Véhicule/).getAttribute('aria-invalid')).toBe('true');
  expect(within(dialog).getByLabelText(/Date/).getAttribute('aria-invalid')).toBe('true');
  expect(within(dialog).getByRole('button', { name: 'Ajouter une ligne' }).getAttribute('aria-invalid')).toBe('true');
  expect(within(dialog).getByLabelText(/Client/)).toBe(document.activeElement);

  expect(commercialRepository.read().documents).toHaveLength(0);

  fireEvent.click(within(dialog).getByRole('button', { name: 'Ajouter une ligne' }));

  expect(within(dialog).getByRole('textbox', { name: /Description/ })).toBeTruthy();
});
it('views a preserved quote and exposes controlled approval and revision actions', () => {
  const c = addClient({ firstName: 'Ada', lastName: 'Test', phone: '', email: '' }, { make: 'Toyota', model: 'Yaris', year: 2020, vin: '', licensePlate: '' });

  const d = commercialService.save('estimate', { ...blankDraft(), clientId: c.id, vehicleId: getVehicles()[0].id, lines: [{ ...blankLine(), description: 'Repair', unitPriceCents: 10000 }] });

  render(<MemoryRouter initialEntries={[`/estimates?document=${d.id}`]}>

    <CommercialPage kind="estimate" />

  </MemoryRouter>);

  const dialog = screen.getByRole('dialog');

  expect(within(dialog).getByRole('button', { name: 'Enregistrer l’autorisation' })).toBeTruthy();

  expect(within(dialog).getByText('Repair · 1 × 100,00 $')).toBeTruthy();
});
it('shows commercial metrics independently of payments and provides backups', () => {
  render(<CommercialDashboard />);

  expect(screen.getByText('Ventes avant taxes (brutes)')).toBeTruthy();

  expect(screen.getByText('Encaissements nets')).toBeTruthy();

  expect(screen.getByRole('button', { name: 'Exporter la sauvegarde commerciale' })).toBeTruthy();
});
