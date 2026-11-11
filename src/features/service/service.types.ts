export const appointmentStatuses = ['scheduled', 'confirmed', 'inProgress', 'completed', 'cancelled'] as const;
export type AppointmentStatus = typeof appointmentStatuses[number];
export interface AppointmentInput {
  clientId: string; vehicleId: string; date: string; startTime: string; endTime: string;
  serviceId?: string;
  serviceType: string; description: string; address: string; notes: string; status: AppointmentStatus;
}
export interface Appointment extends AppointmentInput { id: string; createdAt: string; updatedAt: string }
export interface InterventionPart { id: string; name: string; quantity: number; unitPrice: number }
export const interventionStatuses = ['planned', 'inProgress', 'completed', 'cancelled'] as const;
export interface InterventionInput {
  clientId: string; vehicleId: string; appointmentId: string; startDate: string; endDate: string;
  description: string; diagnosis: string; parts: InterventionPart[]; laborHours: number; hourlyRate: number;
  status: typeof interventionStatuses[number]; notes: string;
}
export interface Intervention extends InterventionInput { id: string; createdAt: string; updatedAt: string }
