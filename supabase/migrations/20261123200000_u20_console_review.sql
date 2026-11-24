create table reflow_private.red_flag_reviews (
  assessment_id uuid primary key references public.risk_assessments (id) on delete cascade,
  pharmacist_id uuid not null references public.app_users (id) on delete restrict,
  pharmacist_name text not null,
  licence_number text not null,
  reviewed_at timestamptz not null default clock_timestamp(),
  red_flags jsonb not null check (jsonb_typeof(red_flags) = 'array' and red_flags <> '[]'::jsonb)
);
alter table reflow_private.red_flag_reviews enable row level security;
revoke all on reflow_private.red_flag_reviews from public, anon, authenticated, service_role;

create function public.console_review_queue() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'staff', jsonb_build_object('id', actor.id, 'name', actor.display_name, 'licence', actor.licence_number),
    'queue', coalesce((
      select jsonb_agg(item.data order by item.flagged desc, item.priority desc,
        item.unconfirmed desc, item.score desc nulls last, item.assessed_at, item.id)
      from (
        select assessment.id, assessment.score, assessment.assessed_at,
          marks.flagged, marks.unconfirmed,
          case when marks.flagged or marks.unconfirmed or assessment.category in ('incomplete', 'high') then 3
            when assessment.category = 'moderate' then 2 else 1 end as priority,
          jsonb_build_object('id', assessment.id, 'name', account.display_name, 'fake', patient.fake,
            'category', assessment.category, 'score', assessment.score,
            'redFlags', assessment.case_intake -> 'redFlags', 'unconfirmed', marks.unconfirmed,
            'status', coalesce(version.status::text, 'review')) as data
        from public.risk_assessments as assessment
        join public.patients as patient on patient.id = assessment.patient_id and patient.pharmacy_id = actor.pharmacy_id
        join public.app_users as account on account.id = patient.id
        left join public.plan_versions as version on version.id = assessment.plan_version_id
        left join reflow_private.patient_case_medicine_details as details on details.assessment_id = assessment.id
        cross join lateral (
          select assessment.case_intake -> 'redFlags' <> '[]'::jsonb as flagged, exists (
            select from public.medicines as medicine
            where medicine.patient_id = patient.id and (exists (
              select from public.plan_lines as line where line.plan_version_id = version.id and line.medicine_id = medicine.id
            ) or exists (
              select from jsonb_array_elements(details.selections) as entry(value) where entry.value ->> 'id' = medicine.id::text
            )) and (medicine.product_id is null or medicine.strength is null or medicine.times_per_day is null
              or medicine.product_id is distinct from (
                select confirmation.product_id from public.medicine_confirmations as confirmation
                where confirmation.medicine_id = medicine.id and confirmation.patient_id = patient.id
                order by confirmation.recorded_at desc, confirmation.id desc limit 1
              ))
          ) as unconfirmed
        ) as marks
        where assessment.case_intake is not null and (version.status is null or version.status = 'draft' or exists (
          select from reflow_private.box_photo_deletions as deletion where deletion.plan_version_id = version.id
        ))
      ) as item
    ), '[]'::jsonb)
  )
  from public.app_users as actor where actor.id = auth.uid() and actor.role = 'pharmacist';
$$;

create function public.console_review_case(case_id uuid) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  assessment public.risk_assessments;
  patient public.patients;
  original_selections jsonb;
  version_data jsonb;
