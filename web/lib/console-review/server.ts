import 'server-only';

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { deleteUnkeptPhotos } from '../storage/box-photos';
import { readSupabaseAccessToken, requestSupabase, requestSupabaseAsService, supabaseConfiguration } from '../supabase/session';
import { approvalInput, caseResponse, currentMedicines, editInput, queueResponse, startDraftInput, type ConsoleState, type EditInput, type ReviewResult, type StartDraftInput } from './model';
import { approvalBlockers, checkedPlan, identifiedMedicine, leftOutMedicines, refreshedFastAnywaySafety, reviewChanges, reviewDetail, reviewedRedFlagDraft, signable } from './plan';

const rpc = '/rest/v1/rpc/';
const dbError = z.object({ code: z.string() });

async function reviewQueue(token: string) {
  const response = await requestSupabase(rpc + 'console_review_queue', {}, token);
  if (response.status === 401) return { kind: 'sign-in' } as const;
  if (!response.ok) return { kind: 'unavailable' } as const;
  const data = queueResponse.nullable().parse(await response.json());
  return data ? { kind: 'ready', ...data } as const : { kind: 'forbidden' } as const;
}

async function reviewCase(token: string, caseId: string) {
  const response = await requestSupabase(rpc + 'console_review_case', { case_id: caseId }, token);
  // The queue read of the same request reports the expired session.
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Could not read the review case');
  const raw: unknown = await response.json();
  const data = caseResponse.nullable().parse(raw);
  if (!data) return null;
  return { raw, data, revision: createHash('sha256').update(JSON.stringify(raw)).digest('hex') };
}

async function medicinesNow(token: string, caseId: string) {
  const response = await requestSupabase(rpc + 'console_current_medicines', { case_id: caseId }, token);
  if (response.status === 401) return null;
  // Without this list the pharmacist could approve a plan that drops a medicine, so a failed read closes the case.
  if (!response.ok) throw new Error('Could not read the current medicines');
  return currentMedicines.nullable().parse(await response.json()) ?? [];
}

export async function loadConsole(caseId?: string): Promise<ConsoleState> {
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return { kind: 'sign-in' };
    const [queue, selected, current] = await Promise.all([
      reviewQueue(token), caseId ? reviewCase(token, caseId) : null, caseId ? medicinesNow(token, caseId) : null,
    ]);
    if (queue.kind !== 'ready') return queue;
    if (caseId && !current) return { kind: 'sign-in' };
    return { ...queue, detail: selected ? reviewDetail(selected.data, selected.revision, current ?? []) : null };
  } catch {
    return { kind: 'unavailable' };
  }
}

async function authorizedCase(input: StartDraftInput & { versionId?: string }) {
  const token = await readSupabaseAccessToken();
  if (!token) return { kind: 'signed-out' } as const;
  const [queue, selected] = await Promise.all([reviewQueue(token), reviewCase(token, input.caseId)]);
  if (queue.kind === 'unavailable') return queue;
  if (queue.kind !== 'ready' || queue.staff.id !== input.actor) return { kind: 'signed-out' } as const;
  if (!selected || selected.data.version?.id !== input.versionId || selected.revision !== input.revision) return { kind: 'changed' } as const;
  return { kind: 'ready', ...selected, token, staff: queue.staff } as const;
}

async function failed(response: Response): Promise<ReviewResult> {
  const error = dbError.safeParse(await response.json().catch(() => null));
  return { kind: error.success && error.data.code === '40001' ? 'changed' : response.status >= 500 ? 'unavailable' : 'blocked' };
}

type CheckedCase = Extract<Awaited<ReturnType<typeof authorizedCase>>, { kind: 'ready' }>;

function editRequest(edit: EditInput, context: CheckedCase): { path: string; body: object } | ReviewResult {
  const checked = { version_id: edit.versionId, case_id: edit.caseId, console_actor: context.staff.id, checked_case: context.raw };
  const safety = refreshedFastAnywaySafety(context.data);
  if (edit.kind === 'sign') {
    if (!signable(context.data, edit)) return { kind: 'blocked' };
    const recorded = context.data.medicines.find(({ id }) => context.data.version?.lines
      .some((line) => line.id === edit.lineIds[0] && line.medicine_id === id))?.strength;
    return { path: 'sign_console_plan_lines', body: {
      ...checked, line_ids: edit.lineIds, entered_strength: recorded ? null : edit.strength, fast_anyway_safety: safety,
    } };
  }
  if (edit.kind === 'identify') {
    const identified = identifiedMedicine(context.data, edit);
    return identified ? { path: 'resolve_console_medicine', body: {
      ...checked, target_medicine: edit.medicineId, product: identified.product, confirmation_evidence: edit.evidence,
      confirmation_note: edit.note, drafted_lines: identified.lines, draft_rules: identified.rules, fast_anyway_safety: identified.safety,
    } } : { kind: 'blocked' };
  }
  const signsFasting = edit.kind === 'sign-fasting';
  const update = signsFasting ? { changes: {}, rule: null, medicine: null, problems: [] } : reviewChanges(context.data, edit);
  if (!update) return { kind: 'blocked' };
  if (update.problems.length > 0) return { kind: 'blocked', reasons: update.problems };
  return { path: 'edit_console_plan_line', body: {
    ...checked, line_id: signsFasting ? null : edit.lineId, changes: update.changes, draft_rule: update.rule,
    medicine_fields: update.medicine, additional_dose: edit.kind === 'schedule' && edit.schedule.additional === true,
    fast_anyway_safety: edit.kind === 'note' || edit.kind === 'send' ? null : safety,
  } };
}

