import { useContext } from 'react';
import { CompanyContext } from './companyContext';

export function useCompanyContext() {
  const companyContext = useContext(CompanyContext);
  if (companyContext === null) {
    throw new Error('useCompanyContext must be used inside CompanyProvider.');
  }

  return companyContext;
}
