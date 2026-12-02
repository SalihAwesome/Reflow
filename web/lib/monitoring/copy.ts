import { renderTemplate } from '../messages';
import type { ShellLanguage } from '../shell/routes';
import type { MonitorAlert } from './model';

type Event = Pick<MonitorAlert, 'type' | 'slot'>;
const slotEvents = new Set(['missedDose', 'lateDose']);

export function alertCopy({ type, slot }: Event, lang: ShellLanguage) {
  const key = type.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());
  const title = 'alerts.' + key + '.title';
  const needsSlot = slotEvents.has(type);
  return {
    title: needsSlot && !slot || type === 'alarmingSymptom'
      ? renderTemplate('monitor.' + key, {}, lang)
      : renderTemplate(title, needsSlot && slot ? { slot } : {}, lang),
    next: renderTemplate(type === 'alarmingSymptom' ? 'monitor.alarming-symptom.next' : 'alerts.' + key + '.next', {}, lang),
  };
}

export const monitorMarkup = {
  en: {
    board: 'Patient monitoring', inbox: 'Alerts', review: 'Review queue', red: 'Contact today',
    amber: 'Check in', green: 'On track', open: 'Open', closed: 'Closed', patient: 'Patient',
    fake: 'Fake data', simulated: 'Simulated', call: 'Call', message: 'Message', plan: 'Revise plan',
    forPatient: 'Next step for the patient', patientAcknowledged: 'Patient acknowledged',
    noContact: 'Contact details unavailable', noPlan: 'Plan unavailable', noEvents: 'No open alerts',
    history: 'Closed alerts', dailyLog: 'Open daily log',
    emptyBoard: 'No patients to monitor', emptyInbox: 'You’re all caught up',
    loading: 'Loading alerts…', signIn: 'Sign in to see alerts',
    signInLink: 'Go to sign in', note: 'Closure note', close: 'Close alert', ack: 'Acknowledge',
    saving: 'Saving…', error: 'Couldn’t save. Try again.', retry: 'Reload', view: 'View alerts',
    enable: 'Enable push alerts', summary: 'Daily monitoring summary', summaryBody: 'Amber and green alerts',
    filter: 'Patient status', all: 'All patients', timeline: 'Alert history', pushUnavailable: 'Push alerts are unavailable on this device.',
    summaryDelivery: 'Amber and green alerts are sent in the daily summary.',
  },
  ar: {
    board: 'متابعة المرضى', inbox: 'التنبيهات', review: 'قائمة المراجعة', red: 'تواصل اليوم',
    amber: 'تابع الحالة', green: 'على المسار', open: 'مفتوح', closed: 'مغلق', patient: 'المريض',
    fake: 'بيانات وهمية', simulated: 'محاكاة', call: 'اتصال', message: 'رسالة', plan: 'تعديل الخطة',
    forPatient: 'الخطوة التالية للمريض', patientAcknowledged: 'أكّد المريض الاطّلاع',
    noContact: 'بيانات التواصل غير متاحة', noPlan: 'الخطة غير متاحة', noEvents: 'لا توجد تنبيهات مفتوحة',
    history: 'التنبيهات المغلقة', dailyLog: 'فتح السجل اليومي',
    emptyBoard: 'لا يوجد مرضى للمتابعة', emptyInbox: 'لا توجد تنبيهات تنتظر المتابعة',
    loading: 'جارٍ تحميل التنبيهات…', signIn: 'سجّل الدخول لعرض التنبيهات',
    signInLink: 'الانتقال إلى تسجيل الدخول', note: 'ملاحظة الإغلاق', close: 'إغلاق التنبيه', ack: 'تأكيد الاطّلاع',
    saving: 'جارٍ الحفظ…', error: 'تعذّر الحفظ. حاول مجددًا.', retry: 'إعادة التحميل', view: 'عرض التنبيهات',
    enable: 'تفعيل إشعارات التنبيه', summary: 'ملخّص المتابعة اليومي', summaryBody: 'التنبيهات الصفراء والخضراء',
    filter: 'حالة المريض', all: 'جميع المرضى', timeline: 'سجل التنبيهات', pushUnavailable: 'إشعارات التنبيه غير متاحة على هذا الجهاز.',
    summaryDelivery: 'تُرسل التنبيهات الصفراء والخضراء في الملخّص اليومي.',
  },
} as const;

export function alertTime(value: string, lang: ShellLanguage) {
  const options = { timeZone: 'Asia/Qatar', numberingSystem: lang === 'ar' ? 'arab' : 'latn' } as const;
  const date = new Date(value);
  return {
    time: new Intl.DateTimeFormat(lang, { ...options, timeStyle: 'short' }).format(date),
    day: new Intl.DateTimeFormat(lang, { ...options, dateStyle: 'medium' }).format(date),
  };
}

export function monitorPushContent(
  job: Event & { role: string; patientName: string | null },
  lang: ShellLanguage,
) {
  if (job.role === 'patient') return alertCopy(job, lang);
  const role = job.role === 'caregiver' ? 'caregiver' : 'pharmacist';
  return {
    title: [job.patientName, renderTemplate('monitor.' + role + '.title', {}, lang)].filter(Boolean).join(' · '),
    next: renderTemplate('monitor.' + role + '.next', {}, lang),
  };
}
