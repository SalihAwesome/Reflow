import fixture from '../../generated/seed/fake-window.json';
import slots from '../../generated/shared/slots.json';
import { fastingWindow } from '../engine/fasting-window';
import { demoActionSchema, type ClockAccount, type RealtimeClock } from './types';

export const demoDay = {
  date: fixture.demoDate.value ?? fixture.date,
  dateMissing: fixture.demoDate.value === null,
};

const minuteMs = 60_000;

type ClockDependencies = {
  wallTime: () => number;
  getAccount: (request?: Request) => Promise<ClockAccount>;
  realtime: (pharmacyId: string) => RealtimeClock | null;
  setOffset: (offsetMs: number) => Promise<void>;
  reset: () => Promise<void>;
};

function reply(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export function createClockHandlers(deps: ClockDependencies) {
  async function panel() {
    const account = await deps.getAccount();
    if (!account) return { kind: 'sign-in' } as const;
    if (account.role !== 'admin') return { kind: 'forbidden' } as const;
    if (!account.demo) return { kind: 'empty' } as const;
    return { kind: 'ready', demo: account.demo } as const;
  }

  return {
    panel,
    async GET(request?: Request) {
      const startedAt = deps.wallTime();
      try {
        const account = await deps.getAccount(request);
        // Global admins can operate the panel, but their app clock stays on real time.
        const demo = account?.role === 'admin' ? null : account?.demo;
        return reply({
          serverTimeMs: Math.round((startedAt + deps.wallTime()) / 2),
          offsetMs: demo?.offsetMs ?? 0,
          realtime: demo ? deps.realtime(demo.pharmacyId) : null,
        });
      } catch {
        return reply({ error: 'clock-unavailable' }, 503);
      }
    },
    async POST(request: Request) {
      if (request.headers.get('Origin') !== new URL(request.url).origin) {
        return reply({ error: 'forbidden' }, 403);
      }
      try {
        const context = await panel();
        if (context.kind === 'sign-in') return reply({ error: 'signed-out' }, 401);
        if (context.kind === 'empty') return reply({ error: 'demo-not-seeded' }, 409);
        if (context.kind !== 'ready') return reply({ error: 'forbidden' }, 403);
        const action = demoActionSchema.safeParse(await request.json().catch(() => null));
        if (!action.success) return reply({ error: 'invalid-action' }, 400);
        if (action.data.kind === 'reset') {
          await deps.reset();
          return reply({ offsetMs: 0 });
        }

        const { maghrib, nextFajr } = fastingWindow(fixture.city, demoDay.date);
        const slotMs = action.data.slot === 'iftar'
          ? Date.parse(maghrib)
          : Date.parse(nextFajr) - slots.suhoorFallbackMinutes.value * minuteMs;
        const targetMs = slotMs - action.data.minutes * minuteMs;
        const offsetMs = targetMs - deps.wallTime();
        if (!Number.isSafeInteger(offsetMs) || !Number.isFinite(new Date(targetMs).getTime())) {
          return reply({ error: 'invalid-action' }, 400);
        }
        await deps.setOffset(offsetMs);
        return reply({ offsetMs });
      } catch {
        return reply({ error: 'clock-unavailable' }, 503);
      }
    },
  };
}
