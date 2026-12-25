// @vitest-environment jsdom
/// <reference types="vite/client" />
import type { Metadata } from 'next';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { NotFoundScreen } from '../components/shell/not-found';
import { ShellRuntime } from '../components/shell/runtime';
import { pageTitles } from '../lib/shell/page-metadata';
import nextConfig from '../next.config';
import { publicPaths } from '../lib/shell/routes';

type Language = 'en' | 'ar';
type RouteProps = { params: Promise<{ lang: Language }> };
type Route = {
  default: (props: RouteProps) => ReactElement | Promise<ReactElement>;
  generateMetadata?: (props: RouteProps) => Promise<Metadata>;
};
type Layout = {
  default: (props: RouteProps & { children: ReactElement }) => ReactElement | Promise<ReactElement>;
};

vi.mock('next/font/local', () => ({
  default: () => ({ variable: 'reflow-font' }),
}));
vi.mock('server-only', () => ({}));
vi.mock('next/navigation', async (importOriginal) => ({
  ...await importOriginal<typeof import('next/navigation')>(),
  useRouter: () => ({ refresh: vi.fn() }),
}));
vi.mock('../lib/caregiver/server', () => ({ loadCaregiver: async () => ({ kind: 'sign-in' }) }));
vi.mock('../lib/patient-plan/server', () => ({ loadPatientPlan: async () => ({ kind: 'sign-in' }) }));
vi.mock('../lib/monitoring/server', () => ({
  loadMonitorBoard: async () => ({ kind: 'sign-in' }),
  loadMonitorViewer: async () => ({ kind: 'sign-in' }),
}));

vi.mock('../lib/accounts/server', () => ({
  requireRole: vi.fn(), readAccount: async () => null, demoSignInEnabled: () => false, passwordResetOrigin: () => null,
}));
vi.mock('../lib/clock/server', () => ({
  clockHandlers: async () => ({ panel: async () => ({ kind: 'sign-in' }) }),
}));
vi.mock('../lib/console-review/server', () => ({ loadConsole: async () => ({ kind: 'sign-in' }) }));
vi.mock('../lib/ramadan/server', () => ({ loadRamadanReports: async () => ({ kind: 'sign-in' }) }));
vi.mock('../components/shell/clock-runtime', () => ({ ClockRuntime: () => null }));
vi.mock('../lib/onboarding/server', () => ({
  loadOnboarding: async () => ({ kind: 'sign-in' }),
  saveOnboarding: vi.fn(),
}));

const pages = import.meta.glob<Route>('../app/**/page.tsx', { eager: true });
const layouts = import.meta.glob<Layout>('../app/**/layout.tsx', { eager: true });
const routes = [
  ['', 'Plan your Ramadan medicines with your pharmacist', 'خطّط لأدويتك في رمضان مع صيدليك'],
  ['profile', 'Your profile', 'ملفك الشخصي'],
  ['scan', 'Scan medicines', 'مسح الأدوية'],
  ['health', 'Health questions', 'أسئلة صحية'],
  ['draft', 'Pharmacist review', 'مراجعة الصيدلي'],
  ['plan', 'My plan', 'خطتي'],
  ['daily', 'Daily log', 'السجل اليومي'],
  ['devices', 'Band', 'السوار'],
  ['console', 'Pharmacist console', 'لوحة الصيدلي'],
  ['console/demo', 'Demo clock', 'ساعة العرض التجريبي'],
  ['daily/break-fast', 'Break your fast', 'أفطِر'],
  ['console/monitor', 'Patient monitoring', 'متابعة المرضى'],
  ['alerts', 'Alerts', 'التنبيهات'],
  ['caregiver', 'Caregiver access', 'وصول مقدم الرعاية'],
  ['sign-in', 'Sign in', 'تسجيل الدخول'],
  ['sign-up', 'Create an account', 'إنشاء حساب'],
  ['help', 'Questions and answers', 'أسئلة وأجوبة'],
  ['privacy', 'Privacy', 'الخصوصية'],
  ['about', 'About Reflow', 'عن ريفلو'],
  ['console/reports', 'Ramadan reports', 'تقارير رمضان'],
  ['console/band', 'Band recordings', 'تسجيلات السوار'],
  ['chat', 'Messages', 'الرسائل'],
  ['console/chat', 'Patient messages', 'رسائل المرضى'],
] as const;

afterEach(cleanup);

test('every page opens in English without a language prefix', async () => {
  const paths = Object.keys(pages).map((file) => file.replace('../app/[lang]', '').replace('/page.tsx', ''));
  expect([...publicPaths, '/[...missing]'].sort()).toEqual(paths.sort());
  expect(await nextConfig.rewrites?.()).toEqual(publicPaths.map((path) => ({ source: path || '/', destination: '/en' + path })));
  expect(layouts['../app/layout.tsx']).toBeUndefined();
});

test('every page has its own title in both languages', async () => {
  for (const lang of ['en', 'ar'] as const) {
    const titles = Object.values(pageTitles).map((title) => title[lang]);
    expect(new Set(titles).size).toBe(titles.length);
  }
  for (const [file, page] of Object.entries(pages)) {
    if (file.endsWith('[lang]/page.tsx') || file.includes('[...missing]')) continue;
    const path = file.replace('../app/[lang]', '').replace('/page.tsx', '') as keyof typeof pageTitles;
    const metadata = await page.generateMetadata?.({ params: Promise.resolve({ lang: 'ar' }) });
    expect(metadata?.title, path).toBe(pageTitles[path].ar);
  }
});

test.each([['en', 'We can’t find this page', '/'], ['ar', 'لم نجد هذه الصفحة', '/ar']] as const)('the %s not-found screen leads home', (lang, title, home) => {
  render(<ShellRuntime lang={lang}><NotFoundScreen /></ShellRuntime>);
  expect(screen.getByRole('heading', { level: 1, name: title })).toBeTruthy();
  expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toContain(home);
});

test.each(routes)('renders /%s in English and Arabic', async (path, english, arabic) => {
  const segment = path ? `${path}/` : '';
  const Page = pages[`../app/[lang]/${segment}page.tsx`]?.default;
  expect(Page, `route module for /${path}`).toBeTypeOf('function');
  for (const [lang, heading] of [['en', english], ['ar', arabic]] as const) {
    render(await Page({ params: Promise.resolve({ lang }) }));
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeTruthy();
    cleanup();
  }
});

test.each([['en', 'ltr'], ['ar', 'rtl']] as const)(
  'sets the %s document language and direction',
  async (lang, dir) => {
    const Layout = layouts['../app/[lang]/layout.tsx']?.default;
    expect(Layout, 'localized root layout').toBeTypeOf('function');
    const markup = renderToStaticMarkup(
      await Layout({ params: Promise.resolve({ lang }), children: <main /> }),
    );
    const document = new DOMParser().parseFromString(markup, 'text/html');
    expect(document.documentElement.lang).toBe(lang);
    expect(document.documentElement.dir).toBe(dir);
  },
);
