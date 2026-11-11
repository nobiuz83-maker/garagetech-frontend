import type { Address } from '../addresses/address.types';
export interface SupplierInput {
  tradeName: string; legalName: string; accountNumber: string; contact: string;
  phone: string; email: string; website: string; address?: Address;
  paymentTerms: string; currency: string; notes: string; active: boolean;
}

export interface Supplier extends SupplierInput { id: string; createdAt: string; updatedAt: string }
