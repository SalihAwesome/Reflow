import type { ShellLanguage } from '../shell/routes';

const english = {
  title: 'Your history',
  intro: 'The doses and check-ins you recorded in the last 30 days.',
  link: 'See your last 30 days',
  linkHelp: 'Doses, glucose readings, and a report you can print.',
  back: 'Back to daily log',
  print: 'Print or save as PDF',
  loading: 'Loading your history…',
  error: 'Your history could not load.',
  retry: 'Try again',
  empty: 'Nothing is recorded yet. Your doses and check-ins show here after you record them.',
  openLog: 'Open daily log',
  doses: 'Doses',
  readings: 'Glucose readings',
  noReadings: 'No glucose readings in this period.',
  limits: 'The dashed lines are the limits for breaking the fast.',
  low: 'Below the low limit',
  high: 'Above the high limit',
  within: 'Between the limits',
  lowest: 'Lowest',
  highest: 'Highest',
  days: 'Day by day',
  dayTaken: '{taken} of {total} taken',
  dayTakenSoFar: '{taken} of {total} taken so far',
  noneDue: 'No doses due yet',
  brokeFast: 'Broke the fast',
  patient: 'Patient',
  period: 'Period',
  approvedBy: 'Plan approved by',
  selfReported: 'The patient entered these records. A pharmacist did not check them.',
  record: 'Dose record',
  recordIntro: 'What the patient recorded in the last 7 days.',
  recordEmpty: 'This patient recorded nothing in the last 7 days.',
  recordError: 'The dose record could not load.',
  recordForbidden: 'This account cannot open this record. The demo pharmacist can open the demo patients only.',
  board: 'Back to patient monitoring',
  status: {
    taken: 'Taken', 'not-taken': 'Not taken', unrecorded: 'Not recorded', due: 'Due now', later: 'Later today',
  },
};

export const historyCopy: Record<ShellLanguage, typeof english> = {
  en: english,
  ar: {
    title: 'سجلّك السابق',
    intro: 'الجرعات والقياسات التي سجّلتها في آخر ٣٠ يومًا.',
    link: 'اعرض آخر ٣٠ يومًا',
    linkHelp: 'الجرعات وقراءات السكر وتقرير يمكنك طباعته.',
    back: 'العودة إلى السجل اليومي',
    print: 'اطبع أو احفظ بصيغة PDF',
    loading: 'جارٍ تحميل سجلّك…',
    error: 'تعذّر تحميل سجلّك.',
    retry: 'حاول مرة أخرى',
    empty: 'لم يُسجَّل شيء بعد. تظهر جرعاتك وقياساتك هنا بعد تسجيلها.',
    openLog: 'افتح السجل اليومي',
    doses: 'الجرعات',
    readings: 'قراءات السكر',
    noReadings: 'لا توجد قراءات سكر في هذه الفترة.',
    limits: 'الخطوط المتقطعة هي حدود الإفطار.',
    low: 'أقل من الحد الأدنى',
    high: 'أعلى من الحد الأعلى',
    within: 'بين الحدّين',
    lowest: 'الأدنى',
    highest: 'الأعلى',
    days: 'يومًا بيوم',
    dayTaken: 'أُخذت {taken} من {total}',
    dayTakenSoFar: 'أُخذت {taken} من {total} حتى الآن',
    noneDue: 'لم يحن موعد أي جرعة بعد',
    brokeFast: 'أفطر المريض',
    patient: 'المريض',
    period: 'الفترة',
    approvedBy: 'اعتمد الخطة',
    selfReported: 'أدخل المريض هذه السجلات، ولم يراجعها صيدلي.',
    record: 'سجل الجرعات',
    recordIntro: 'ما سجّله المريض في آخر ٧ أيام.',
    recordEmpty: 'لم يسجّل هذا المريض شيئًا في آخر ٧ أيام.',
    recordError: 'تعذّر تحميل سجل الجرعات.',
    recordForbidden: 'لا يمكن لهذا الحساب فتح هذا السجل. الصيدلي التجريبي يفتح سجلات المرضى التجريبيين فقط.',
    board: 'العودة إلى متابعة المرضى',
    status: {
      taken: 'أُخذت', 'not-taken': 'لم تُؤخذ', unrecorded: 'لم تُسجَّل', due: 'حان وقتها', later: 'لاحقًا اليوم',
    },
  },
};

const numbering = (lang: ShellLanguage) => lang === 'ar' ? 'arab' : 'latn';

export const formatCount = (value: number, lang: ShellLanguage) =>
  new Intl.NumberFormat(lang, { numberingSystem: numbering(lang), maximumFractionDigits: 1 }).format(value);

export const formatDay = (value: number, lang: ShellLanguage, options: Intl.DateTimeFormatOptions = {
  weekday: 'long', day: 'numeric', month: 'long',
}) => new Intl.DateTimeFormat(lang === 'en' ? 'en-GB' : lang, {
  timeZone: 'Asia/Qatar', numberingSystem: numbering(lang), ...options,
}).format(value);

export const formatTime = (value: number, lang: ShellLanguage) => new Intl.DateTimeFormat(lang, {
  timeZone: 'Asia/Qatar', numberingSystem: numbering(lang), hour: 'numeric', minute: '2-digit',
}).format(value);
