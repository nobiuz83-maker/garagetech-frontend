import { getSettings } from '../settings/settings.storage';
import { getInterventions, calculateCosts } from '../service/service.storage';
// A future invoice must copy this draft into its own transaction, not reference live product prices.
// Tax configuration is provided for review; this adapter performs no tax calculation.
export function invoiceSource(interventionId: string) {
  const record = getInterventions().find(i => i.id === interventionId);
  if (!record) throw new Error('stockInvalid');
  return structuredClone({    
interventionId, clientId: record.clientId, vehicleId: record.vehicleId, currency: 'CAD' as const,
    parts: record.parts, laborPricing: record.pricing ?? { hourlyRate: record.hourlyRate, laborHours: record.laborHours },
    actualMinutes: record.actualMinutes, totals: calculateCosts(record), taxConfiguration: getSettings().taxes  
});
}
