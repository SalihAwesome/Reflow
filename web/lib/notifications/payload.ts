import type { Language } from '../contracts/model';
import { renderTemplate } from '../messages';
import type { Reminder } from './schedule';

export function notificationPayload(reminder: Reminder, language: Language, patientId: string) {
  const title = renderTemplate('notifications.dose-due.title', {}, language);
  const body = reminder.kind === 'suhoor-deadline'
    ? renderTemplate('notifications.suhoor-deadline', { minutes: reminder.minutes }, language)
    : reminder.slot
      ? renderTemplate('notifications.dose-due.body', { slot: reminder.slot }, language)
      : renderTemplate('notifications.dose-due.fixed', {}, language);
  return { title, body, tag: reminder.tag, lang: language, patientId };
}
