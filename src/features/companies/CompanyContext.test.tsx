// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CompanyProvider } from './CompanyContext';
import { useCompanyContext } from './useCompanyContext';
import type { Company } from './company.types';
import '../../app/i18n';
import AppLayout from '../../components/layout/AppLayout';
import DashboardPage from '../dashboard/DashboardPage';
import CompanyWorkspace from './CompanyWorkspace';
import ProfilePage from '../profile/ProfilePage';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

const repositoryMocks = vi.hoisted(() => ({
  createCompany: vi.fn(),
  listAccessibleCompanies: vi.fn(),
  loadCompanyPermissions: vi.fn(),
}));
const authenticationMocks = vi.hoisted(() => ({
  loadCurrentUser: vi.fn(),
}));

vi.mock('./company.repository', () => repositoryMocks);
vi.mock('../../app/api/httpClient', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../app/api/httpClient')>(),
  loadCurrentUser: authenticationMocks.loadCurrentUser,
}));
vi.mock('../../app/api/clientVehicleSnapshot', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../app/api/clientVehicleSnapshot')>(),
  isClientApiEnabled: true,
}));

const firstCompany: Company = {
  id: '6a49d420-5441-4cad-a8f3-292f8233cae8',
  displayName: 'Garage du Nord',
  status: 'active',
  authorizationVersion: 1,
  data: null,
  createdAt: '2026-12-07T00:00:00.000Z',
  updatedAt: '2026-12-07T00:00:00.000Z',
};
const secondCompany: Company = {
  ...firstCompany,
  id: 'b1cc8e43-08ad-4fc3-a8b0-bd6d5cfc7a2e',
  displayName: 'Garage du Sud',
};

function CompanyContextProbe() {
  const companyContext = useCompanyContext();

  return (
    <>
      <output data-testid="company-state">{companyContext.status}</output>
      <output data-testid="active-company">{companyContext.activeCompany?.id ?? 'none'}</output>
      <output data-testid="active-permissions">{companyContext.activePermissions.join(',')}</output>
      <button onClick={() => void companyContext.loadAccessibleCompanies('17')}>Load companies</button>
      <button onClick={() => void companyContext.createCompany({ displayName: 'Garage du Nord' })}>Create company</button>
      <button onClick={() => void companyContext.selectCompany(firstCompany.id)}>Select company</button>
      <button onClick={() => void companyContext.selectCompany(secondCompany.id)}>Select second company</button>
    </>
  );
}

afterEach(() => {
  cleanup();
  repositoryMocks.createCompany.mockReset();
  repositoryMocks.listAccessibleCompanies.mockReset();
  repositoryMocks.loadCompanyPermissions.mockReset();
});

describe('Company context', () => {
  it('keeps the dashboard available without a company and blocks company-scoped modules with a management link', async () => {
    render(
      <CompanyProvider>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route index element={<DashboardPage />} />
              <Route path="companies" element={<CompanyWorkspace />} />
              <Route path="profile" element={<ProfilePage />} />
              <Route path="clients" element={<div>Clients module</div>} />
            </Route>
          </Routes>
        </MemoryRouter>
      </CompanyProvider>,
    );

    expect(await screen.findByText('Vue d\'ensemble')).toBeTruthy();
    expect(screen.queryByText('Select or create a company before opening this business module.')).toBeNull();

    fireEvent.click(screen.getByRole('link', { name: 'Clients' }));

    expect(await screen.findByText('Sélectionnez ou créez une entreprise avant d\'ouvrir ce module métier.')).toBeTruthy();
    expect(screen.queryByText('Clients module')).toBeNull();
    expect(screen.getByRole('link', { name: 'Gérer les entreprises' })).toBeTruthy();
  });

  it('treats an empty company list as a ready state without selecting a company', async () => {
    repositoryMocks.listAccessibleCompanies.mockResolvedValue([]);

    render(<CompanyProvider><CompanyContextProbe /></CompanyProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Load companies' }));

    expect((await screen.findByTestId('company-state')).textContent).toBe('ready');
    expect(screen.getByTestId('active-company').textContent).toBe('none');
    expect(repositoryMocks.loadCompanyPermissions).not.toHaveBeenCalled();
  });

  it('keeps the authenticated profile available without a company', async () => {
    authenticationMocks.loadCurrentUser.mockResolvedValue({ id: '17', name: 'Example User', email: 'owner@example.test' });

    render(
      <CompanyProvider>
        <MemoryRouter initialEntries={['/profile']}>
          <Routes>
            <Route element={<AppLayout />}>
              <Route path="profile" element={<ProfilePage />} />
            </Route>
          </Routes>
        </MemoryRouter>
      </CompanyProvider>,
    );

    expect(await screen.findByText('Nom : Example User')).toBeTruthy();
    expect(screen.getByText('Courriel : owner@example.test')).toBeTruthy();
    expect(screen.queryByText('Sélectionnez ou créez une entreprise avant d\'ouvrir ce module métier.')).toBeNull();
  });

  it('creates the first company and selects it after permission verification', async () => {
    repositoryMocks.createCompany.mockResolvedValue(firstCompany);
    repositoryMocks.loadCompanyPermissions.mockResolvedValue(['clients.read', 'clients.write']);
    repositoryMocks.listAccessibleCompanies.mockResolvedValue([]);

    render(<CompanyProvider><CompanyContextProbe /></CompanyProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Load companies' }));
    await screen.findByTestId('company-state');
    fireEvent.click(screen.getByRole('button', { name: 'Create company' }));

    expect((await screen.findByTestId('active-company')).textContent).toBe(firstCompany.id);
    expect(screen.getByTestId('active-permissions').textContent).toBe('clients.read,clients.write');
    expect(repositoryMocks.createCompany).toHaveBeenCalledWith({ displayName: 'Garage du Nord' });
    expect(repositoryMocks.loadCompanyPermissions).toHaveBeenCalledWith(firstCompany.id);
  });

  it('selects the only accessible company after loading the user company list', async () => {
    repositoryMocks.listAccessibleCompanies.mockResolvedValue([firstCompany]);
    repositoryMocks.loadCompanyPermissions.mockResolvedValue(['clients.read']);

    render(<CompanyProvider><CompanyContextProbe /></CompanyProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Load companies' }));

    expect((await screen.findByTestId('active-company')).textContent).toBe(firstCompany.id);
    expect(repositoryMocks.loadCompanyPermissions).toHaveBeenCalledWith(firstCompany.id);
  });

  it('lets a user with multiple companies switch the active company after permission verification', async () => {
    repositoryMocks.listAccessibleCompanies.mockResolvedValue([firstCompany, secondCompany]);
    repositoryMocks.loadCompanyPermissions.mockResolvedValue(['clients.read']);

    render(<CompanyProvider><CompanyContextProbe /></CompanyProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Load companies' }));
    await screen.findByTestId('company-state');
    expect(screen.getByTestId('active-company').textContent).toBe('none');

    fireEvent.click(screen.getByRole('button', { name: 'Select company' }));
    expect((await screen.findByTestId('active-company')).textContent).toBe(firstCompany.id);
    fireEvent.click(screen.getByRole('button', { name: 'Select second company' }));
    expect((await screen.findByTestId('active-company')).textContent).toBe(secondCompany.id);
    expect(repositoryMocks.loadCompanyPermissions).toHaveBeenNthCalledWith(1, firstCompany.id);
    expect(repositoryMocks.loadCompanyPermissions).toHaveBeenNthCalledWith(2, secondCompany.id);
  });
});
