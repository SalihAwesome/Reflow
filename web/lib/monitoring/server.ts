import 'server-only';

import { cache } from 'react';
import { createHash, randomUUID } from 'node:crypto';
import { sendNotification, WebPushError } from 'web-push';
import { z } from 'zod';
import { wallTime } from '../clock';
import { slotIdSchema, topics } from '../contracts';
import { firebaseAccount } from '../notifications/firebase';
import { pushServiceEndpoint, subscriptionSchema } from '../notifications/model';
import { deliverNotices } from '../notifications/notices';
import { configuredVapid, serviceRpc } from '../notifications/server';
import { patientPlanSchema } from '../patient-plan/model';
import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';
import { monitorPushContent, monitorMarkup } from './copy';
import { boardSchema, monitorTypeSchema, viewerSchema } from './model';
import { alertRouting, closedDoseWindows } from './policy';

const targetsSchema = z.array(z.object({
  patientId: z.uuid(), city: z.string(), offsetMs: z.int(), acceptedAt: z.iso.datetime({ offset: true }).nullable(), clockReason: z.string().nullable(),
  endedAt: z.iso.datetime({ offset: true }).nullable(),
  plan: patientPlanSchema,
}));
const jobsSchema = z.array(z.object({
  id: z.uuid(), recipient: z.uuid(), patientId: z.uuid().nullable(), patientName: z.string().nullable(), role: z.string(), summaryDay: z.iso.date().nullable(),
  eventCount: z.int().nullable(), type: monitorTypeSchema.nullable(), slot: slotIdSchema.nullable(),
  simulated: z.boolean(), subscription: subscriptionSchema.extend({ language: z.enum(['en', 'ar']) }).nullable(),
}));

export const readMonitorViewer = cache(async (token: string) => {
  const response = await requestSupabase('/rest/v1/rpc/monitor_viewer', {}, token);
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error('Monitor session could not load');
  return viewerSchema.nullable().parse(await response.json());
});

export async function loadMonitorViewer() {
  const token = await readSupabaseAccessToken();
  if (!token) return { kind: 'sign-in' } as const;
  try {
    const viewer = await readMonitorViewer(token);
    return viewer ? { kind: 'ready', viewer } as const : { kind: 'sign-in' } as const;
  } catch {
    return { kind: 'unavailable' } as const;
  }
}

export async function loadMonitorBoard() {
  const token = await readSupabaseAccessToken();
  if (!token) return { kind: 'sign-in' } as const;
  try {
    const viewer = await readMonitorViewer(token);
    if (!viewer) return { kind: 'sign-in' } as const;
    if (viewer.role !== 'pharmacist') return { kind: 'forbidden' } as const;
    const response = await requestSupabase('/rest/v1/rpc/monitor_board', {}, token);
    if (!response.ok) throw new Error('Monitoring board could not load');
    return { kind: 'ready', patients: boardSchema.parse(await response.json()) } as const;
  } catch {
    return { kind: 'unavailable' } as const;
  }
}

// Web push for alerts and summaries, next to the notices for the app and for chat. Each keeps going if the other fails.
export async function dispatchMonitoring() {
  const vapidDetails = configuredVapid();
  const results = await Promise.allSettled([
    vapidDetails ? deliverMonitorPushes(vapidDetails) : { sent: 0, failed: 0 },
    deliverNotices({ vapidDetails, firebase: firebaseAccount() }),
  ]);
  return results.reduce((total, result) => {
    const { sent, failed } = result.status === 'fulfilled' ? result.value : { sent: 0, failed: 1 };
    return { sent: total.sent + sent, failed: total.failed + failed };
  }, { sent: 0, failed: 0 });
}

async function deliverMonitorPushes(vapidDetails: NonNullable<ReturnType<typeof configuredVapid>>) {
  const attempt = randomUUID();
  const { ttlSeconds, urgency } = topics.notifications.delivery.value;
  const started = performance.now();
  let sent = 0;
  let failed = 0;
  while (performance.now() - started < 35_000) {
    const response = await serviceRpc('monitor_claim', { push_attempt: attempt });
    const jobs = jobsSchema.parse(await response.json());
    if (!jobs.length) break;
    // Each claim only contains staff jobs whose patient-circle delivery was attempted.
    const results = await Promise.allSettled(jobs.map(async (job) => {
      const { subscription } = job;
      let complete = true;
      const eligible = job.type ? alertRouting(job.type).immediate.includes(job.role) : Boolean(job.eventCount);
      if (subscription && eligible && pushServiceEndpoint(subscription.endpoint)) {
        const lang = subscription.language;
        const copy = monitorMarkup[lang];
        const content = job.type ? monitorPushContent({ type: job.type, slot: job.slot, role: job.role, patientName: job.patientName }, lang) : {
          title: copy.summary,
          next: copy.summaryBody + ' · ' + new Intl.NumberFormat(lang).format(job.eventCount ?? 0),
        };
        const payload = {
          title: job.simulated ? copy.simulated + ' · ' + content.title : content.title,
          body: content.next, tag: job.id, lang,
          // patientId is the service worker's signed-in account binding.
          patientId: job.recipient, subjectPatientId: job.patientId,
          path: job.role === 'pharmacist' ? '/console/monitor' : '/alerts',
        };
        try {
          await sendNotification(subscription, JSON.stringify(payload), {
            TTL: ttlSeconds, urgency, vapidDetails, timeout: 3_000,
            topic: createHash('sha256').update(job.id).digest('base64url').slice(0, 32),
          });
          sent += 1;
        } catch (error) {
          complete = error instanceof WebPushError && (error.statusCode === 404 || error.statusCode === 410);
        }
      }
      await serviceRpc('monitor_finish', { job_id: job.id, push_attempt: attempt, complete });
      return complete;
    }));
    failed += results.filter((result) => result.status === 'rejected' || !result.value).length;
  }
  return { sent, failed };
}

export async function recordClosedMonitorWindows() {
  let after: string | null = null;
  let recorded = 0;
  let failures = 0;
  const started = performance.now();
  for (;;) {
    const response = await serviceRpc('monitor_targets', { after_patient: after });
    const targets = targetsSchema.parse(await response.json());
    if (!targets.length) return { recorded, failures };
    for (const target of targets) {
      try {
        if (!target.acceptedAt || target.clockReason) {
          failures += 1;
          continue;
        }
        const current = wallTime() + target.offsetMs;
        const accepted = Date.parse(target.acceptedAt);
        const ended = target.endedAt ? Date.parse(target.endedAt) : current;
        const closed = await closedDoseWindows(target.city, target.plan, accepted, current, ended);
        for (const due of closed) {
          const result = await serviceRpc('monitor_closed_dose', {
            plan_version: target.plan.id, dose: due.id, slot: due.slot, closed_at: due.closedAt,
          });
          if (await result.json() === true) recorded += 1;
        }
      } catch {
        failures += 1;
      }
    }
    after = targets[targets.length - 1].patientId;
    if (performance.now() - started > 40_000) return { recorded, failures: failures + 1 };
  }
}
