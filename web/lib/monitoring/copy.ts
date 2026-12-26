import { wallTime } from '../clock';
import { renderTemplate } from '../messages';
import type { ShellLanguage } from '../shell/routes';
import type { MonitorAlert } from './model';

type Event = Pick<MonitorAlert, 'type' | 'slot'>;
const slotEvents = new Set(['missedDose', 'lateDose']);

// These titles speak to the patient, so a caregiver or a pharmacist reads another one.
const addressesPatient = new Set(['glucoseOutOfRange', 'breakFastOutOfRange', 'heartRateTooLow', 'wearingOff', 'breakFastNoReading']);

export function alertCopy({ type, slot }: Event, lang: ShellLanguage, reader: 'patient' | 'other' = 'patient') {
  const key = type.replace(/[A-Z]/g, (letter) => '-' + letter.toLowerCase());
  const title = 'alerts.' + key + '.title';
  const needsSlot = slotEvents.has(type);
  return {
    title: reader === 'other' && addressesPatient.has(type) ? renderTemplate('monitor.about.' + key, {}, lang) : needsSlot && !slot || type === 'alarmingSymptom'
      ? renderTemplate('monitor.' + key, {}, lang)
      : renderTemplate(title, needsSlot && slot ? { slot } : {}, lang),
    next: renderTemplate(type === 'alarmingSymptom' ? 'monitor.alarming-symptom.next' : 'alerts.' + key + '.next', {}, lang),
  };
}

export const monitorMarkup = {
  en: {
    board: 'Patient monitoring', inbox: 'Alerts', review: 'Review queue', red: 'Contact today',
    amber: 'Check in', green: 'On track', open: 'Open', closed: 'Closed', patient: 'Patient',
    fake: 'Demo data', simulated: 'Simulated', call: 'Call', message: 'Email', plan: 'Revise plan',
    forPatient: 'Next step for the patient', patientAcknowledged: 'Patient acknowledged',
    noContact: 'Contact details unavailable', planless: 'No active plan', noEvents: 'No open alerts',
    history: 'Closed alerts', dailyLog: 'Open daily log',
    emptyBoard: 'No patients to monitor', emptyInbox: 'You’re all caught up',
    loading: 'Loading alerts…',
    sentLate: 'The patient took this dose on time. The phone had no internet and sent the record later.',
    note: 'Closure note', close: 'Close alert', ack: 'I understand',
    saving: 'Saving…', error: 'Couldn’t save. Try again.', retry: 'Reload', view: 'View', more: 'and {count} more',
    enable: 'Enable push alerts', summary: 'Daily monitoring summary', summaryBody: 'Amber and green alerts',
    filter: 'Patient status', all: 'All patients', timeline: 'Alert history', pushUnavailable: 'Push alerts are unavailable on this device.',
    summaryDelivery: 'Amber and green alerts are sent in the daily summary.',
    newMessage: 'You have a new message in Reflow',
    homeScreen: 'To get notifications on this iPhone or iPad:',
    homeScreenSteps: ['Tap Share in Safari.', 'Choose “Add to Home Screen”.', 'Open Reflow from your Home Screen.'],
  },
  ar: {
    board: 'متابعة المرضى', inbox: 'التنبيهات', review: 'قائمة المراجعة', red: 'تواصل اليوم',
    amber: 'تابع الحالة', green: 'على المسار', open: 'مفتوح', closed: 'مغلق', patient: 'المريض',
    fake: 'بيانات تجريبية', simulated: 'محاكاة', call: 'اتصال', message: 'بريد إلكتروني', plan: 'تعديل الخطة',
    forPatient: 'الخطوة التالية للمريض', patientAcknowledged: 'أكّد المريض الاطّلاع',
    noContact: 'بيانات التواصل غير متاحة', planless: 'لا توجد خطة نشطة', noEvents: 'لا توجد تنبيهات مفتوحة',
    history: 'التنبيهات المغلقة', dailyLog: 'فتح السجل اليومي',
    emptyBoard: 'لا يوجد مرضى للمتابعة', emptyInbox: 'لا توجد تنبيهات تنتظر المتابعة',
    loading: 'جارٍ تحميل التنبيهات…',
    sentLate: 'أخذ المريض هذه الجرعة في وقتها، لكن هاتفه كان دون إنترنت فأرسل السجل لاحقًا.',
    note: 'ملاحظة الإغلاق', close: 'إغلاق التنبيه', ack: 'تأكيد الاطّلاع',
    saving: 'جارٍ الحفظ…', error: 'تعذّر الحفظ. حاول مجددًا.', retry: 'إعادة التحميل', view: 'عرض', more: 'وعدد التنبيهات الأخرى {count}',
    enable: 'تفعيل إشعارات التنبيه', summary: 'ملخّص المتابعة اليومي', summaryBody: 'التنبيهات الصفراء والخضراء',
    filter: 'حالة المريض', all: 'جميع المرضى', timeline: 'سجل التنبيهات', pushUnavailable: 'إشعارات التنبيه غير متاحة على هذا الجهاز.',
    summaryDelivery: 'تُرسل التنبيهات الصفراء والخضراء في الملخّص اليومي.',
    newMessage: 'لديك رسالة جديدة في Reflow',
    homeScreen: 'للحصول على الإشعارات على هذا الآيفون أو الآيباد:',
    homeScreenSteps: ['اضغط «مشاركة» في Safari.', 'اختر «إضافة إلى الشاشة الرئيسية».', 'افتح Reflow من الشاشة الرئيسية.'],
  },
} as const;

const qatarDay = (ms: number) => Date.parse(new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Qatar' }).format(ms)) / 86_400_000;

export function alertTime(value: string, lang: ShellLanguage, now = wallTime()) {
  const options = { timeZone: 'Asia/Qatar', numberingSystem: lang === 'ar' ? 'arab' : 'latn' } as const;
  const date = new Date(value);
  const daysAgo = qatarDay(now) - qatarDay(date.getTime());
  const relative = () => new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(-daysAgo, 'day');
  return {
    time: new Intl.DateTimeFormat(lang, { ...options, timeStyle: 'short' }).format(date),
    day: daysAgo === 0 || daysAgo === 1
      ? relative().replace(/^./, (letter) => letter.toUpperCase())
      : new Intl.DateTimeFormat(lang, { ...options, dateStyle: 'medium' }).format(date),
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
