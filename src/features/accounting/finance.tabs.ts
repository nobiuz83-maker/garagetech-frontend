export const financeTabs = ['overview', 'revenues', 'receivables', 'expenses', 'supplierInvoices', 'treasury', 'taxes', 'mileage', 'reports'] as const;
export type FinanceTab = typeof financeTabs[number];
