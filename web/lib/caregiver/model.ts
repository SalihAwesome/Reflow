import { z } from 'zod';
import { patientPlanSchema } from '../patient-plan/model';

export const inviteTokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
export const caregiverContextSchema = z.object({
  role: z.enum(['patient', 'caregiver']),
  name: z.string(),
  id: z.uuid(),
  links: z.array(z.object({ id: z.uuid(), name: z.string() })),
  patients: z.array(z.object({
    id: z.uuid(), name: z.string(), city: z.string(), fake: z.boolean(), active: patientPlanSchema.nullable(),
  })),
});
export const caregiverCommandSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('invite') }),
  z.strictObject({ kind: z.literal('accept'), token: inviteTokenSchema }),
  z.strictObject({ kind: z.literal('preview'), token: inviteTokenSchema }),
  z.strictObject({ kind: z.literal('revoke'), id: z.uuid() }),
]);
export type CaregiverContext = z.infer<typeof caregiverContextSchema>;
