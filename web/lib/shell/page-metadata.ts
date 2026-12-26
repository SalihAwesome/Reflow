import type { Metadata } from 'next';
import { isShellLanguage, type PublicPath, type ShellLanguage } from './routes';

// The browser tab, the phone's app switcher and a screen reader all announce a page by its title.
export const pageTitles: Record<Exclude<PublicPath, ''>, Record<ShellLanguage, string>> = {
  '/about': { en: 'About Reflow', ar: 'عن ريفلو' },
  '/account': { en: 'Account settings', ar: 'إعدادات الحساب' },
  '/alerts': { en: 'Alerts', ar: 'التنبيهات' },
  '/caregiver': { en: 'Caregiver access', ar: 'وصول مقدم الرعاية' },
  '/console': { en: 'Review queue', ar: 'قائمة المراجعة' },
  '/chat': { en: 'Messages', ar: 'الرسائل' },
  '/console/chat': { en: 'Patient messages', ar: 'رسائل المرضى' },
  '/console/access': { en: 'Pharmacist access', ar: 'وصول الصيادلة' },
  '/console/band': { en: 'Band recordings', ar: 'تسجيلات السوار' },
  '/console/demo': { en: 'Demo clock', ar: 'ساعة العرض' },
  '/console/monitor': { en: 'Patient monitoring', ar: 'متابعة المرضى' },
  '/console/record': { en: 'Patient record', ar: 'سجل المريض' },
  '/console/reports': { en: 'Ramadan reports', ar: 'تقارير رمضان' },
  '/daily': { en: 'Daily log', ar: 'السجل اليومي' },
  '/daily/break-fast': { en: 'Fasting help', ar: 'مساعدة الصائم' },
  '/daily/history': { en: 'Dose history', ar: 'سجل الجرعات' },
  '/devices': { en: 'Band', ar: 'السوار' },
  '/draft': { en: 'Pharmacist review', ar: 'مراجعة الصيدلي' },
  '/forgot-password': { en: 'Forgot your password?', ar: 'نسيت كلمة المرور؟' },
  '/google': { en: 'Google sign-in', ar: 'تسجيل الدخول باستخدام Google' },
  '/health': { en: 'Health questions', ar: 'أسئلة صحية' },
  '/help': { en: 'Questions and answers', ar: 'أسئلة وأجوبة' },
  '/offline': { en: 'No internet', ar: 'لا يوجد اتصال بالإنترنت' },
  '/plan': { en: 'My plan', ar: 'خطتي' },
  '/privacy': { en: 'Privacy', ar: 'الخصوصية' },
  '/profile': { en: 'Your profile', ar: 'ملفك الشخصي' },
  '/reset-password': { en: 'Choose a new password', ar: 'اختر كلمة مرور جديدة' },
  '/scan': { en: 'Scan medicines', ar: 'مسح الأدوية' },
  '/sign-in': { en: 'Sign in', ar: 'تسجيل الدخول' },
  '/sign-up': { en: 'Create an account', ar: 'إنشاء حساب' },
};

export function pageMetadata(path: Exclude<PublicPath, ''>) {
  return async ({ params }: { params: Promise<{ lang: string }> }): Promise<Metadata> => {
    const { lang } = await params;
    return isShellLanguage(lang) ? { title: pageTitles[path][lang] } : {};
  };
}
