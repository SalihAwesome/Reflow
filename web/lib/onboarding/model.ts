import { z } from 'zod';
import type { UtcTime } from '../contracts';

const ageYears = z.int().nonnegative().max(2_147_483_647);
const weightKg = z.number().positive();
const sex = z.enum(['female', 'male']);
const pharmacyId = z.uuid();
const fields = {
  language: z.enum(['en', 'ar']), city: z.literal('Doha'), ageYears, weightKg, pharmacyId,
};

export const onboardingInput = z.strictObject({
  ...fields, sex, consent: z.literal(true), keepPhotos: z.boolean(), photoConsentId: z.uuid().nullable(), accountId: z.uuid(),
});
export const savedPatient = z.object({ id: z.uuid(), ...fields, sex: sex.nullish() });
export const onboardingAccount = z.object({
  accountId: z.uuid(),
  patient: savedPatient.extend({
    city: z.string(), ageYears: ageYears.nullable(), weightKg: weightKg.nullable(), pharmacyId: pharmacyId.nullable(),
  }).nullable(),
  pharmacies: z.array(z.object({ id: pharmacyId, name: z.string().min(1) })),
  consent: z.boolean(), keepPhotos: z.boolean().nullable(), photoConsentId: z.uuid().nullable(), fake: z.boolean(),
});

export type ProfileInput = z.infer<typeof onboardingInput>;
export type OnboardingAccount = z.infer<typeof onboardingAccount>;
export type SaveResult = { kind: 'saved'; patient: z.infer<typeof savedPatient> }
  | { kind: 'invalid' | 'unavailable' | 'sign-in' | 'conflict' };
export type WindowPreview = { kind: 'ready'; date: string; iftar: UtcTime; suhoor: UtcTime; unverified: boolean }
  | { kind: 'unavailable' };
export type OnboardingState = { kind: 'ready'; window: WindowPreview } & OnboardingAccount
  | { kind: 'sign-in' | 'forbidden' | 'unavailable' };

export function hasScanProfile(state: OnboardingState) {
  if (state.kind !== 'ready') return false;
  const patient = savedPatient.safeParse(state.patient);
  return patient.success && state.pharmacies.some(({ id }) => id === patient.data.pharmacyId);
}

export function canScan(state: OnboardingState) {
  return state.kind === 'ready' && state.consent && state.keepPhotos !== null && hasScanProfile(state);
}

const arabicDigits = '٠١٢٣٤٥٦٧٨٩';
const easternArabicDigits = '۰۱۲۳۴۵۶۷۸۹';

function decimal(value: string) {
  const ascii = value.trim()
    .replace(/[٠-٩]/g, (digit) => String(arabicDigits.indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String(easternArabicDigits.indexOf(digit)))
    .replace(/[٫,]/g, '.');
  return /^\d+(?:\.\d+)?$/.test(ascii) ? Number(ascii) : NaN;
}

export function parseProfileFields(age: string, weight: string, pharmacy: string, selectedSex: string) {
  return z.object({ ageYears, weightKg, sex, pharmacyId }).safeParse({
    ageYears: decimal(age), weightKg: decimal(weight), pharmacyId: pharmacy, sex: selectedSex,
  });
}