export async function saveReview(input: unknown): Promise<ReviewResult> {
  const parsed = editInput.safeParse(input);
  if (!parsed.success) return { kind: 'blocked' };
  try {
    const context = await authorizedCase(parsed.data);
    if (context.kind !== 'ready') return context;
    if (context.data.version?.status !== 'draft') return { kind: 'changed' };
    const request = editRequest(parsed.data, context);
    if (!('path' in request)) return request;
    const response = await requestSupabaseAsService(rpc + request.path, request.body);
    return response.ok ? { kind: 'saved' } : await failed(response);
  } catch {
    return { kind: 'unavailable' };
  }
}

export async function startRedFlagDraft(input: unknown): Promise<ReviewResult> {
  const parsed = startDraftInput.safeParse(input);
  if (!parsed.success) return { kind: 'blocked' };
  try {
    const context = await authorizedCase(parsed.data);
    if (context.kind !== 'ready') return context;
    const checked = { case_id: parsed.data.caseId, console_actor: context.staff.id, checked_case: context.raw };
    const version = context.data.version;
    const review = version ? null : reviewedRedFlagDraft(context.data);
    // Without a draft the database only records the review.
    const response = version
      ? await requestSupabaseAsService(rpc + 'review_draft_red_flags', { ...checked, version_id: version.id })
      : await requestSupabaseAsService(rpc + 'start_red_flag_draft', { ...checked, draft: review?.draft ?? null, draft_rules: review?.rules ?? null });
    return response.ok ? { kind: 'saved' } : await failed(response);
  } catch {
    return { kind: 'unavailable' };
  }
}

export async function commitApproval(input: unknown): Promise<ReviewResult> {
  const parsed = approvalInput.safeParse(input);
  if (!parsed.success) return { kind: 'blocked' };
  const approval = parsed.data;
  try {
    const context = await authorizedCase(approval);
    if (context.kind !== 'ready') return context;
    if (context.data.version?.status === 'draft') {
      const blockers = approvalBlockers(context.data, checkedPlan(context.data));
      if (blockers.length > 0) return { kind: 'blocked', reasons: [...new Set(blockers.map(({ code }) => code))] };
      // The revision covers this case only. The patient can accept another plan while the page is open.
      const current = await medicinesNow(context.token, approval.caseId);
      if (!current) return { kind: 'signed-out' };
      if (JSON.stringify(leftOutMedicines(context.data, current)) !== JSON.stringify(approval.leftOut)) return { kind: 'changed' };
      const response = await requestSupabaseAsService(rpc + 'approve_plan_version', {
        version_id: approval.versionId, pharmacist_name: context.staff.name, licence_number: context.staff.licence,
        console_actor: context.staff.id, case_id: approval.caseId, checked_case: context.raw,
      });
      if (!response.ok) return await failed(response);
    }
    try {
      await deleteUnkeptPhotos(approval.versionId);
      return { kind: 'approved' };
    } catch {
      return { kind: 'cleanup-pending' };
    }
  } catch {
    return { kind: 'unavailable' };
  }
}

export async function loadBoxPhoto(caseId: string, medicineId: string) {
  const token = await readSupabaseAccessToken();
  if (!token) return null;
  const selected = await reviewCase(token, caseId);
  const path = selected?.data.medicines.find(({ id }) => id === medicineId)?.photo_path;
  const parts = path?.split('/');
  if (!parts?.length || parts.some((part) => !part || part === '.' || part === '..')) return null;
  const key = parts.map(encodeURIComponent).join('/');
  const { endpoint, publicKey } = supabaseConfiguration();
  const response = await fetch(new URL('/storage/v1/object/authenticated/box-photos/' + key, endpoint), {
    headers: { apikey: publicKey, Authorization: 'Bearer ' + token },
    cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(8_000),
  });
  const contentType = response.headers.get('Content-Type')?.split(';')[0];
  return response.ok && contentType && ['image/jpeg', 'image/png', 'image/webp', 'image/avif'].includes(contentType)
    ? { body: response.body, contentType } : null;
}
