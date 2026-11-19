// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import CompanySettingsPage from './CompanySettingsPage';

const repository = vi.hoisted(() => ({ load: vi.fn(), save: vi.fn() }));
vi.mock('./companySettings.repository', () => ({ loadCompanySettings: repository.load, saveCompanySettings: repository.save }));
vi.mock('react-i18next', async (loadOriginal) => ({
  ...await loadOriginal<typeof import('react-i18next')>(),
  useTranslation: () => ({ t: (key: string) => key }),
}));

const initialSettings = {
  version: 1, tradeName: 'ViCarTech', legalName: null, legalForm: 'sole_proprietorship', neq: null,
  street: null, city: null, province: 'Québec', postalCode: null, country: 'Canada',
  phone: null, secondaryPhone: null, email: null, website: null, currency: 'CAD',
  gstRegistered: false, gstNumber: null, gstRate: 5000,
  qstRegistered: false, qstNumber: null, qstRate: 9975, taxEffectiveDate: null,
  invoicePrefix: '', defaultPaymentTerms: null, paymentDueDays: null, notes: null,
  thankYouMessage: null, warrantyTerms: null, defaultLanguage: 'fr-CA', logo: null,
};

afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('loads company settings from the server and saves only after explicit confirmation', async () => {
  repository.load.mockResolvedValue(initialSettings);
  repository.save.mockImplementation(async settings => ({ ...settings, version: 2 }));
  const user = userEvent.setup();
  render(<CompanySettingsPage />);
  const tradeName = await screen.findByRole('textbox', { name: 'companyFields.tradeName' });
  expect((tradeName as HTMLInputElement).value).toBe('ViCarTech');
  await user.clear(tradeName);
  await user.type(tradeName, 'ViCarTech Test');
  expect(repository.save).not.toHaveBeenCalled();
  await user.click(screen.getByRole('button', { name: 'saveSettings' }));
  expect(repository.save).toHaveBeenCalledWith(expect.objectContaining({ tradeName: 'ViCarTech Test', version: 1 }));
  expect(await screen.findByText('companySaved')).toBeTruthy();
});

it('discards unsaved edits without changing the server settings', async () => {
  repository.load.mockResolvedValue(initialSettings);
  const user = userEvent.setup();
  render(<CompanySettingsPage />);
  const tradeName = await screen.findByRole('textbox', { name: 'companyFields.tradeName' });
  await user.type(tradeName, ' draft');
  await user.click(screen.getByRole('button', { name: 'companyCancel' }));
  expect((tradeName as HTMLInputElement).value).toBe('ViCarTech');
  expect(repository.save).not.toHaveBeenCalled();
});