begin
  select entry.* into assessment
  from public.risk_assessments as entry
  join public.patients as profile on profile.id = entry.patient_id
  where entry.id = case_id and entry.case_intake is not null and reflow_private.at_pharmacy(profile.pharmacy_id);
  if not found then return null; end if;

  select * into strict patient from public.patients where id = assessment.patient_id;
  select selections into original_selections from reflow_private.patient_case_medicine_details where assessment_id = case_id;
  if assessment.plan_version_id is not null then version_data := public.view_plan(assessment.plan_version_id); end if;

  return jsonb_build_object(
    'id', assessment.id, 'patientId', patient.id, 'patientName',
      (select display_name from public.app_users where id = patient.id),
    'fake', patient.fake, 'city', patient.city, 'category', assessment.category, 'score', assessment.score,
    'riskReason', assessment.reason, 'intake', assessment.case_intake, 'version', version_data,
    'redFlagReview', (select jsonb_build_object('pharmacistName', review.pharmacist_name,
        'licence', review.licence_number, 'reviewedAt', review.reviewed_at)
      from reflow_private.red_flag_reviews as review
      where review.assessment_id = assessment.id and review.red_flags = assessment.case_intake -> 'redFlags'),
    'newerUnreviewedCase', (select newer.id from public.risk_assessments as newer
      where newer.patient_id = patient.id and newer.assessed_at > assessment.assessed_at
        and newer.case_intake -> 'redFlags' <> '[]'::jsonb
        and not exists (select from reflow_private.red_flag_reviews as review
          where review.assessment_id = newer.id and review.red_flags = newer.case_intake -> 'redFlags')
      order by newer.assessed_at desc, newer.id desc limit 1),
    'photoCleanup', exists (select from reflow_private.box_photo_deletions as deletion
      where deletion.plan_version_id = assessment.plan_version_id),
    'factors', coalesce((
      select jsonb_agg(jsonb_build_object('id', factor_id, 'points', points) order by factor_id)
      from public.risk_factors where assessment_id = case_id
    ), '[]'::jsonb),
    'selections', coalesce(original_selections, '[]'::jsonb),
    'medicines', coalesce((
      select jsonb_agg(to_jsonb(medicine) || jsonb_build_object('confirmation', (
        select to_jsonb(confirmation) from public.medicine_confirmations as confirmation
        where confirmation.medicine_id = medicine.id and confirmation.patient_id = patient.id
        order by confirmation.recorded_at desc, confirmation.id desc limit 1
      )) order by medicine.id)
      from public.medicines as medicine where medicine.patient_id = patient.id and (
        exists (select from jsonb_array_elements(version_data -> 'lines') as line(value) where line.value ->> 'medicine_id' = medicine.id::text)
        or exists (select from jsonb_array_elements(original_selections) as entry(value) where entry.value ->> 'id' = medicine.id::text)
      )
    ), '[]'::jsonb)
  );
end;
$$;

