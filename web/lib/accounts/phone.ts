import { z } from 'zod';

export const phoneNumber = z.string().regex(/^\+?[0-9]{6,15}$/);

// The database takes Latin digits only, and people type spaces, brackets and dashes.
export const phoneDigits = (value: string) => value
  .replace(/[٠-٩۰-۹]/g, (digit) => String(digit.charCodeAt(0) % 16))
  .replace(/[\s().-]/g, '');
