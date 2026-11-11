import type { InterventionInput } from '../service/service.types';
import { snapshotPricing } from './settings.storage';
export function applyServicePricing(input: InterventionInput, serviceId: string): InterventionInput {
  const pricing = snapshotPricing(serviceId);
  return {
    ...input, serviceId, pricing, actualMinutes: pricing.estimatedMinutes,
    laborHours: pricing.estimatedMinutes / 60, hourlyRate: pricing.appliedHourlyRateCents / 100
  };
}