create function public.start_red_flag_draft(case_id uuid, console_actor uuid, checked_case jsonb,
  draft jsonb, draft_rules jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  actor public.app_users;
  assessment public.risk_assessments;
  current_case jsonb;
  patient_plan uuid;
  next_version integer;
  draft_id uuid;
begin
  perform set_config('request.jwt.claim.sub', console_actor::text, true);
  select * into actor from public.app_users where id = console_actor and role = 'pharmacist';
  select entry.* into assessment from public.risk_assessments as entry
  join public.patients as patient on patient.id = entry.patient_id and patient.pharmacy_id = actor.pharmacy_id
  where entry.id = case_id for update of patient, entry;
  if not found then raise exception 'Case is not available' using errcode = '42501'; end if;

  perform from public.medicines as medicine
  join reflow_private.patient_case_medicine_details as details on details.assessment_id = case_id
  where medicine.patient_id = assessment.patient_id and exists (
    select from jsonb_array_elements(details.selections) as selection(value) where selection.value ->> 'id' = medicine.id::text
  ) order by medicine.id for update of medicine;
  current_case := public.console_review_case(case_id);
  if current_case is null or current_case is distinct from checked_case then
    raise exception 'Refresh this case before starting its draft' using errcode = '40001';
  end if;
  if assessment.plan_version_id is not null or current_case -> 'redFlagReview' <> 'null'::jsonb
    or jsonb_typeof(assessment.case_intake -> 'redFlags') is distinct from 'array'
    or assessment.case_intake -> 'redFlags' = '[]'::jsonb
    or draft ->> 'status' is distinct from 'draft' or draft -> 'fake' is distinct from current_case -> 'fake'
    or draft #>> '{fasting,kind}' is distinct from 'not-advised'
    or draft #>> '{fasting,risk}' is distinct from assessment.category::text
    or draft #> '{fasting,fastAnyway}' is distinct from 'null'::jsonb
    or draft #> '{fasting,signOff}' is distinct from 'null'::jsonb then
    raise exception 'A red-flag case needs an unsigned draft without a fast-anyway choice' using errcode = '55000';
  end if;

  insert into reflow_private.red_flag_reviews (assessment_id, pharmacist_id, pharmacist_name, licence_number, red_flags)
  values (case_id, actor.id, actor.display_name, actor.licence_number, assessment.case_intake -> 'redFlags');

  select id into patient_plan from public.plans where patient_id = assessment.patient_id
  order by created_at desc, id desc limit 1 for no key update;
  if patient_plan is null then
    insert into public.plans (patient_id) values (assessment.patient_id) returning id into patient_plan;
  end if;
  select coalesce(max(version), 0) + 1 into next_version from public.plan_versions where plan_id = patient_plan;
  insert into public.plan_versions (plan_id, version, fasting)
  values (patient_plan, next_version, draft -> 'fasting') returning id into draft_id;

  insert into public.rules (id, version, drug_class, logic, source, status, reason)
  select rule ->> 'id', rule ->> 'version', rule ->> 'drugClass', rule, rule ->> 'source', 'clinical-draft', rule ->> 'reason'
  from jsonb_array_elements(draft_rules) as entry(rule) where rule ->> 'reviewer' is null
  on conflict (id, version) do nothing;
  insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, slot, timing, dose_quantity,
    dose_unit, labels, rule_id, rule_version, reason, warning_template_ids, frequency_source, requires_prescriber)
  select assessment.patient_id, draft_id, line."medicineId", line.kind, line.slot, line.timing,
    (line.dose ->> 'quantity')::numeric, line.dose ->> 'unit', line.labels,
    line.rule ->> 'ruleId', line.rule ->> 'ruleVersion', line.reason,
    coalesce(line.warnings, '{}'), line."frequencySource", coalesce('prescriber' = any(line.labels), false)
  from jsonb_to_recordset(draft -> 'lines') as line("medicineId" uuid, kind public.line_kind, slot public.slot_id,
    timing jsonb, dose jsonb, labels public.label_id[], rule jsonb, reason text, warnings text[],
    "frequencySource" public.frequency_source);
  update public.risk_assessments set plan_version_id = draft_id where id = case_id;
  return draft_id;
end;
$$;

-- Photo reads use the user's Storage request and the same pharmacy boundary as the console.
create function reflow_private.can_review_box_photo(object_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.medicines as medicine join public.patients as patient on patient.id = medicine.patient_id
    where medicine.photo_path = object_name and reflow_private.at_pharmacy(patient.pharmacy_id)
  );
$$;
create policy box_photo_pharmacist_read on storage.objects for select to authenticated
using (bucket_id = 'box-photos' and reflow_private.can_review_box_photo(name));

create function reflow_private.lock_review_medicines(version_id uuid) returns void
language plpgsql set search_path = ''
as $$
begin
  perform from public.plan_lines as line join public.medicines as medicine on medicine.id = line.medicine_id
  where line.plan_version_id = version_id order by medicine.id for update of medicine;
end;
$$;

create function public.edit_console_plan_line(version_id uuid, line_id uuid, changes jsonb,
  console_actor uuid, case_id uuid, checked_case jsonb, draft_rule jsonb, medicine_fields jsonb,
  additional_dose boolean, fast_anyway_safety jsonb default null) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  current_case jsonb;
  before_fields jsonb;
  after_fields jsonb;
  target_line uuid := line_id;
