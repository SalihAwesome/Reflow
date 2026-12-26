import type { ShellLanguage } from '../shell/routes';

// The Android app's sentences (app.dose.*), word for word. tookAt and notComeYet are new on the website.
const english = {
  notYet: 'Not time yet',
  opens: 'You can record it from {time}.',
  alreadyTook: 'I already took it',
  earlyTitle: 'It’s not time for this dose yet.',
  earlyText: 'It is planned for {time}. If you haven’t taken it, wait until then.',
  wait: 'I’ll wait',
  takenEarly: 'You took this before its time. Don’t take it again at {time}, and tell your pharmacist.',
  past: 'This dose was planned for {time}. When did you take it?',
  onTime: 'At its time',
  justNow: 'Just now',
  missed: 'Don’t take two doses at once to catch up. Ask your pharmacist what to do.',
  lastTaken: 'You last took this medicine at {time}.',
  again: 'You already recorded this medicine at {time}. Did you take another dose?',
  againYes: 'Yes, another dose',
  allTaken: 'I took all {count}',
  bothTaken: 'I took both',
  change: 'You recorded this dose as taken at {time}. Did you not take it?',
  tookAt: 'When did you take it?',
  notComeYet: 'That time has not come yet. Check the time.',
};

export const doseCopy: Record<ShellLanguage, typeof english> = {
  en: english,
  ar: {
    notYet: 'لم يحن الموعد بعد',
    opens: 'يمكنك تسجيلها ابتداءً من {time}.',
    alreadyTook: 'تناولتها بالفعل',
    earlyTitle: 'لم يحن موعد هذه الجرعة بعد.',
    earlyText: 'موعدها {time}. إذا لم تتناولها، فانتظر حتى ذلك الوقت.',
    wait: 'سأنتظر',
    takenEarly: 'تناولت هذه الجرعة قبل موعدها. لا تتناولها مرة أخرى في {time}، وأخبر الصيدلي.',
    past: 'كان موعد هذه الجرعة {time}. متى تناولتها؟',
    onTime: 'في موعدها',
    justNow: 'الآن',
    missed: 'لا تتناول جرعتين معًا لتعويض ما فاتك. اسأل الصيدلي عمّا يجب فعله.',
    lastTaken: 'آخر مرة تناولت فيها هذا الدواء كانت {time}.',
    again: 'سجّلت تناول هذا الدواء في {time}. هل تناولت جرعة أخرى؟',
    againYes: 'نعم، جرعة أخرى',
    allTaken: 'تناولت الأدوية كلها ({count})',
    bothTaken: 'تناولت الدواءين',
    change: 'سجّلت أنك تناولت هذه الجرعة في {time}. ألم تتناولها؟',
    tookAt: 'متى تناولتها؟',
    notComeYet: 'لم يحن هذا الوقت بعد. تحقّق من الوقت.',
  },
};
