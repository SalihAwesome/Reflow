import { z } from 'zod';
import { now, wallTime } from '../clock';
import type { DailyDose, PlannedDose } from '../daily-use/history';
import { doseLogSchema, doseUpdateSchema, type DoseLogEntry, type DoseSend, type DoseUpdate } from '../daily-use/occurrence';
import { notificationClientSchema, type NotificationPlan } from '../notifications/model';
import { languages, type ShellLanguage } from '../shell/routes';
import { askWorker } from '../shell/worker';

// The service worker (public/sw.js) stores and sends everything here. A page only asks it.
const savedPlanSchema = z.object({
  plan: notificationClientSchema.shape.plan, lang: z.enum(languages), savedAt: z.iso.datetime(), logs: doseLogSchema,
  logsAt: z.iso.datetime().nullable(),
});
export type SavedPlan = z.infer<typeof savedPlanSchema>;

const unsentDoseSchema = doseUpdateSchema.extend({
  id: z.string(), patientId: z.uuid(),
  // tappedAt is on the phone's own clock and says how long ago the dose was taken or skipped, which is before the tap when
  // the patient named an earlier time. recordedAt is the corrected time that the patient sees.
  tappedAt: z.number(), recordedAt: z.iso.datetime(),
  refused: z.literal(true).optional(),
  // When an answer that was undone is given again, the worker keeps the time of the undo here.
  clearedAt: z.number().optional(),
});
export type UnsentDose = z.infer<typeof unsentDoseSchema>;

async function ask(message: object, limitMs?: number) {
  if (!('serviceWorker' in navigator)) return false;
  const worker = (await navigator.serviceWorker.getRegistration())?.active;
  return worker ? askWorker(worker, message, limitMs) : false;
}

let screensSaved = false;

export async function savePlan(plan: NotificationPlan, lang: ShellLanguage, logs: readonly DoseLogEntry[] | undefined, signal: AbortSignal) {
  if (!('serviceWorker' in navigator)) return;
  const replaced = new Promise((resolve) => {
    navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true, signal });
  });
  await navigator.serviceWorker.ready;
  const save = () => ask({ kind: 'save-plan', plan, lang, logs, savedAt: now().toISOString() }, 10_000);
  let saved = await Promise.race([save(), replaced]);
  if (saved !== true) {
    // After an update, the first page can still reach the worker of the last release, which does not know this message.
    await replaced;
    saved = await save();
  }
  // The files of "next dev" keep their names when they change, so only a production build can be saved.
  if (saved !== true || screensSaved || process.env.NODE_ENV !== 'production') return;
  screensSaved = await ask({ kind: 'save-screens' }, 60_000) === true;
}

export async function readSavedPlan(): Promise<SavedPlan | null> {
  const saved = savedPlanSchema.safeParse(await ask({ kind: 'read-plan' }, 5_000));
  return saved.success ? saved.data : null;
}

// For signing out, and for signing in, which can bring another person to this phone.
export function forgetSavedPlan() {
  return ask({ kind: 'forget-plan' }).catch(() => undefined);
}

export async function readUnsentDoses(patientId: string): Promise<UnsentDose[]> {
  const doses = z.array(unsentDoseSchema).safeParse(await ask({ kind: 'read-doses' }));
  return doses.success ? doses.data.filter((dose) => dose.patientId === patientId) : [];
}

export const sendUnsentDoses = () => ask({ kind: 'send-doses' }, 10_000);
export const forgetUnsentDose = (id: string) => ask({ kind: 'forget-dose', id });
export const forgetUnsentDoses = () => ask({ kind: 'forget-doses' });

export type DoseOutcome = 'saved' | 'waiting' | 'refused' | 'signed-out' | 'failed';
const answers: Record<number, DoseOutcome> = { 204: 'saved', 400: 'refused', 401: 'signed-out', 403: 'signed-out', 409: 'refused' };

// "at" is the time the patient named, on the corrected clock. Without it the time is now.
export async function recordDose(patientId: string, dose: PlannedDose, status: DoseUpdate['status'], at?: number): Promise<DoseOutcome> {
  const update = { patientId, versionId: dose.versionId, lineId: dose.lineId, scheduledAt: dose.scheduledAt, status };
  const current = now().getTime();
  const taken = at ?? current;
  const earlierMs = Math.max(0, Math.round(current - taken));
  const entry: UnsentDose = {
    ...update, id: dose.id, tappedAt: wallTime() - earlierMs, recordedAt: new Date(taken).toISOString(),
  };
  const outcome = z.enum(['saved', 'waiting', 'refused', 'signed-out'])
    .safeParse(await ask({ kind: 'record-dose', dose: entry }, 9_000));
  if (outcome.success) return outcome.data;
  // This browser has no working service worker, so nothing can keep the dose. It is saved now or not at all.
  try {
    const { status: answer } = await fetch('/api/daily-doses', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(9_000),
      body: JSON.stringify({ ...update, agoMs: earlierMs } satisfies DoseSend),
    });
    return answers[answer] ?? 'failed';
  } catch {
    return 'failed';
  }
}

// What the patient recorded is what they see, also before the server has it.
export function withUnsent(doses: readonly DailyDose[], unsent: readonly UnsentDose[]) {
  const byId = new Map(unsent.filter(({ refused }) => !refused).map((dose) => [dose.id, dose]));
  return doses.map((dose) => {
    const entry = byId.get(dose.id);
    if (!entry) return { ...dose, waiting: false };
    if (entry.status === 'cleared') return { ...dose, log: undefined, waiting: false };
    return { ...dose, waiting: true, log: {
      dose_id: dose.id, status: entry.status, taken_at: entry.status === 'taken' ? entry.recordedAt : null,
    } satisfies DoseLogEntry };
  });
}
