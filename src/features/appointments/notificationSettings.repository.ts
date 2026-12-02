import { z } from 'zod';
import { requestApi } from '../../app/api/httpClient';
import { companyHeaders, companyWriteHeaders } from '../../app/api/companyHeaders';

export const notificationSettingsSchema = z.object({
  emailEnabled: z.boolean(), smsEnabled: z.boolean(), confirmationEnabled: z.boolean(), reminderEnabled: z.boolean(),
  reminderHours: z.number().int().min(1).max(168), onlineCancellationEnabled: z.boolean(),
  garageEmail: z.string(), senderName: z.string(), language: z.enum(['fr', 'en']),
}).strict();
export type NotificationSettings = z.infer<typeof notificationSettingsSchema>;
export const notificationProvidersSchema = z.object({ emailConfigured: z.boolean(), smsConfigured: z.boolean() }).strict();
export const defaultNotificationSettings: NotificationSettings = {
  emailEnabled: false, smsEnabled: false, confirmationEnabled: true, reminderEnabled: true,
  reminderHours: 24, onlineCancellationEnabled: true, garageEmail: '', senderName: 'ViCarTech', language: 'fr',
};

function parseSettings(response: unknown): NotificationSettings {
  return z.object({ data: notificationSettingsSchema }).parse(response).data;
}

export async function loadNotificationSettings(): Promise<NotificationSettings> {
  return parseSettings(await requestApi('/api/v1/appointment-notification-settings', 'GET', undefined, 'protected', companyHeaders()));
}

export async function saveNotificationSettings(settings: NotificationSettings): Promise<NotificationSettings> {
  return parseSettings(await requestApi('/api/v1/appointment-notification-settings', 'PUT', settings, 'protected', companyWriteHeaders()));
}

export async function loadNotificationProviders(): Promise<z.infer<typeof notificationProvidersSchema>> {
  return z.object({ data: notificationProvidersSchema }).parse(await requestApi('/api/v1/appointment-notification-providers', 'GET', undefined, 'protected', companyHeaders())).data;
}

export async function sendNotificationTest(channel: 'email' | 'sms', recipient: string): Promise<void> {
  await requestApi('/api/v1/appointment-notification-test', 'POST', { channel, recipient }, 'protected', companyWriteHeaders());
}

const publicCancellationSchema = z.object({ data: z.object({ companyName: z.string(), companyLogo: z.string().nullable(), date: z.string(), startTime: z.string(), serviceName: z.string(), vehicle: z.string(), canCancel: z.boolean() }) });
export type PublicCancellation = z.infer<typeof publicCancellationSchema>['data'];
export async function loadPublicCancellation(token: string): Promise<PublicCancellation> {
  return publicCancellationSchema.parse(await requestApi(`/api/v1/public/appointment-cancellations/${encodeURIComponent(token)}`, 'GET', undefined, 'public')).data;
}
export async function confirmPublicCancellation(token: string, reason: string): Promise<void> {
  await requestApi(`/api/v1/public/appointment-cancellations/${encodeURIComponent(token)}`, 'POST', { reason }, 'public');
}

export const appointmentNotificationSchema = z.object({
  id: z.string().uuid(), type: z.string(), channel: z.enum(['email', 'sms']), recipient: z.string(),
  scheduledAt: z.string().nullable(), sentAt: z.string().nullable(), status: z.enum(['pending', 'queued', 'sent', 'delivered', 'failed', 'cancelled']),
  failureReason: z.string().nullable(), attempts: z.number().int(),
}).strict();
export type AppointmentNotificationRecord = z.infer<typeof appointmentNotificationSchema>;
export async function loadAppointmentNotificationHistory(appointmentId: string): Promise<AppointmentNotificationRecord[]> {
  return z.object({ data: z.array(appointmentNotificationSchema) }).parse(await requestApi(`/api/v1/appointments/${appointmentId}/notifications`, 'GET', undefined, 'protected', companyHeaders())).data;
}
export async function retryAppointmentNotification(appointmentId: string, notificationId: string): Promise<void> {
  await requestApi(`/api/v1/appointments/${appointmentId}/notifications/retry`, 'POST', { notificationId }, 'protected', companyWriteHeaders());
}
