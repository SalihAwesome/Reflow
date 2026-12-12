import {
  type LucideIcon, Bell, CalendarClock, Check, ClipboardCheck, ClipboardList, Clock3, Globe2, LifeBuoy,
  ListChecks, MoonStar, ScanLine, UserRound, Watch,
} from 'lucide-react';
import { shellCopy } from '../../lib/shell/copy';
import { startCopy } from '../../lib/shell/start-copy';

export type TourId = 'welcome' | 'patient' | 'console';

export type TourStep = {
  target: string;
  Icon: LucideIcon;
  en: readonly [title: string, body: string];
  ar: readonly [title: string, body: string];
};

export const tours: Record<TourId, { steps: readonly TourStep[] }> = {
  welcome: {
    steps: [
      {
        target: 'home-title', Icon: MoonStar,
        en: ['Welcome to Reflow', 'Follow a pharmacist-reviewed medicine plan during Ramadan.'],
        ar: ['مرحبًا بك في ريفلو', 'تابع خطة أدويتك خلال رمضان بعد أن يراجعها الصيدلي.'],
      },
      {
        target: 'language', Icon: Globe2,
        en: ['Choose your language', 'Switch between English and Arabic here at any time.'],
        ar: ['اختر لغتك', 'يمكنك التبديل بين العربية والإنجليزية هنا في أي وقت.'],
      },
      {
        target: 'fasting-help', Icon: LifeBuoy,
        en: [shellCopy.en.fastingHelp, shellCopy.en.unwellHelp],
        ar: [shellCopy.ar.fastingHelp, shellCopy.ar.unwellHelp],
      },
      {
        target: 'how', Icon: ScanLine,
        en: [startCopy.en.steps[0][0], startCopy.en.steps[0][1]],
        ar: [startCopy.ar.steps[0][0], startCopy.ar.steps[0][1]],
      },
      {
        target: 'example-day', Icon: CalendarClock,
        en: [startCopy.en.example, startCopy.en.slots.join(' · ')],
        ar: [startCopy.ar.example, startCopy.ar.slots.join(' · ')],
      },
      {
        target: 'patient-access', Icon: Check,
        en: ['Get started here', 'Create an account to send your medicines to your pharmacy. If you have an account, sign in below.'],
        ar: ['ابدأ من هنا', 'أنشئ حسابًا لإرسال أدويتك إلى صيدليتك. إذا كان لديك حساب، فسجّل الدخول من الرابط أدناه.'],
      },
    ],
  },
  patient: {
    steps: [
      {
        target: 'plan-tracker', Icon: ListChecks,
        en: ['Your path to a plan', 'See what you’ve completed and use the button to go to your next step.'],
        ar: ['خطوات إعداد خطتك', 'اطّلع على الخطوات التي أكملتها واضغط الزر للانتقال إلى خطوتك التالية.'],
      },
      {
        target: 'next-dose', Icon: Clock3,
        en: ['Your next dose', 'See what is due next and how much time is left.'],
        ar: ['جرعتك التالية', 'اعرف الجرعة التالية والوقت المتبقي حتى موعدها.'],
      },
      {
        target: 'plan-tab', Icon: ClipboardList,
        en: ['Plan', 'Open your plan here to see your medicines and when they are due.'],
        ar: ['الخطة', 'افتح خطتك هنا للاطّلاع على أدويتك ومواعيدها.'],
      },
      {
        target: 'daily-tab', Icon: ListChecks,
        en: ['Daily log', 'Record doses and check in on how you’re feeling.'],
        ar: ['السجل اليومي', 'سجّل جرعاتك ودوّن كيف تشعر اليوم.'],
      },
      {
        target: 'devices-tab', Icon: Watch,
        en: ['Band', 'Open the Band tab to connect your band and see its readings.'],
        ar: ['السوار', 'افتح تبويب السوار لتوصيل سوارك وعرض قراءاته.'],
      },
      {
        target: 'profile', Icon: UserRound,
        en: ['Profile', 'Update your information and consent here. You can also replay this tour from Profile.'],
        ar: ['الملف الشخصي', 'حدّث معلوماتك وخيارات الموافقة هنا. يمكنك أيضًا إعادة الجولة من ملفك الشخصي.'],
      },
    ],
  },
  console: {
    steps: [
      {
        target: 'review-queue', Icon: ClipboardList,
        en: ['Review queue', 'Open the queue to see cases waiting for review.'],
        ar: ['قائمة المراجعة', 'افتح القائمة لرؤية الحالات التي تنتظر المراجعة.'],
      },
      {
        target: 'patient-monitoring', Icon: Bell,
        en: ['Patient monitoring', 'Follow patient check-ins and see who may need follow-up.'],
        ar: ['متابعة المرضى', 'تابع تسجيلات المرضى اليومية واعرف من قد يحتاج إلى متابعة.'],
      },
      {
        target: 'case-review', Icon: ClipboardCheck,
        en: ['Review a case', 'Open a patient. The top of the page says what is left to do, and each medicine shows what it needs before you approve the plan.'],
        ar: ['مراجعة حالة', 'افتح ملف المريض. يعرض أعلى الصفحة ما بقي، ويوضح كل دواء ما يحتاج إليه قبل اعتماد الخطة.'],
      },
    ],
  },
};

export const tourCopy = {
  en: {
    start: 'Take a tour', back: 'Back', next: 'Next', done: 'Done', skip: 'Skip', replay: 'Show me the tour again',
    progress: (current: string, total: string) => `Step ${current} of ${total}`,
  },
  ar: {
    start: 'جولة تعريفية', back: 'السابق', next: 'التالي', done: 'تم', skip: 'تخطّي', replay: 'أرني الجولة مرة أخرى',
    progress: (current: string, total: string) => `الخطوة ${current} من ${total}`,
  },
};
