// @vitest-environment jsdom
/// <reference types="vite/client" />
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import nextConfig from '../next.config';
import { publicPaths } from '../lib/shell/routes';

type Language = 'en' | 'ar';
type RouteProps = { params: Promise<{ lang: Language }> };
type Route = { default: (props: RouteProps) => ReactElement | Promise<ReactElement> };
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
  ['console/reports', 'Ramadan reports', 'تقارير رمضان'],
  ['console/band', 'Band recordings', 'تسجيلات السوار'],
] as const;

afterEach(cleanup);

test('every page opens in English without a language prefix', async () => {
  const paths = Object.keys(pages).map((file) => file.replace('../app/[lang]', '').replace('/page.tsx', ''));
  expect([...publicPaths].sort()).toEqual(paths.sort());
  expect(await nextConfig.rewrites?.()).toEqual(publicPaths.map((path) => ({ source: path || '/', destination: '/en' + path })));
  expect(layouts['../app/layout.tsx']).toBeUndefined();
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
