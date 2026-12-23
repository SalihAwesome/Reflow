import type { ShellLanguage } from '../shell/routes';

const english = {
  saved: 'This is the plan saved on this phone on {when}.',
  doses: 'You can still record your doses. Reflow sends them to your pharmacy when the internet is back.',
  reminders: 'Without internet, reminders ring only while Reflow is open on your screen.',
  unknown: 'This phone has not received today’s records. A dose you already recorded can show as not recorded, so check before you take it.',
  waiting: 'Saved on this phone. Reflow sends it when you have internet.',
  noPlan: 'No plan is saved on this phone. Connect to the internet to open your plan.',
  noActivePlan: 'You had no active plan when you last had internet.',
  needsInternet: 'This page needs the internet.',
  retry: 'Try again',
  home: 'Back to home',
  checkIn: 'You can log how you feel when the internet is back.',
  refusedTitle: 'Your pharmacy did not get these records',
  refusedText: 'Your plan changed, or the records were too old to send. Tell your pharmacy about them.',
  refusedDose: 'Dose planned for {when}',
  taken: 'Taken',
  notTaken: 'Not taken',
  dismiss: 'I understand',
};

export const offlineCopy: Record<ShellLanguage, typeof english> = {
  en: english,
  ar: {
    saved: 'هذه خطتك المحفوظة على هذا الهاتف بتاريخ {when}.',
    doses: 'يمكنك الاستمرار في تسجيل جرعاتك، ويرسلها ريفلو إلى صيدليتك عند عودة الإنترنت.',
    reminders: 'من دون إنترنت، تعمل التذكيرات فقط ما دام ريفلو مفتوحًا على شاشتك.',
    unknown: 'لم تصل سجلات اليوم إلى هذا الهاتف. قد تظهر جرعة سجّلتها من قبل كأنها غير مسجّلة، فتأكد قبل أن تأخذها.',
    waiting: 'محفوظة على هذا الهاتف، ويرسلها ريفلو عند توفر الإنترنت.',
    noPlan: 'لا توجد خطة محفوظة على هذا الهاتف. اتصل بالإنترنت لفتح خطتك.',
    noActivePlan: 'لم تكن لديك خطة سارية عند آخر اتصال بالإنترنت.',
    needsInternet: 'تحتاج هذه الصفحة إلى الإنترنت.',
    retry: 'حاول مرة أخرى',
    home: 'العودة إلى الرئيسية',
    checkIn: 'يمكنك تسجيل كيف تشعر عند عودة الإنترنت.',
    refusedTitle: 'لم تصل هذه السجلات إلى صيدليتك',
    refusedText: 'تغيّرت خطتك أو مضى وقت طويل على السجلات، فلم يمكن إرسالها. أخبر صيدليتك بها.',
    refusedDose: 'الجرعة المقررة في {when}',
    taken: 'أُخذت',
    notTaken: 'لم تُؤخذ',
    dismiss: 'فهمت',
  },
};
