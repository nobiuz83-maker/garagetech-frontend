// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => {
  sessionStorage.removeItem('vicartech.workflow.pending.synthetic-company.test');
  vi.unstubAllEnvs();
});

it('reuses the same command after a reload and refuses a changed payload until confirmation', async () => {
  vi.resetModules();
  vi.stubEnv('VITE_WORKFLOW_COMPANY_ID', 'synthetic-company');
  const firstModule = await import('./pendingWorkflowOperation');
  const original = await firstModule.prepareWorkflowOperation('test', '{"amountCents":5000}');
  vi.resetModules();
  const reloadedModule = await import('./pendingWorkflowOperation');
  expect(await reloadedModule.prepareWorkflowOperation('test', '{"amountCents":5000}')).toEqual(original);
  await expect(reloadedModule.prepareWorkflowOperation('test', '{"amountCents":6000}')).rejects.toThrow('pendingOperation');
  reloadedModule.completeWorkflowOperation('test');
  expect(sessionStorage.getItem('vicartech.workflow.pending.synthetic-company.test')).toBeNull();
});
