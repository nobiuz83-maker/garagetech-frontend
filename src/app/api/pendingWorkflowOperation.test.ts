// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

afterEach(async () => {
  const { setCompanySelection } = await import('../../features/companies/companySelection');
  setCompanySelection(null, null);
  sessionStorage.removeItem('vicartech.workflow.pending.17.synthetic-company.test');
  vi.unstubAllEnvs();
});

it('reuses the same command after a reload and refuses a changed payload until confirmation', async () => {
  vi.resetModules();
  const { setCompanySelection } = await import('../../features/companies/companySelection');
  setCompanySelection('17', 'synthetic-company');
  const firstModule = await import('./pendingWorkflowOperation');
  const original = await firstModule.prepareWorkflowOperation('test', '{"amountCents":5000}');
  vi.resetModules();
  const { setCompanySelection: restoreCompanySelection } = await import('../../features/companies/companySelection');
  restoreCompanySelection('17', 'synthetic-company');
  const reloadedModule = await import('./pendingWorkflowOperation');
  expect(await reloadedModule.prepareWorkflowOperation('test', '{"amountCents":5000}')).toEqual(original);
  await expect(reloadedModule.prepareWorkflowOperation('test', '{"amountCents":6000}')).rejects.toThrow('pendingOperation');
  reloadedModule.completeWorkflowOperation('test');
  expect(sessionStorage.getItem('vicartech.workflow.pending.17.synthetic-company.test')).toBeNull();
});