begin
  perform set_config('request.jwt.claim.sub', console_actor::text, true);
  perform reflow_private.lock_pharmacist_draft(version_id);
  perform reflow_private.lock_review_medicines(version_id);
  perform from public.risk_assessments where id = case_id and plan_version_id = version_id for update;
  current_case := public.console_review_case(case_id);
  if current_case #>> '{version,id}' is distinct from version_id::text
    or current_case is distinct from checked_case then
    raise exception 'Refresh this case before editing' using errcode = '40001';
  end if;
  if fast_anyway_safety is not null then
    update public.plan_versions as version
    set fasting = jsonb_set(version.fasting, '{fastAnyway}', fast_anyway_safety)
    where version.id = version_id and version.fasting ->> 'kind' = 'not-advised'
      and current_case #> '{intake,redFlags}' = '[]'::jsonb
      and current_case #> '{intake,fastAnyway}' = 'true'::jsonb;
  end if;
  if line_id is null then return public.sign_fasting_advice(version_id); end if;
  if medicine_fields is not null then
    select jsonb_build_object('strength', medicine.strength, 'frequency', medicine.times_per_day) into before_fields
    from public.plan_lines as line join public.medicines as medicine on medicine.id = line.medicine_id
    where line.id = line_id and line.plan_version_id = version_id;
    update public.medicines as medicine
    set strength = coalesce(medicine.strength, medicine_fields ->> 'strength'),
      times_per_day = coalesce(medicine.times_per_day, (medicine_fields ->> 'frequency')::integer),
      frequency_source = coalesce(medicine.frequency_source, 'pharmacist-confirmed')
    from public.plan_lines as line
    where line.id = line_id and line.plan_version_id = version_id and line.medicine_id = medicine.id
      and medicine.product_id = (
        select confirmation.product_id from public.medicine_confirmations as confirmation
        where confirmation.medicine_id = medicine.id and confirmation.patient_id = medicine.patient_id
        order by confirmation.recorded_at desc, confirmation.id desc limit 1
      ) returning jsonb_build_object('strength', medicine.strength, 'frequency', medicine.times_per_day) into after_fields;
    if not found then raise exception 'A recorded medicine confirmation is required' using errcode = '55000'; end if;
  end if;
  if draft_rule is not null then
    insert into public.rules (id, version, drug_class, logic, source, status, reason)
    values (draft_rule ->> 'id', draft_rule ->> 'version', draft_rule ->> 'drugClass', draft_rule,
      draft_rule ->> 'source', 'clinical-draft', draft_rule ->> 'reason') on conflict (id, version) do nothing;
  end if;
  if additional_dose then
    insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, reason)
    select patient_id, version_id, medicine_id, 'unscheduled', 'no-pattern'
    from public.plan_lines as line where line.id = line_id and line.plan_version_id = version_id and line.kind = 'scheduled'
    returning id into target_line;
    if not found then raise exception 'The base dose is not scheduled' using errcode = '55000'; end if;
  end if;
  perform public.edit_plan_line(version_id, target_line, changes);
  if before_fields is not null then
    update public.plan_edits as edit
    set previous_value = edit.previous_value || jsonb_build_object('medicine_fields', before_fields),
      new_value = edit.new_value || jsonb_build_object('medicine_fields', after_fields)
    where edit.id = (select latest.id from public.plan_edits as latest where latest.plan_line_id = target_line
      order by latest.edited_at desc, latest.id desc limit 1);
  end if;
  return target_line;
end;
$$;

-- Preserve the existing structural approval checks. Submitted cases also need a
-- current whole-plan check from the server. A browser cannot submit that proof.
alter function public.approve_plan_version(uuid, text, text) set schema reflow_private;
revoke execute on function reflow_private.approve_plan_version(uuid, text, text) from public, anon, authenticated, service_role;

