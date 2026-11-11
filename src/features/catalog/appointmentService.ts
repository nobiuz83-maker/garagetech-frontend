import type { AppointmentInput } from '../service/service.types';
import { getServiceById, serviceName } from './catalog.storage';

// Reading legacy appointments never writes to storage or guesses a service identity.
export function appointmentServiceName(appointment: Pick<AppointmentInput, 'serviceId' | 'serviceType'>, language: string): string {
  const service = appointment.serviceId ? getServiceById(appointment.serviceId) : undefined;
  return service ? serviceName(service, language) : appointment.serviceType;
}
