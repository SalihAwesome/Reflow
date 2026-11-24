import 'server-only';

import { createHash } from 'node:crypto';
import { z } from 'zod';
import { deleteUnkeptPhotos } from '../storage/box-photos';
import { readSupabaseAccessToken, requestSupabase, requestSupabaseAsService, supabaseConfiguration } from '../supabase/session';
import { approvalInput, caseResponse, editInput, queueResponse, startDraftInput, type ConsoleState, type ReviewResult, type StartDraftInput } from './model';
import { canApprove, checkedPlan, refreshedFastAnywaySafety, reviewChanges, reviewDetail, reviewedRedFlagDraft } from './plan';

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
  if (!response.ok) throw new Error('Could not read the review case');
  const raw: unknown = await response.json();
  const data = caseResponse.nullable().parse(raw);
  if (!data) return null;
  return { raw, data, revision: createHash('sha256').update(JSON.stringify(raw)).digest('hex') };
}

export async function loadConsole(caseId?: string): Promise<ConsoleState> {
  try {
    const token = await readSupabaseAccessToken();
    if (!token) return { kind: 'sign-in' };
    const queue = await reviewQueue(token);
    if (queue.kind !== 'ready') return queue;
    const selected = caseId ? await reviewCase(token, caseId) : null;
    return { ...queue, detail: selected ? reviewDetail(selected.data, selected.revision) : null };
  } catch {
    return { kind: 'unavailable' };
  }
}

async function authorizedCase(input: StartDraftInput & { versionId?: string }) {
  const token = await readSupabaseAccessToken();
  if (!token) return null;
  const queue = await reviewQueue(token);
  if (queue.kind !== 'ready' || queue.staff.id !== input.actor) return null;
  const selected = await reviewCase(token, input.caseId);
  if (!selected || selected.data.version?.id !== input.versionId || selected.revision !== input.revision) return null;
  return { ...selected, token, staff: queue.staff };
}

async function failed(response: Response): Promise<ReviewResult> {
  const error = dbError.safeParse(await response.json().catch(() => null));
  return { kind: error.success && error.data.code === '40001' ? 'changed' : response.status >= 500 ? 'unavailable' : 'blocked' };
}

export async function saveReview(input: unknown): Promise<ReviewResult> {
  const parsed = editInput.safeParse(input);
  if (!parsed.success) return { kind: 'blocked' };
  const edit = parsed.data;
  try {
    const context = await authorizedCase(edit);
    if (!context || context.data.version?.status !== 'draft') return { kind: 'changed' };
    const update = edit.kind === 'sign-fasting' ? { changes: {}, rule: null, medicine: null } : reviewChanges(context.data, edit);
    if (!update) return { kind: 'blocked' };
    const response = await requestSupabaseAsService(rpc + 'edit_console_plan_line', {
      version_id: edit.versionId, case_id: edit.caseId, console_actor: context.staff.id,
      line_id: edit.kind === 'sign-fasting' ? null : edit.lineId,
      changes: update.changes, checked_case: context.raw, draft_rule: update.rule, medicine_fields: update.medicine,
      additional_dose: edit.kind === 'schedule' && edit.schedule.additional === true,
      fast_anyway_safety: edit.kind === 'note' || edit.kind === 'send' ? null : refreshedFastAnywaySafety(context.data),
    });
    if (!response.ok) return await failed(response);
    const updated = await reviewCase(context.token, edit.caseId);
    if (updated) checkedPlan(updated.data);
    return { kind: 'saved' };
  } catch {
    return { kind: 'unavailable' };
  }
}

export async function startRedFlagDraft(input: unknown): Promise<ReviewResult> {
  const parsed = startDraftInput.safeParse(input);
  if (!parsed.success) return { kind: 'blocked' };
  try {
    const context = await authorizedCase(parsed.data);
    if (!context) return { kind: 'changed' };
    const review = reviewedRedFlagDraft(context.data);
    if (!review) return { kind: 'blocked' };
    const response = await requestSupabaseAsService(rpc + 'start_red_flag_draft', {
      case_id: parsed.data.caseId, console_actor: context.staff.id, checked_case: context.raw,
      draft: review.draft, draft_rules: review.rules,
    });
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
    if (!context) return { kind: 'changed' };
    if (context.data.version?.status === 'draft') {
      if (!canApprove(context.data, checkedPlan(context.data))) return { kind: 'blocked' };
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
