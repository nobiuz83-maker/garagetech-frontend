import { commercialRepository, validateCommercialState } from './commercial.repository';
export function exportCommercialBackup() {
  return JSON.stringify(commercialRepository.read(), null, 2);
}
// Merge only new entities. Existing IDs must match exactly; historical documents cannot be overwritten.
export function importCommercialBackup(raw: string) {
  const incoming = validateCommercialState(JSON.parse(raw));

  return commercialRepository.transact(s => {
    for (const key of ['documents', 'payments', 'refunds', 'creditNotes', 'audit'] as const) {
      const target = s[key] as { id: string }[];

      for (const row of incoming[key]) {
        const existing = target.find(v => v.id === row.id);

        if (existing && JSON.stringify(existing) !== JSON.stringify(row)) throw new Error('importConflict');

        if (!existing) target.push(structuredClone(row));
      }
    }

    for (const seq of incoming.sequences) {
      const old = s.sequences.find(v => v.kind === seq.kind && v.year === seq.year);

      if (old) old.value = Math.max(old.value, seq.value); else s.sequences.push(seq);
    }
  });
}
