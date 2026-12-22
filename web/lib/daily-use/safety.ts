import { z } from 'zod';
import guide from '../../generated/shared/clinical/break-fast.json';
import guidance from '../../generated/shared/clinical/daily-guidance.json';

export const breakFast = guide;
export const symptomSchema = z.enum(['shaking', 'sweating', 'confusion', 'fainting']);
export const symptoms = z.array(symptomSchema).parse(guide.symptoms);
export const units = ['mg/dL', 'mmol/L'] as const;
export const checkInSchema = z.strictObject({
  id: z.uuid(),
  symptoms: z.array(symptomSchema).max(symptoms.length),
  reading: z.strictObject({ value: z.number().nonnegative(), unit: z.enum(units) }).nullable(),
  brokeFast: z.boolean(),
}).refine((entry) => entry.reading !== null || entry.symptoms.length > 0 || entry.brokeFast);

export type CheckIn = z.infer<typeof checkInSchema>;

export function checkInAlert({ reading, symptoms, brokeFast }: CheckIn) {
  if (reading) {
    const unit = reading.unit === 'mg/dL' ? 'mgdl' : 'mmol';
    if (reading.value < breakFast.limits.low[unit] || reading.value > breakFast.limits.high[unit]) {
      return brokeFast ? 'breakFastOutOfRange' : 'glucoseOutOfRange';
    }
  }
  if (symptoms.length) return 'alarmingSymptom';
  if (!reading && brokeFast) return 'breakFastNoReading';
  return null;
}

const topicSchema = z.strictObject({
  text: z.strictObject({ en: z.string().trim().min(1), ar: z.string().trim().min(1) }),
  citation: z.url({ protocol: /^https$/ }),
  reviewedBy: z.string().trim().min(1),
  reviewedOn: z.iso.date(),
}).nullable().catch(null);

export const religiousTopics = z.strictObject({
  'break-fast': topicSchema, 'glucose-checks': topicSchema, inhalers: topicSchema, injections: topicSchema,
}).parse(guidance.topics);

export const glucoseCheckpoints = guidance.glucoseCheckpoints.value;
