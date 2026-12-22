import { z } from 'zod';
import { slotIdSchema, topics, type EventType } from '../contracts';
import { subscriptionSchema } from '../notifications/model';

const sharedTypes = Object.keys(topics.events.levels.value) as EventType[];
export const monitorTypeSchema = z.enum([...sharedTypes, 'alarmingSymptom'] as const);
const status = z.enum(['open', 'closed']);
const role = z.enum(['patient', 'caregiver', 'pharmacist']);
const dateTime = z.iso.datetime({ offset: true });
const alert = z.object({
  id: z.uuid(), type: monitorTypeSchema, occurredAt: dateTime, slot: slotIdSchema.nullable(),
  level: z.enum(['red', 'amber', 'green']), status, simulated: z.boolean(),
});

export const viewerSchema = z.object({
  id: z.uuid(), role, alerts: z.array(alert.extend({ patientName: z.string().nullable(), acknowledged: z.boolean() })),
});
export const boardSchema = z.array(z.object({
  id: z.uuid(), name: z.string(), fake: z.boolean(), phone: z.string().regex(/^\+?[0-9]{6,15}$/).nullable(),
  email: z.string().nullable(), caseId: z.uuid().nullable(),
  // Older databases omit it.
  hasPlan: z.boolean().default(true),
  alerts: z.array(alert.extend({ note: z.string().nullable() })),
}));
export const alertClientSchema = z.object({ viewer: viewerSchema, publicKey: z.string().nullable() });
export const monitorCommandSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('subscribe'), language: z.enum(['en', 'ar']), subscription: subscriptionSchema }),
  z.strictObject({ kind: z.literal('ack'), id: z.uuid() }),
  z.strictObject({ kind: z.literal('close'), id: z.uuid(), note: z.string().trim().min(1).max(1000) }),
  z.strictObject({ kind: z.literal('revision'), patient: z.uuid() }),
]);
export type MonitorViewer = z.infer<typeof viewerSchema>;
export type MonitorPatient = z.infer<typeof boardSchema>[number];
export type MonitorAlert = z.infer<typeof alert>;
