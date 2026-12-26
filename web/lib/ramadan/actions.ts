'use server';

import { revalidatePath } from 'next/cache';
import type { SwitchBackStatus } from './model';
import { approveNormalDoses } from './server';

export type { SwitchBackStatus } from './model';

export async function approveNormalSchedule(
  version: string,
  medicines: readonly { id: string; frequency: number; wholeDoses: boolean }[],
  _: SwitchBackStatus,
  form: FormData,
): Promise<SwitchBackStatus> {
  const status = await approveNormalDoses(version, medicines, medicines.flatMap(({ id, frequency }) =>
    Array.from({ length: frequency }, (_, index) => ({
      medicineId: id,
      localTime: form.get(id + '-time-' + index),
      quantity: form.get(id + '-quantity-' + index),
      prescriber: form.get(id + '-prescriber'),
    })),
  ));
  if (status === 'approved') revalidatePath('/[lang]', 'layout');
  return status;
}
