import { z } from 'zod';
import { getCompanyDataScope } from '../../features/companies/companySelection';

const operationSchema = z.object({ fingerprint: z.string().regex(/^[a-f0-9]{64}$/), id: z.uuid(), key: z.uuid() });
type PendingOperation = z.infer<typeof operationSchema>;

function storageKey(operation: string): string {
  return `vicartech.workflow.pending.${getCompanyDataScope()}.${operation}`;
}

async function fingerprint(payload: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload));
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function prepareWorkflowOperation(operation: string, payload: string, existingId?: string): Promise<PendingOperation> {
  const key = storageKey(operation);
  const currentFingerprint = await fingerprint(payload);
  const raw = sessionStorage.getItem(key);
  if (raw !== null) {
    const parsed = operationSchema.safeParse(JSON.parse(raw));
    if (!parsed.success || parsed.data.fingerprint !== currentFingerprint || (existingId && parsed.data.id !== existingId)) throw new Error('pendingOperation');
    return parsed.data;
  }
  const pending = { fingerprint: currentFingerprint, id: existingId ?? crypto.randomUUID(), key: crypto.randomUUID() };
  sessionStorage.setItem(key, JSON.stringify(pending));
  return pending;
}

export function completeWorkflowOperation(operation: string): void {
  sessionStorage.removeItem(storageKey(operation));
}
