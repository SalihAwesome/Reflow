create function reflow_private.lock_pharmacist_draft(target_version uuid) returns public.plan_versions
language plpgsql security definer set search_path = ''
as $$
declare
  draft public.plan_versions;
begin
  select version.* into draft
  from public.plan_versions as version
  join public.plans as plan on plan.id = version.plan_id
  join public.patients as patient on patient.id = plan.patient_id
  join public.app_users as actor on actor.id = auth.uid()
  where version.id = target_version and actor.role = 'pharmacist' and actor.pharmacy_id = patient.pharmacy_id
  for update of version for share of patient, actor;

  if not found then
    raise exception 'Plan version is not available' using errcode = '42501';
  end if;
  if draft.status <> 'draft' then
    raise exception 'Plan version is no longer a draft' using errcode = '55000';
  end if;
  return draft;
end;
$$;
revoke execute on function reflow_private.lock_pharmacist_draft(uuid) from public;

create function public.view_plan(version_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  viewed_version public.plan_versions;
begin
  select version.* into viewed_version
  from public.plan_versions as version
  join public.plans as plan on plan.id = version.plan_id
  join public.patients as patient on patient.id = plan.patient_id
  join public.app_users as actor on actor.id = auth.uid()
  where version.id = version_id
    and (actor.role = 'admin' or (actor.role = 'pharmacist' and actor.pharmacy_id = patient.pharmacy_id))
  for share of version, patient, actor;

  if not found then
    raise exception 'Plan version is not available' using errcode = '42501';
  end if;

  insert into public.audit_log (actor_id, plan_id, plan_version_id, table_name, row_id, action)
  values (auth.uid(), viewed_version.plan_id, viewed_version.id, 'plan_versions', viewed_version.id, 'view_plan');

  return to_jsonb(viewed_version) || jsonb_build_object(
    'patient_id', (select patient_id from public.plans where id = viewed_version.plan_id),
    'lines', coalesce((select jsonb_agg(to_jsonb(line) order by line.id)
      from public.plan_lines as line where line.plan_version_id = viewed_version.id), '[]'::jsonb),
    'edits', coalesce((select jsonb_agg(to_jsonb(edit) order by edit.edited_at, edit.id)
      from public.plan_edits as edit where edit.plan_version_id = viewed_version.id), '[]'::jsonb)
  );
end;
$$;

create function public.edit_plan_line(version_id uuid, line_id uuid, changes jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  editor public.app_users;
  before_edit public.plan_lines;
  after_edit public.plan_lines;
  edited_at timestamptz := clock_timestamp();
  fields jsonb;
begin
  perform reflow_private.lock_pharmacist_draft(version_id);
  select * into before_edit from public.plan_lines as line
  where line.id = line_id and line.plan_version_id = version_id for update;
  if not found then
    raise exception 'Plan line is not available' using errcode = '42501';
  end if;

  if changes is null or jsonb_typeof(changes) <> 'object' or changes = '{}'::jsonb then
    raise exception 'Expected a plan line edit' using errcode = '22023';
  end if;
  if changes - array['kind', 'slot', 'dose_quantity', 'dose_unit', 'labels', 'rule_id', 'rule_version',
    'reason', 'warning_template_ids', 'frequency_source', 'prescriber_name', 'sign_off', 'note'] <> '{}'::jsonb
    or (changes ? 'prescriber_name' and jsonb_typeof(changes -> 'prescriber_name') not in ('string', 'null'))
    or (changes ? 'sign_off' and changes -> 'sign_off' is distinct from 'true'::jsonb)
    or (changes ? 'note' and jsonb_typeof(changes -> 'note') <> 'string') then
    raise exception 'Invalid plan line edit fields' using errcode = '22023';
  end if;

  select * into strict editor from public.app_users where id = auth.uid();
  fields := changes - array['prescriber_name', 'sign_off', 'note'];
  after_edit := jsonb_populate_record(before_edit, fields);
  if after_edit.kind = 'scheduled' then
    after_edit.reason := null;
  else
    after_edit.slot := null;
    after_edit.dose_quantity := null;
    after_edit.dose_unit := null;
    after_edit.frequency_source := null;
    after_edit.signed_by := null;
    after_edit.signed_by_name := null;
    after_edit.signed_at := null;
  end if;

  if changes ? 'prescriber_name' or after_edit.kind <> 'scheduled'
      or after_edit.rule_id is distinct from before_edit.rule_id
      or after_edit.rule_version is distinct from before_edit.rule_version then
    after_edit.prescriber_name := nullif(btrim(changes ->> 'prescriber_name'), '');
    after_edit.prescriber_recorded_by := null;
    after_edit.prescriber_recorded_by_name := null;
    after_edit.prescriber_recorded_at := null;
    if after_edit.prescriber_name is not null then
      after_edit.prescriber_recorded_by := editor.id;
      after_edit.prescriber_recorded_by_name := editor.display_name;
      after_edit.prescriber_recorded_at := edited_at;
    end if;
  end if;

  if after_edit.kind = 'scheduled' then
    if changes ? 'sign_off' or (changes ? 'prescriber_name' and after_edit.prescriber_name is not null) then
      after_edit.signed_by := editor.id;
      after_edit.signed_by_name := editor.display_name;
      after_edit.signed_at := edited_at;
    elsif fields <> '{}'::jsonb or changes ? 'prescriber_name' then
      after_edit.signed_by := null;
      after_edit.signed_by_name := null;
      after_edit.signed_at := null;
    end if;
  end if;

  if after_edit.kind = 'scheduled' and after_edit.prescriber_name is null and (
    before_edit.requires_prescriber or after_edit.labels @> array['prescriber'::public.label_id]
    or exists (select from public.rules as rule
      where rule.id = after_edit.rule_id and rule.version = after_edit.rule_version
        and (rule.logic -> 'labels') ? 'prescriber')
  ) then
    raise exception 'Record the prescriber decision before scheduling this line' using errcode = '55000';
  end if;

  update public.plan_lines set
    kind = after_edit.kind, slot = after_edit.slot, dose_quantity = after_edit.dose_quantity,
    dose_unit = after_edit.dose_unit, labels = after_edit.labels, rule_id = after_edit.rule_id,
    rule_version = after_edit.rule_version, reason = after_edit.reason,
    warning_template_ids = after_edit.warning_template_ids, frequency_source = after_edit.frequency_source,
    signed_by = after_edit.signed_by, signed_by_name = after_edit.signed_by_name, signed_at = after_edit.signed_at,
    prescriber_name = after_edit.prescriber_name, prescriber_recorded_by = after_edit.prescriber_recorded_by,
    prescriber_recorded_by_name = after_edit.prescriber_recorded_by_name, prescriber_recorded_at = after_edit.prescriber_recorded_at
  where id = before_edit.id returning * into after_edit;

  insert into public.plan_edits (plan_version_id, plan_line_id, pharmacist_id, previous_value, new_value, note)
  values (version_id, line_id, editor.id, to_jsonb(before_edit), to_jsonb(after_edit), changes ->> 'note');
  return after_edit.id;
end;
$$;

create function public.sign_fasting_advice(version_id uuid) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  draft public.plan_versions;
  signer public.app_users;
begin
  draft := reflow_private.lock_pharmacist_draft(version_id);
  if draft.fasting ->> 'kind' is distinct from 'not-advised' then
    raise exception 'Only not-advised fasting advice can be signed' using errcode = '55000';
  end if;
  select * into strict signer from public.app_users where id = auth.uid();

  update public.plan_versions
  set fasting = jsonb_set(draft.fasting, '{signOff}', jsonb_build_object(
    'pharmacistId', signer.id,
    'pharmacistName', signer.display_name,
    'signedAt', to_char(clock_timestamp() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  ))
  where id = draft.id;
  return draft.id;
end;
$$;

create function public.approve_plan_version(version_id uuid, pharmacist_name text, licence_number text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  draft public.plan_versions;
  approver public.app_users;
  is_fake boolean;
begin
  -- Lock the same plan row as acceptance before locking the draft version.
  perform 1
  from public.plan_versions as version
  join public.plans as plan on plan.id = version.plan_id
  join public.patients as patient on patient.id = plan.patient_id
  where version.id = version_id and reflow_private.at_pharmacy(patient.pharmacy_id)
  for no key update of plan;
  if not found then
    raise exception 'Plan version is not available' using errcode = '42501';
  end if;

  draft := reflow_private.lock_pharmacist_draft(version_id);
  select * into strict approver from public.app_users where id = auth.uid();
  if btrim(pharmacist_name) is distinct from approver.display_name
    or btrim(licence_number) is distinct from approver.licence_number then
    raise exception 'Approval details do not match the pharmacist account' using errcode = '42501';
  end if;

  select patient.fake into strict is_fake
  from public.plans as plan join public.patients as patient on patient.id = plan.patient_id
  where plan.id = draft.plan_id;

  if (draft.fasting ->> 'kind' = 'not-advised'
      and jsonb_typeof(draft.fasting -> 'signOff') is distinct from 'object')
    or not exists (select from public.plan_lines as line where line.plan_version_id = draft.id)
    or exists (
      select from public.plan_lines as line
      join public.medicines as medicine on medicine.id = line.medicine_id
      left join public.rules as rule on rule.id = line.rule_id and rule.version = line.rule_version
      where line.plan_version_id = draft.id and (
        line.kind <> 'scheduled'
        or medicine.product_id is null or medicine.strength is null or medicine.times_per_day is null
        or medicine.product_id is distinct from (
          select confirmation.product_id from public.medicine_confirmations as confirmation
          where confirmation.medicine_id = medicine.id and confirmation.patient_id = medicine.patient_id
          order by confirmation.recorded_at desc, confirmation.id desc limit 1
        )
        or (rule.reviewer is null and not is_fake)
        or ((line.requires_prescriber or (rule.logic -> 'labels') ? 'prescriber')
          and line.prescriber_name is null)
        or ((line.labels && array['adjust', 'prescriber', 'not-advised']::public.label_id[]
          or (rule.logic -> 'labels') ?| array['adjust', 'prescriber', 'not-advised']
          or line.frequency_source = 'patient-entered' or medicine.frequency_source = 'patient-entered')
          and line.signed_by is null)
      )
    ) then
    raise exception 'Plan version has unresolved lines' using errcode = '55000';
  end if;

  update public.plan_versions set status = 'approved',
    approved_by = approver.id, approving_pharmacy_id = approver.pharmacy_id,
    pharmacist_name = approver.display_name, licence_number = approver.licence_number,
    approved_at = clock_timestamp()
  where id = draft.id;
  return draft.id;
end;
$$;

create function public.accept_plan_version(version_id uuid) returns public.plan_versions
language plpgsql security definer set search_path = ''
as $$
declare
  target_plan uuid;
  patient_pharmacy uuid;
  accepted public.plan_versions;
  activated_at timestamptz;
begin
  -- Serialize approvals and acceptances of sibling versions on the plan row.
  select plan.id, patient.pharmacy_id into target_plan, patient_pharmacy
  from public.plan_versions as version
  join public.plans as plan on plan.id = version.plan_id
  join public.patients as patient on patient.id = plan.patient_id
  join public.app_users as actor on actor.id = patient.id and actor.role = 'patient'
  where version.id = version_id and patient.id = auth.uid() and patient.pharmacy_id is not null
  for no key update of plan for share of patient, actor;

  if not found then
    raise exception 'Plan version is not available' using errcode = '42501';
  end if;
  select * into strict accepted from public.plan_versions where id = version_id and plan_id = target_plan for update;
  if accepted.status = 'active' and accepted.approving_pharmacy_id = patient_pharmacy then
    return accepted;
  end if;
  if accepted.status <> 'approved' or accepted.approving_pharmacy_id is distinct from patient_pharmacy
    or exists (select from public.plan_versions as newer
      where newer.plan_id = target_plan and newer.version > accepted.version
        and newer.status in ('approved', 'active')) then
    raise exception 'Plan version is not available for acceptance' using errcode = '55000';
  end if;

  activated_at := clock_timestamp();
  update public.plan_versions set status = 'ended', ended_at = activated_at
  where plan_id = target_plan and status = 'active';
  update public.plan_versions set status = 'active', accepted_at = activated_at
  where id = accepted.id returning * into accepted;
  return accepted;
end;
$$;

revoke execute on function public.view_plan(uuid), public.edit_plan_line(uuid, uuid, jsonb),
  public.sign_fasting_advice(uuid), public.approve_plan_version(uuid, text, text), public.accept_plan_version(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.view_plan(uuid), public.edit_plan_line(uuid, uuid, jsonb),
  public.sign_fasting_advice(uuid), public.approve_plan_version(uuid, text, text), public.accept_plan_version(uuid) to authenticated;
