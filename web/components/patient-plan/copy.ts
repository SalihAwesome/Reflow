// The Android app's app.plan.changeUnsent, word for word.
export const changeCopy = {
  en: { unsent: 'Your pharmacist hasn’t received your new medicine list yet. Answer the health questions to send it.' },
  ar: { unsent: 'لم تصل قائمة أدويتك الجديدة إلى صيدليك بعد. أجب عن الأسئلة الصحية لإرسالها.' },
};

export const trackerCopy = {
  en: {
    title: 'Steps to your plan', step: (current: string, total: string) => `Step ${current} of ${total}`, done: 'Done', current: 'Current step', upcoming: 'Upcoming',
    unavailable: 'Check again for your next step.', retry: 'Check progress',
    steps: {
      profile: ['Complete your profile', 'Complete profile'],
      consent: ['Review your consent', 'Review consent'],
      scan: ['Scan your medicines', 'Scan medicines'],
      health: ['Answer health questions', 'Answer health questions'],
      draft: ['Pharmacist review', 'See what you sent'],
      plan: ['Accept your plan', 'Review and accept plan'],
    },
  },
  ar: {
    title: 'خطوات إعداد خطتك', step: (current: string, total: string) => `الخطوة ${current} من ${total}`, done: 'مكتملة', current: 'الخطوة الحالية', upcoming: 'قادمة',
    unavailable: 'تحقّق مجددًا لمعرفة خطوتك التالية.', retry: 'تحقّق من التقدّم',
    steps: {
      profile: ['أكمل ملفك الشخصي', 'أكمل الملف الشخصي'],
      consent: ['راجع خيارات الموافقة', 'راجع خيارات الموافقة'],
      scan: ['امسح أدويتك', 'امسح الأدوية'],
      health: ['أجب عن الأسئلة الصحية', 'أجب عن الأسئلة الصحية'],
      draft: ['مراجعة الصيدلي', 'اطّلع على ما أرسلته'],
      plan: ['اقبل خطتك', 'راجع الخطة واقبلها'],
    },
  },
};
