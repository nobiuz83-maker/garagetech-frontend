import { useCallback, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { CompanyContext } from './companyContext';
import type { CompanyLoadingStatus } from './companyContextTypes';
import { replaceClientVehicleSnapshot } from '../../app/api/clientVehicleSnapshot';
import { ApiError } from '../../app/api/httpClient';
import { clearAppointmentSnapshot } from '../appointments/appointment.snapshot';
import { abortPendingApiRequests } from '../../app/api/httpClient';
import {
  archiveCompany as archiveCompanyRequest,
  createCompany as createCompanyRequest,
  listAccessibleCompanies,
  loadCompanyPermissions,
  restoreCompany as restoreCompanyRequest,
  updateCompany as updateCompanyRequest,
} from './company.repository';
import { setCompanySelection } from './companySelection';
import type { Company, CompanyCreationInput } from './company.types';

interface CompanyContextState {
  userId: string | null;
  companies: Company[];
  activeCompany: Company | null;
  activePermissions: string[];
  status: CompanyLoadingStatus;
  error: string;
}

const initialState: CompanyContextState = {
  userId: null,
  companies: [],
  activeCompany: null,
  activePermissions: [],
  status: 'idle',
  error: '',
};

export function CompanyProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<CompanyContextState>(initialState);
  const stateRef = useRef(state);
  const loadSequence = useRef(0);

  const updateState = useCallback((nextState: CompanyContextState) => {
    stateRef.current = nextState;
    setState(nextState);
  }, []);

  const selectCompany = useCallback(async (companyId: string): Promise<void> => {
    const currentState = stateRef.current;
    const selectedCompany = currentState.companies.find((company) => company.id === companyId);
    if (!selectedCompany || selectedCompany.status !== 'active' || !currentState.userId) {
      throw new Error('The selected company is not accessible to the authenticated user.');
    }

    const selectionSequence = ++loadSequence.current;
    abortPendingApiRequests();
    setCompanySelection(currentState.userId, null);
    replaceClientVehicleSnapshot({ clients: [], vehicles: [] });
    clearAppointmentSnapshot();
    updateState({ ...currentState, activeCompany: null, activePermissions: [], status: 'loading', error: '' });

    try {
      const permissions = await loadCompanyPermissions(companyId);
      if (selectionSequence !== loadSequence.current) {
        return;
      }

      setCompanySelection(currentState.userId, selectedCompany.id);
      updateState({
        ...stateRef.current,
        activeCompany: selectedCompany,
        activePermissions: permissions,
        status: 'ready',
        error: '',
      });
    } catch (error) {
      if (selectionSequence !== loadSequence.current) {
        return;
      }

      setCompanySelection(currentState.userId, null);
      updateState({
        ...stateRef.current,
        activeCompany: null,
        activePermissions: [],
        status: 'unavailable',
        error: error instanceof ApiError ? error.translationKey : 'api:unavailable',
      });
      throw error;
    }
  }, [updateState]);

  const loadAccessibleCompanies = useCallback(async (userId: string): Promise<void> => {
    const loadId = ++loadSequence.current;
    const previouslySelectedCompanyId = stateRef.current.userId === userId
      ? stateRef.current.activeCompany?.id
      : null;
    setCompanySelection(userId, null);
    updateState({ ...initialState, userId, status: 'loading' });

    try {
      const companies = await listAccessibleCompanies();
      if (loadId !== loadSequence.current) {
        return;
      }

      updateState({
        ...stateRef.current,
        userId,
        companies,
        activeCompany: null,
        activePermissions: [],
        status: 'ready',
        error: '',
      });

      const activeCompanies = companies.filter((company) => company.status === 'active');
      const automaticallySelectedCompany = activeCompanies.length === 1
        ? activeCompanies[0]
        : activeCompanies.find((company) => company.id === previouslySelectedCompanyId);
      if (automaticallySelectedCompany) {
        try {
          await selectCompany(automaticallySelectedCompany.id);
        } catch {
          // Authenticated profile and company creation remain available during a CompanyService outage.
        }
      }
    } catch (error) {
      if (loadId !== loadSequence.current) {
        return;
      }

      setCompanySelection(userId, null);
      updateState({
        ...initialState,
        userId,
        status: 'unavailable',
        error: error instanceof ApiError ? error.translationKey : 'api:unavailable',
      });
    }
  }, [selectCompany, updateState]);

  const createCompany = useCallback(async (input: CompanyCreationInput): Promise<void> => {
    const currentState = stateRef.current;
    if (!currentState.userId) {
      throw new Error('An authenticated user is required to create a company.');
    }

    const company = await createCompanyRequest(input);
    const companies = [...currentState.companies.filter((existingCompany) => existingCompany.id !== company.id), company];
    updateState({ ...currentState, companies, status: 'ready', error: '' });
    await selectCompany(company.id);
  }, [selectCompany, updateState]);

  const updateCompany = useCallback(async (companyId: string, displayName: string): Promise<void> => {
    const updatedCompany = await updateCompanyRequest(companyId, displayName);
    const currentState = stateRef.current;
    updateState({
      ...currentState,
      companies: currentState.companies.map((company) => company.id === companyId ? updatedCompany : company),
      activeCompany: currentState.activeCompany?.id === companyId ? updatedCompany : currentState.activeCompany,
      status: 'ready',
      error: '',
    });
  }, [updateState]);

  const archiveCompany = useCallback(async (companyId: string): Promise<void> => {
    const archivedCompany = await archiveCompanyRequest(companyId);
    const currentState = stateRef.current;
    const isActiveCompany = currentState.activeCompany?.id === companyId;
    if (isActiveCompany) {
      abortPendingApiRequests();
      setCompanySelection(currentState.userId, null);
      replaceClientVehicleSnapshot({ clients: [], vehicles: [] });
      clearAppointmentSnapshot();
    }

    updateState({
      ...currentState,
      companies: currentState.companies.map((company) => company.id === companyId ? archivedCompany : company),
      activeCompany: isActiveCompany ? null : currentState.activeCompany,
      activePermissions: isActiveCompany ? [] : currentState.activePermissions,
      status: 'ready',
      error: '',
    });
  }, [updateState]);

  const restoreCompany = useCallback(async (companyId: string): Promise<void> => {
    const restoredCompany = await restoreCompanyRequest(companyId);
    const currentState = stateRef.current;
    updateState({
      ...currentState,
      companies: currentState.companies.map((company) => company.id === companyId ? restoredCompany : company),
      status: 'ready',
      error: '',
    });
  }, [updateState]);

  const retry = useCallback(async (): Promise<void> => {
    const userId = stateRef.current.userId;
    if (userId) {
      await loadAccessibleCompanies(userId);
    }
  }, [loadAccessibleCompanies]);

  const clear = useCallback((): void => {
    loadSequence.current++;
    abortPendingApiRequests();
    setCompanySelection(null, null);
    replaceClientVehicleSnapshot({ clients: [], vehicles: [] });
    clearAppointmentSnapshot();
    updateState(initialState);
  }, [updateState]);

  return (
    <CompanyContext.Provider value={{
      companies: state.companies,
      activeCompany: state.activeCompany,
      activePermissions: state.activePermissions,
      status: state.status,
      error: state.error,
      loadAccessibleCompanies,
      selectCompany,
      createCompany,
      updateCompany,
      archiveCompany,
      restoreCompany,
      retry,
      clear,
    }}>
      {children}
    </CompanyContext.Provider>
  );
}
