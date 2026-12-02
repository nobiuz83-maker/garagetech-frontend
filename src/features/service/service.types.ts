import type { Address } from '../addresses/address.types';
import type { AppliedPricing } from '../settings/settings.types';
export const appointmentStatuses = ['scheduled', 'confirmed', 'inProgress', 'completed', 'cancelled'] as const;
export type AppointmentStatus = typeof appointmentStatuses[number];
export interface AppointmentInput {
  addressDetails?: Address;
  clientId: string; vehicleId: string; date: string; startTime: string; endTime: string;
  serviceId?: string;
  serviceType: string; description: string; address: string; notes: string; status: AppointmentStatus;
  notificationDetails?: AppointmentNotificationDetails;
}
export interface AppointmentNotificationDetails {
  enabled: boolean; confirmation: boolean; reminder: boolean; reminderHours: number; onlineCancellation: boolean;
  channels: Array<'email' | 'sms'>; email: string; phone: string; clientName: string; appointmentDate: string;
  appointmentStart: string; vehicle: string; serviceName: string; serviceAddress: string;
  companyName: string; companyLogo: string | null; companyEmail: string; companyPhone: string; senderName: string; garageEmail?: string;
  language?: 'fr' | 'en';
}
export interface Appointment extends AppointmentInput { version?: number; data?: { schemaVersion: 1; legacyProperties?: Record<string, unknown>; notificationDetails?: Partial<AppointmentNotificationDetails>; cancellationOrigin?: 'client' | 'garage' }; id: string; createdAt: string; updatedAt: string }
export interface InterventionPart { productId?: string; productSku?: string; appliedCostCents?: number; consumedCostCents?: number; priceReason?: string; discountCents?: number; id: string; name: string; quantity: number; unitPrice: number }
export const interventionStatuses = ['planned', 'inProgress', 'completed', 'cancelled'] as const;
export interface InterventionInput {
  address?: string; addressDetails?: Address;
  serviceId?: string; pricing?: AppliedPricing; actualMinutes?: number;
  clientId: string; vehicleId: string; appointmentId: string; startDate: string; endDate: string;
  description: string; diagnosis: string; parts: InterventionPart[]; laborHours: number; hourlyRate: number;
  status: typeof interventionStatuses[number]; notes: string;
}
export interface Intervention extends InterventionInput { id: string; createdAt: string; updatedAt: string }
