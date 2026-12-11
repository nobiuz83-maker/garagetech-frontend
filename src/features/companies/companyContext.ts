import { createContext } from 'react';
import type { Company, CompanyCreationInput } from './company.types';
import type { CompanyLoadingStatus } from './companyContextTypes';

export interface CompanyContextValue {
  companies: Company[];
  activeCompany: Company | null;
  activePermissions: string[];
  status: CompanyLoadingStatus;
  error: string;
  loadAccessibleCompanies(userId: string): Promise<void>;
  selectCompany(companyId: string): Promise<void>;
  createCompany(input: CompanyCreationInput): Promise<void>;
  updateCompany(companyId: string, displayName: string): Promise<void>;
  archiveCompany(companyId: string): Promise<void>;
  restoreCompany(companyId: string): Promise<void>;
  retry(): Promise<void>;
  clear(): void;
}

export const CompanyContext = createContext<CompanyContextValue | null>(null);
