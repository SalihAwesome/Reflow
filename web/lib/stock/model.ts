import { z } from 'zod';
import { medicineNameSchema } from '../patient-plan/model';

export const stockSchema = z.array(z.object({
  medicineId: z.uuid(), name: medicineNameSchema, strength: z.string().nullable(), perDose: z.number().nullable(), left: z.number().nullable(),
  dosesPerDay: z.int().positive(), daysLeft: z.int().nonnegative().nullable(), countedAt: z.string().nullable(),
}));
export type Stock = z.infer<typeof stockSchema>[number];

// The NHS says to order a repeat prescription up to 5 working days before you need it, which is about a week.
// https://www.nhs.uk/nhs-services/prescriptions/how-to-order-a-repeat-prescription/
export const lowStockDays = 7;

export function stockLevel({ left, daysLeft }: Stock) {
  if (left === null) return 'uncounted';
  if (left === 0) return 'none';
  return daysLeft !== null && daysLeft <= lowStockDays ? 'low' : 'enough';
}

export const stockName = ({ name, strength }: Stock) => [name, strength].filter(Boolean).join(' ');

// Reads Arabic digits and both decimal signs. Anything that is not a plain number is NaN.
export function typedNumber(value: string) {
  const ascii = value.trim()
    .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) % 16))
    .replace(/[٫,]/g, '.');
  return /^\d+(?:\.\d+)?$/.test(ascii) ? Number(ascii) : NaN;
}