create function public.approve_plan_version(version_id uuid, pharmacist_name text, licence_number text) returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select from public.risk_assessments where plan_version_id = version_id and case_intake is not null) then
    raise exception 'Approve the submitted case through the pharmacist console' using errcode = '42501';
  end if;
  return reflow_private.approve_plan_version(version_id, pharmacist_name, licence_number);
end;
$$;

create function public.approve_plan_version(version_id uuid, pharmacist_name text, licence_number text,
  console_actor uuid, case_id uuid, checked_case jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  current_case jsonb;
begin
  -- The server obtains this actor from the pharmacist's authenticated queue RPC.
  perform set_config('request.jwt.claim.sub', console_actor::text, true);
  -- Intake submission holds this same row until it has recorded the assessment.
  perform 1 from public.patients as patient join public.plans as plan on plan.patient_id = patient.id
  join public.plan_versions as version on version.plan_id = plan.id
  where version.id = version_id and reflow_private.at_pharmacy(patient.pharmacy_id) for update of patient;
  if not found then raise exception 'Plan version is not available' using errcode = '42501'; end if;
  -- Use the same lock order as the existing approval and acceptance functions.
  perform 1 from public.plans as plan join public.plan_versions as version on version.plan_id = plan.id
  join public.patients as patient on patient.id = plan.patient_id
  where version.id = version_id and reflow_private.at_pharmacy(patient.pharmacy_id) for no key update of plan;
  if not found then raise exception 'Plan version is not available' using errcode = '42501'; end if;
  perform reflow_private.lock_pharmacist_draft(version_id);
  perform reflow_private.lock_review_medicines(version_id);
  perform from public.risk_assessments where id = case_id and plan_version_id = version_id for update;

  current_case := public.console_review_case(case_id);
  if current_case #>> '{version,id}' is distinct from version_id::text
    or current_case is distinct from checked_case then
    raise exception 'The case changed after it was checked' using errcode = '40001';
  end if;
  if current_case ->> 'newerUnreviewedCase' is not null or (
      current_case #> '{intake,redFlags}' <> '[]'::jsonb and (
        current_case ->> 'redFlagReview' is null
        or current_case #>> '{version,fasting,kind}' is distinct from 'not-advised'
        or current_case #> '{version,fasting,fastAnyway}' is distinct from 'null'::jsonb
      )
    ) then
    raise exception 'Review the patient''s red flags before approving this plan' using errcode = '55000';
  end if;
  if exists (select from public.plan_lines as line where line.plan_version_id = version_id and line.kind = 'scheduled'
      and line.dose_unit is distinct from 'prescribed-dose') then
    raise exception 'Each scheduled dose needs a supported unit' using errcode = '55000';
  end if;
  return reflow_private.approve_plan_version(version_id, pharmacist_name, licence_number);
end;
$$;

revoke execute on function public.console_review_queue(), public.console_review_case(uuid),
  reflow_private.can_review_box_photo(text), reflow_private.lock_review_medicines(uuid), public.approve_plan_version(uuid, text, text),
  public.approve_plan_version(uuid, text, text, uuid, uuid, jsonb),
  public.start_red_flag_draft(uuid, uuid, jsonb, jsonb, jsonb),
  public.edit_console_plan_line(uuid, uuid, jsonb, uuid, uuid, jsonb, jsonb, jsonb, boolean, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.console_review_queue(), public.console_review_case(uuid),
  reflow_private.can_review_box_photo(text), public.approve_plan_version(uuid, text, text) to authenticated;
grant execute on function public.approve_plan_version(uuid, text, text, uuid, uuid, jsonb),
  public.start_red_flag_draft(uuid, uuid, jsonb, jsonb, jsonb),
  public.edit_console_plan_line(uuid, uuid, jsonb, uuid, uuid, jsonb, jsonb, jsonb, boolean, jsonb) to service_role;
