import { Message, renderTemplate } from '../lib/messages';
import { parseMedicineId, parseUtcTime } from '../lib/contracts';

export function checkMessageTypes(arbitrary: string) {
  const medicine = parseMedicineId('00000000-0000-4000-8000-000000000001');
  const time = parseUtcTime('2027-02-10T00:00:00Z');
  const values = { medicine, time, count: 2, slot: 'iftar' } as const;
  renderTemplate('plan.line', values, 'en');
  Message({ id: 'plan.line', params: values, lang: 'en' });

  // @ts-expect-error Free text is not a template parameter.
  renderTemplate('plan.line', { ...values, medicine: arbitrary }, 'en');
  // @ts-expect-error Free text is not a Message parameter.
  Message({ id: 'plan.line', params: { ...values, count: arbitrary }, lang: 'ar' });
  // @ts-expect-error Even a literal free-text value cannot be a time.
  renderTemplate('plan.line', { ...values, time: 'take it now' }, 'en');
}
