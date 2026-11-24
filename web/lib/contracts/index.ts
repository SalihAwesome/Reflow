import { z } from 'zod';
import slots from '../../generated/shared/slots.json';
import labels from '../../generated/shared/labels.json';
import events from '../../generated/shared/event-types.json';
import band from '../../generated/shared/band-modes.json';
import notifications from '../../generated/shared/notifications.json';
import tag from '../../generated/shared/tag-protocol.json';

export const slotIdSchema = z.enum(['suhoor', 'iftar', 'night']);
export const labelIdSchema = z.enum(['move', 'adjust', 'prescriber', 'not-advised']);
export const levelSchema = z.enum(['red', 'amber', 'green']);
export const eventTypeSchema = z.enum([
  'sos', 'fall', 'seizure', 'glucoseOutOfRange', 'alarmingSymptom', 'breakFastOutOfRange',
  'lowSugarWarning', 'heartRateTooLow', 'wearingOff', 'missedDose',
  'breakFastNoReading', 'wrongBoxPickup', 'lateDose',
]);
export const bandModeSchema = z.enum([
  'sleep', 'sos', 'fall', 'doseBuzz', 'heartRateTooLow', 'lowSugarWarning',
  'wearingOff', 'seizure', 'shortSleep',
]);
export const drugClassSchema = z.enum([
  'betaBlocker', 'insulin', 'sulfonylurea', 'levodopa', 'antiepileptic',
]);
export const medicineIdSchema = z.uuid().brand<'MedicineId'>();
export const utcTimeSchema = z.iso.datetime().brand<'UtcTime'>();
export const parseMedicineId = (input: unknown) => medicineIdSchema.parse(input);
export const parseUtcTime = (input: unknown) => utcTimeSchema.parse(input);
export const missingSchema = z.strictObject({
  value: z.null(),
  reason: z.string().trim().min(1),
});
export type SlotId = z.infer<typeof slotIdSchema>;
export type LabelId = z.infer<typeof labelIdSchema>;
export type AlertLevel = z.infer<typeof levelSchema>;
export type EventType = z.infer<typeof eventTypeSchema>;
export type BandMode = z.infer<typeof bandModeSchema>;
export type MedicineId = z.infer<typeof medicineIdSchema>;
export type UtcTime = z.infer<typeof utcTimeSchema>;
export type Missing = z.infer<typeof missingSchema>;

const defaultValue = <T extends z.ZodType>(value: T) => z.strictObject({
  status: z.literal('default'),
  value,
});
const minutes = z.int().positive();

const slotsSchema = z.strictObject({
  ids: z.tuple([z.literal('suhoor'), z.literal('iftar'), z.literal('night')]),
  anchors: defaultValue(z.strictObject({
    suhoor: z.literal('profile-meal-time'),
    iftar: z.literal('maghrib'),
    night: z.literal('after-iftar'),
  })),
  suhoorFallbackMinutes: defaultValue(minutes),
  nightOffsetMinutes: defaultValue(minutes),
  ordinaryDueMinutes: defaultValue(minutes),
  suhoorDueUntil: defaultValue(z.literal('fajr')),
  outsideDueWindow: defaultValue(z.literal('not-now')),
  suhoorReminderMinutes: defaultValue(minutes),
});
const labelsSchema = z.strictObject({
  ids: z.tuple([
    z.literal('move'), z.literal('adjust'), z.literal('prescriber'), z.literal('not-advised'),
  ]),
});
const eventsSchema = z.strictObject({
  levels: defaultValue(z.record(eventTypeSchema, levelSchema)),
  trafficLight: defaultValue(z.strictObject({
    priority: z.tuple([z.literal('red'), z.literal('amber'), z.literal('green')]),
    fallback: z.literal('green'),
    closeByPharmacist: z.tuple([z.literal('red'), z.literal('amber')]),
  })),
});
const bandSchema = z.strictObject({
  summaryMinutes: defaultValue(minutes),
  eventBufferHours: defaultValue(z.int().positive()),
  rawStreamEnabled: defaultValue(z.boolean()),
  alwaysOn: defaultValue(z.array(bandModeSchema).min(1)),
  classModes: defaultValue(z.record(drugClassSchema, z.array(bandModeSchema).min(1))),
});
const notificationsSchema = z.strictObject({
  delivery: defaultValue(z.strictObject({
    urgency: z.literal('high'),
    ttlSeconds: z.int().positive(),
  })),
});
const tagSchema = z.strictObject({
  pollSeconds: defaultValue(z.int().positive()),
  lightStopsOn: defaultValue(z.tuple([z.literal('pickup'), z.literal('window-end')])),
  pollPath: z.literal('/api/tags/<id>'),
  eventPath: z.literal('/api/tags/<id>/events'),
  transport: z.literal('https'),
  keepAlive: z.literal(true),
});

export const loadSlots = (input: unknown = slots) => slotsSchema.safeParse(input);
export const loadLabels = (input: unknown = labels) => labelsSchema.safeParse(input);
export const loadEventTypes = (input: unknown = events) => eventsSchema.safeParse(input);
export const loadBandModes = (input: unknown = band) => bandSchema.safeParse(input);
export const loadNotifications = (input: unknown = notifications) => notificationsSchema.safeParse(input);
export const loadTagProtocol = (input: unknown = tag) => tagSchema.safeParse(input);

function requireTopic<T>(filename: string, result: { success: true; data: T } | {
  success: false; error: Error;
}): T {
  if (result.success) return result.data;
  throw new Error(filename + ': invalid contract', { cause: result.error });
}

export const topics = {
  slots: requireTopic('slots.json', loadSlots()),
  labels: requireTopic('labels.json', loadLabels()),
  events: requireTopic('event-types.json', loadEventTypes()),
  band: requireTopic('band-modes.json', loadBandModes()),
  notifications: requireTopic('notifications.json', loadNotifications()),
  tag: requireTopic('tag-protocol.json', loadTagProtocol()),
};
