alter table public.plan_lines
  add column timing jsonb,
  add constraint plan_lines_timing_object_check check (timing is null or jsonb_typeof(timing) = 'object'),
  drop constraint plan_lines_check3,
  add constraint plan_lines_kind_check check (
    (kind = 'scheduled'
      and (
        (slot is not null and timing is null)
        or (slot is null and (timing ->> 'kind') is not distinct from 'fixed-clock')
        or (slot is not distinct from 'suhoor'::public.slot_id
          and (timing ->> 'kind') is not distinct from 'before-meal')
      )
      and dose_quantity is not null and dose_unit is not null
      and labels is not null and cardinality(labels) > 0
      and rule_id is not null and reason is null and frequency_source is not null)
    or (kind = 'unscheduled'
      and slot is null and timing is null and dose_quantity is null and dose_unit is null
      and labels is null and rule_id is null and coalesce(btrim(reason), '') <> '' and frequency_source is null)
    or (kind = 'waiting-for-prescriber'
      and slot is null and timing is null and dose_quantity is null and dose_unit is null
      and labels is not null and labels[1] is not distinct from 'prescriber'::public.label_id
      and rule_id is not null and reason is not distinct from 'rule-escalates-to-prescriber'
      and frequency_source is null)
    or (kind = 'waiting-for-pharmacist'
      and slot is null and dose_quantity is null and dose_unit is null and frequency_source is null
      and (timing is null or (timing ->> 'kind') is not distinct from 'fixed-clock')
      and labels is not null and cardinality(labels) > 0 and rule_id is not null
      and reason is not distinct from 'rule-leaves-timing-to-pharmacist')
  );

create or replace function public.edit_plan_line(version_id uuid, line_id uuid, changes jsonb) returns uuid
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
    'reason', 'warning_template_ids', 'frequency_source', 'timing', 'prescriber_name', 'sign_off', 'note'] <> '{}'::jsonb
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
    if after_edit.kind <> 'waiting-for-pharmacist' then
      after_edit.timing := null;
    end if;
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
    rule_version = after_edit.rule_version, reason = after_edit.reason, timing = after_edit.timing,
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

create or replace function public.approve_plan_version(version_id uuid, pharmacist_name text, licence_number text)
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
        or (rule.logic ->> 'pharmacistTiming' = 'fixed-clock'
          and (line.timing ->> 'kind') is distinct from 'fixed-clock')
        or (line.slot = 'suhoor' and line.timing is null and jsonb_path_exists(
          rule.logic,
          '$.slots[*] ? (@.timesPerDay == $frequency).doses[*] ? (@.slot == "suhoor" && exists (@.beforeMeal))',
          jsonb_build_object('frequency', medicine.times_per_day)
        ))
        or case line.timing ->> 'kind'
          when 'fixed-clock' then coalesce((line.timing ->> 'localTime') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$', true)
            or jsonb_typeof(line.timing -> 'timeZone') is distinct from 'string'
            or coalesce(btrim(line.timing ->> 'timeZone'), '') = ''
          when 'before-meal' then case
            when jsonb_typeof(line.timing -> 'minutes') = 'number' then
              (line.timing ->> 'minutes')::numeric <= 0 or mod((line.timing ->> 'minutes')::numeric, 1) <> 0
            else true
          end
          else false
        end
        or ((line.labels && array['adjust', 'prescriber', 'not-advised']::public.label_id[]
          or (rule.logic -> 'labels') ?| array['adjust', 'prescriber', 'not-advised']
          or line.frequency_source = 'patient-entered' or medicine.frequency_source = 'patient-entered'
          or line.timing is not null or rule.logic ? 'pharmacistTiming')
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
