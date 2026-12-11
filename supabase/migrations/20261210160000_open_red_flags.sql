-- A red flag that no pharmacist reviewed holds every plan of the patient, not only older ones.
-- This also keeps what the patient sees in step with a medicine that the pharmacist corrected.

-- A revision copies its case with the same submission time, so one review covers both.
create function reflow_private.unreviewed_red_flags(target_patient uuid) returns setof uuid
language sql stable set search_path = ''
as $$
  select flagged.id from public.risk_assessments as flagged
  where flagged.patient_id = target_patient and jsonb_typeof(flagged.case_intake -> 'redFlags') = 'array'
    and flagged.case_intake -> 'redFlags' <> '[]'::jsonb and not exists (
      select from reflow_private.red_flag_reviews as review
      join public.risk_assessments as reviewed on reviewed.id = review.assessment_id
      where reviewed.patient_id = flagged.patient_id and reviewed.assessed_at = flagged.assessed_at
        and review.red_flags = flagged.case_intake -> 'redFlags'
    )
  order by flagged.assessed_at desc, flagged.id desc;
$$;

create function reflow_private.later_case(target_case uuid) returns uuid
language sql stable set search_path = ''
as $$
  select later.id from public.risk_assessments as assessment
  join public.risk_assessments as later on later.patient_id = assessment.patient_id and later.assessed_at > assessment.assessed_at
  where assessment.id = target_case and later.case_intake is not null
  order by later.assessed_at desc, later.id desc limit 1;
$$;
revoke execute on function reflow_private.unreviewed_red_flags(uuid), reflow_private.later_case(uuid)
  from public, anon, authenticated, service_role;

-- The pharmacist corrected the medicine without reading this photo, so it can show another box.
alter table public.medicines add column photo_mismatch boolean not null default false;

create or replace function reflow_private.version_superseded(target_version uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select from public.plan_versions as version join public.plan_versions as newer
      on newer.plan_id = version.plan_id and newer.version > version.version
    where version.id = target_version and newer.status in ('approved', 'active')
  ) or exists (
    -- The patient sent newer answers, and they have a plan of their own.
    select from public.risk_assessments as assessment join public.risk_assessments as later
      on later.patient_id = assessment.patient_id and later.assessed_at > assessment.assessed_at
    where assessment.plan_version_id = target_version and later.case_intake is not null and later.plan_version_id is not null
  );
$$;

create or replace function reflow_private.red_flag_since(target_patient uuid, since timestamptz) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select from public.risk_assessments as assessment
    where assessment.patient_id = target_patient and assessment.assessed_at > since
      and jsonb_typeof(assessment.case_intake -> 'redFlags') = 'array'
      and assessment.case_intake -> 'redFlags' <> '[]'::jsonb
  ) or exists (select from reflow_private.unreviewed_red_flags(target_patient));
$$;

create or replace function public.console_review_queue() returns jsonb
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
            'status', coalesce(version.status::text, 'review'), 'submittedAt', assessment.assessed_at,
            'medicineCount', coalesce(jsonb_array_length(details.selections), 0),
            'newerCase', exists (select from public.risk_assessments as newer
              where newer.patient_id = patient.id and newer.case_intake is not null
                and newer.assessed_at > assessment.assessed_at)) as data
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
        where assessment.case_intake is not null and ((version.status is null and not (
            -- A reviewed red flag with a later request needs no plan of its own.
            marks.flagged and reflow_private.later_case(assessment.id) is not null
              and not exists (select from reflow_private.unreviewed_red_flags(patient.id) as unreviewed(id) where unreviewed.id = assessment.id)
          ))
          or (version.status = 'draft' and not reflow_private.version_superseded(version.id)) or exists (
          select from reflow_private.box_photo_deletions as deletion where deletion.plan_version_id = version.id
        ))
      ) as item
    ), '[]'::jsonb)
  )
  from public.app_users as actor where actor.id = auth.uid() and actor.role = 'pharmacist';
$$;

create or replace function public.console_review_case(case_id uuid) returns jsonb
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
    'laterCase', reflow_private.later_case(assessment.id),
    -- The other request to review before this one: a newer one with red flags, or any that nobody reviewed.
    'newerRedFlagCase', coalesce((select newer.id from public.risk_assessments as newer
      where newer.patient_id = patient.id and newer.assessed_at > assessment.assessed_at
        and newer.case_intake -> 'redFlags' <> '[]'::jsonb
      order by newer.assessed_at desc, newer.id desc limit 1),
      (select unreviewed.id from reflow_private.unreviewed_red_flags(patient.id) as unreviewed(id) where unreviewed.id <> assessment.id limit 1)),
    'superseded', assessment.plan_version_id is not null
      and reflow_private.version_superseded(assessment.plan_version_id),
    'profile', jsonb_build_object('age', patient.age_years, 'weightKg', patient.weight_kg,
      'sex', to_jsonb(patient) -> 'sex', 'submittedAt', assessment.assessed_at),
    'photoCleanup', exists (select from reflow_private.box_photo_deletions as deletion
      where deletion.plan_version_id = assessment.plan_version_id),
    'factors', coalesce((
      select jsonb_agg(jsonb_build_object('id', factor_id, 'points', points) order by factor_id)
      from public.risk_factors where assessment_id = case_id
    ), '[]'::jsonb),
    'selections', coalesce(original_selections, '[]'::jsonb),
    'medicines', coalesce((
      select jsonb_agg(to_jsonb(medicine) || jsonb_build_object('inUse', reflow_private.medicine_in_use(medicine.id), 'confirmation', (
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

create or replace function public.start_red_flag_draft(case_id uuid, console_actor uuid, checked_case jsonb,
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
  review_only boolean;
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
    or assessment.case_intake -> 'redFlags' = '[]'::jsonb then
    raise exception 'This case has no red flags to review' using errcode = '55000';
  end if;
  review_only := coalesce(jsonb_typeof(draft), 'null') = 'null' or reflow_private.later_case(case_id) is not null;
  if not review_only and (draft ->> 'status' is distinct from 'draft' or draft -> 'fake' is distinct from current_case -> 'fake'
    or draft #>> '{fasting,kind}' is distinct from 'not-advised'
    or draft #>> '{fasting,risk}' is distinct from assessment.category::text
    or draft #> '{fasting,fastAnyway}' is distinct from 'null'::jsonb
    or draft #> '{fasting,signOff}' is distinct from 'null'::jsonb) then
    raise exception 'A red-flag case needs an unsigned draft without a fast-anyway choice' using errcode = '55000';
  end if;

  insert into reflow_private.red_flag_reviews (assessment_id, pharmacist_id, pharmacist_name, licence_number, red_flags)
  values (case_id, actor.id, actor.display_name, actor.licence_number, assessment.case_intake -> 'redFlags');
  -- Without prayer times there is no plan to draft. With a later request, a plan from these older answers
  -- could only replace a newer one.
  if review_only then return case_id; end if;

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

create or replace function public.resolve_console_medicine(version_id uuid, target_medicine uuid, console_actor uuid, case_id uuid,
  checked_case jsonb, product jsonb, confirmation_evidence text, confirmation_note text, drafted_lines jsonb,
  draft_rules jsonb, fast_anyway_safety jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  current_case jsonb;
  before_fields jsonb;
  after_fields jsonb;
  replaced_line jsonb;
  replaced_lines jsonb;
  edited_lines uuid[];
  target_line uuid;
  drafted jsonb;
  position integer := 0;
  new_product boolean;
  patient uuid;
begin
  current_case := reflow_private.lock_console_case(version_id, case_id, console_actor, checked_case);
  select medicine.patient_id, jsonb_build_object('product', medicine.product_id, 'strength', medicine.strength,
    'frequency', medicine.times_per_day) into patient, before_fields
  from public.medicines as medicine where medicine.id = target_medicine and exists (
    select from public.plan_lines as line where line.plan_version_id = version_id and line.medicine_id = medicine.id
  );
  if not found then raise exception 'The medicine is not in this plan' using errcode = '42501'; end if;
  if reflow_private.medicine_in_use(target_medicine) then
    raise exception 'An approved plan uses this medicine record' using errcode = '55000';
  end if;
  if nullif(btrim(product ->> 'id'), '') is null or nullif(btrim(product ->> 'strength'), '') is null
    or coalesce((product ->> 'frequency')::integer, 0) <= 0 or confirmation_evidence is null
    or jsonb_typeof(drafted_lines) is distinct from 'array' or jsonb_array_length(drafted_lines) = 0 then
    raise exception 'Enter the product, strength, doses per day and how you checked them' using errcode = '22023';
  end if;
  if nullif(btrim(confirmation_note), '') is null and exists (
    select from jsonb_array_elements(current_case -> 'selections') as entry(value)
    where entry.value ->> 'id' = target_medicine::text and entry.value ->> 'answer' = 'no'
  ) then raise exception 'Explain why this differs from the patient''s answer' using errcode = '22023'; end if;

  new_product := before_fields ->> 'product' is distinct from product ->> 'id';
  update public.medicines as medicine
  set photo_mismatch = confirmation_evidence <> 'box-photo' and (medicine.photo_mismatch
      or medicine.product_id is distinct from product ->> 'id'
      or lower(regexp_replace(medicine.strength, '\s', '', 'g'))
        is distinct from lower(regexp_replace(product ->> 'strength', '\s', '', 'g'))),
    product_id = product ->> 'id', active_ingredient = product ->> 'ingredient', strength = btrim(product ->> 'strength'),
    form = case when medicine.product_id = product ->> 'id' then coalesce(medicine.form, product ->> 'form') else product ->> 'form' end,
    times_per_day = (product ->> 'frequency')::integer, frequency_source = 'pharmacist-confirmed',
    missing_reasons = '{"active_ingredient":"Ingredient not recorded","form":"Dosage form not recorded"}'::jsonb || medicine.missing_reasons
  where medicine.id = target_medicine
  returning jsonb_build_object('product', medicine.product_id, 'strength', medicine.strength,
    'frequency', medicine.times_per_day, 'evidence', confirmation_evidence) into after_fields;
  insert into public.medicine_confirmations (patient_id, medicine_id, product_id, confirmed_at, confirmed_by, evidence, evidence_note)
  values (patient, target_medicine, product ->> 'id', clock_timestamp(), console_actor, confirmation_evidence,
    nullif(btrim(confirmation_note), ''));
  insert into public.rules (id, version, drug_class, logic, source, status, reason)
  select rule ->> 'id', rule ->> 'version', rule ->> 'drugClass', rule, rule ->> 'source', 'clinical-draft', rule ->> 'reason'
  from jsonb_array_elements(draft_rules) as entry(rule) where rule ->> 'reviewer' is null
  on conflict (id, version) do nothing;

  -- A line with history stays, because plan_edits points to it. Other lines are drafted again.
  -- With fewer doses than before, the first line takes over the history of the lines that go.
  select to_jsonb(line) into replaced_line from public.plan_lines as line
  where line.plan_version_id = version_id and line.medicine_id = target_medicine order by line.id limit 1;
  select jsonb_agg(to_jsonb(line) order by line.id) into replaced_lines from public.plan_lines as line
  where line.plan_version_id = version_id and line.medicine_id = target_medicine;
  select coalesce(array_agg(line.id order by line.id), '{}') into edited_lines from public.plan_lines as line
  where line.plan_version_id = version_id and line.medicine_id = target_medicine
    and exists (select from public.plan_edits as edit where edit.plan_line_id = line.id);
  -- Another product starts on a new line, because a line keeps the prescriber requirement of its old product.
  if new_product and cardinality(edited_lines) > 0 then
    insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, reason)
    values (patient, version_id, target_medicine, 'unscheduled', 'not-confirmed') returning id into target_line;
    update public.plan_edits as edit set plan_line_id = target_line where edit.plan_line_id = any(edited_lines);
    edited_lines := array[target_line];
  end if;
  update public.plan_edits as edit set plan_line_id = edited_lines[1]
  where edit.plan_line_id = any(edited_lines[jsonb_array_length(drafted_lines) + 1:]);
  edited_lines := edited_lines[:jsonb_array_length(drafted_lines)];
  delete from public.plan_lines as line where line.plan_version_id = version_id
    and line.medicine_id = target_medicine and line.id <> all(edited_lines);

  for drafted in select value from jsonb_array_elements(drafted_lines) loop
    position := position + 1;
    target_line := edited_lines[position];
    if target_line is null then
      insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, reason)
      values (patient, version_id, target_medicine, 'unscheduled', 'not-confirmed') returning id into target_line;
    end if;
    perform public.edit_plan_line(version_id, target_line, drafted || case
      when position = 1 and nullif(btrim(confirmation_note), '') is not null
        then jsonb_build_object('note', btrim(confirmation_note)) else '{}'::jsonb end);
    if position = 1 then
      update public.plan_edits as edit
      set previous_value = case when cardinality(edited_lines) > 0 and not new_product then edit.previous_value
          else coalesce(replaced_line, edit.previous_value) end || jsonb_build_object('replaced_lines', replaced_lines) || jsonb_build_object('medicine_fields', before_fields),
        new_value = edit.new_value || jsonb_build_object('medicine_fields', after_fields)
      where edit.id = (select latest.id from public.plan_edits as latest where latest.plan_line_id = target_line
        order by latest.edited_at desc, latest.id desc limit 1);
    end if;
  end loop;
  perform reflow_private.save_band_modes(version_id, fast_anyway_safety);
  return target_medicine;
end;
$$;

-- The console approves submitted cases. This one approves a plan without a submitted case.
create or replace function public.approve_plan_version(version_id uuid, pharmacist_name text, licence_number text) returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select from public.risk_assessments where plan_version_id = version_id and case_intake is not null) then
    raise exception 'Approve the submitted case through the pharmacist console' using errcode = '42501';
  end if;
  -- Intake holds the patient row until it has recorded the assessment.
  perform 1 from public.patients as patient join public.plans as plan on plan.patient_id = patient.id
  join public.plan_versions as version on version.plan_id = plan.id
  where version.id = version_id and reflow_private.at_pharmacy(patient.pharmacy_id) for update of patient;
  if not found then raise exception 'Plan version is not available' using errcode = '42501'; end if;
  if exists (select from public.plan_versions as version join public.plans as plan on plan.id = version.plan_id
      cross join lateral reflow_private.unreviewed_red_flags(plan.patient_id) where version.id = version_id) then
    raise exception 'Review the patient''s red flags before approving this plan' using errcode = '55000';
  end if;
  return reflow_private.approve_plan_version(version_id, pharmacist_name, licence_number);
end;
$$;

create or replace function public.approve_normal_schedule(source_version uuid, doses jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  staff public.app_users;
  patient public.patients;
  source public.plan_versions;
  period reflow_private.ramadan_periods;
  offset_ms bigint;
  approved_id uuid;
  approved_time timestamptz;
begin
  select * into staff from public.app_users where id = auth.uid() and role = 'pharmacist' for share;
  if not found then
    raise exception 'Only the assigned pharmacist can approve the schedule' using errcode = '42501';
  end if;

  -- Use the same plan lock as plan approval and acceptance.
  perform 1 from public.plans as plan
  join public.plan_versions as version on version.plan_id = plan.id
  join public.patients as p on p.id = plan.patient_id
  where version.id = source_version and p.pharmacy_id = staff.pharmacy_id
  for no key update of plan for share of p;
  if not found then
    raise exception 'Plan version is not available' using errcode = '42501';
  end if;

  select * into strict source from public.plan_versions where id = source_version;
  select p.* into strict patient
  from public.plans as plan join public.patients as p on p.id = plan.patient_id where plan.id = source.plan_id;
  period := reflow_private.ramadan_period(patient.id);
  select clock_offset_ms into offset_ms from public.demo_state
  where period.fake and fake and pharmacy_id = patient.pharmacy_id;
  if period.last_day is null
    or ((clock_timestamp() + coalesce(offset_ms, 0) * interval '1 millisecond') at time zone 'Asia/Qatar')::date <= period.last_day
    or source.status <> 'active' or source.schedule_kind <> 'ramadan'
    or source.approving_pharmacy_id is distinct from staff.pharmacy_id
    or exists (select from public.plan_versions where plan_id = source.plan_id and version > source.version) then
    raise exception 'The Ramadan plan is not ready to switch back' using errcode = '55000';
  end if;
  -- A reviewed red flag can have no draft, because Reflow has no prayer times after Ramadan. Intake takes the patient lock.
  if exists (select from reflow_private.unreviewed_red_flags(patient.id)) then
    raise exception 'Review the patient''s red flags first' using errcode = '55000', hint = 'review-required';
  end if;

  if jsonb_typeof(doses) is distinct from 'array' then
    raise exception 'Enter the normal doses' using errcode = '22023';
  end if;
  if jsonb_array_length(doses) = 0
    or exists (
      select from jsonb_to_recordset(doses) as dose("medicineId" uuid, "localTime" text, quantity numeric, prescriber text)
      where dose."localTime" is null or dose."localTime" !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
        or dose.quantity is null or dose.quantity <= 0
        or dose.quantity::text in ('NaN', 'Infinity', '-Infinity')
        or not exists (
          select from public.plan_lines as line
          where line.plan_version_id = source.id and line.medicine_id = dose."medicineId"
        )
    )
    or exists (
      select from jsonb_to_recordset(doses) as dose("medicineId" uuid, "localTime" text)
      group by dose."medicineId", dose."localTime" having count(*) > 1
    )
    or exists (
      select from public.plan_lines as line
      join public.medicines as medicine on medicine.id = line.medicine_id
      left join public.rules as rule on (rule.id, rule.version) = (line.rule_id, line.rule_version)
      where line.plan_version_id = source.id and (
        line.kind <> 'scheduled' or medicine.product_id is null or medicine.strength is null
        -- A signature on the dose confirms a frequency that the patient entered.
        or (medicine.frequency_source is distinct from 'pharmacist-confirmed'
          and (medicine.frequency_source is null or line.signed_by is null))
        or medicine.product_id is distinct from (
          select confirmation.product_id from public.medicine_confirmations as confirmation
          where confirmation.medicine_id = medicine.id
          order by confirmation.recorded_at desc, confirmation.id desc limit 1
        )
        or (rule.reviewer is null and not patient.fake)
        or medicine.times_per_day is distinct from (
          select count(*)::int from jsonb_to_recordset(doses) as dose("medicineId" uuid)
          where dose."medicineId" = medicine.id
        )
        -- The medicines with noSplit in shared/drugs.json.
        or (medicine.product_id in ('gliclazide-mr') and exists (
          select from jsonb_to_recordset(doses) as dose("medicineId" uuid, quantity numeric)
          where dose."medicineId" = medicine.id and dose.quantity <> trunc(dose.quantity)
        ))
        or ((line.requires_prescriber or line.labels @> array['prescriber'::public.label_id]
            or (rule.logic -> 'labels') ? 'prescriber') and exists (
          select from jsonb_to_recordset(doses) as dose("medicineId" uuid, prescriber text)
          where dose."medicineId" = medicine.id and nullif(btrim(dose.prescriber), '') is null
        ))
      )
    ) then
    raise exception 'The new version needs a complete, confirmed schedule' using errcode = '22023';
  end if;

  approved_time := clock_timestamp();
  insert into public.plan_versions (
    plan_id, version, status, fasting, schedule_kind, created_at,
    approved_by, approving_pharmacy_id, pharmacist_name, licence_number, approved_at
  ) values (
    source.plan_id, source.version + 1, 'approved', source.fasting, 'normal', approved_time,
    staff.id, staff.pharmacy_id, staff.display_name, staff.licence_number, approved_time
  ) returning id into approved_id;

  insert into public.plan_lines (
    patient_id, plan_version_id, medicine_id, kind, dose_quantity, dose_unit, labels, rule_id, rule_version,
    frequency_source, signed_by, signed_by_name, signed_at, timing,
    requires_prescriber, prescriber_name, prescriber_recorded_by, prescriber_recorded_by_name, prescriber_recorded_at
  )
  select patient.id, approved_id, dose."medicineId", 'scheduled', dose.quantity, line.dose_unit,
    line.labels, line.rule_id, line.rule_version, 'pharmacist-confirmed', staff.id, staff.display_name, approved_time,
    jsonb_build_object('kind', 'fixed-clock', 'localTime', dose."localTime", 'timeZone', 'Asia/Qatar'),
    line.requires_prescriber, nullif(btrim(dose.prescriber), ''),
    case when nullif(btrim(dose.prescriber), '') is not null then staff.id end,
    case when nullif(btrim(dose.prescriber), '') is not null then staff.display_name end,
    case when nullif(btrim(dose.prescriber), '') is not null then approved_time end
  from jsonb_to_recordset(doses) as dose("medicineId" uuid, "localTime" text, quantity numeric, prescriber text)
  join lateral (
    select line.* from public.plan_lines as line
    where line.plan_version_id = source.id and line.medicine_id = dose."medicineId"
    order by line.id limit 1
  ) as line on true;
  return approved_id;
end;
$$;

create or replace function public.accept_plan_version(version_id uuid) returns public.plan_versions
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

  -- Intake takes the patient lock, so a red flag is either visible here or waits for this acceptance.
  -- Usual dose times wait only for the review, because there may be no prayer times for a new plan after Ramadan.
  if reflow_private.red_flag_since(auth.uid(),
      case accepted.schedule_kind when 'normal' then 'infinity' else accepted.approved_at end) then
    raise exception 'The pharmacy must review a newer red flag first' using errcode = '55000', hint = 'review-required';
  end if;

  activated_at := clock_timestamp();
  update public.plan_versions set status = 'ended', ended_at = activated_at
  where plan_id = target_plan and status = 'active';
  update public.plan_versions set status = 'active', accepted_at = activated_at
  where id = accepted.id returning * into accepted;
  return accepted;
end;
$$;

create or replace function public.patient_plan() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with patient as (
    select p.id, p.city, p.fake, p.pharmacy_id
    from public.patients as p join public.app_users as account on account.id = p.id and account.role = 'patient'
    where p.id = (select auth.uid())
  ), versions as (
    select v.*
    from patient as p
    join public.plans as plan on plan.patient_id = p.id
    join public.plan_versions as v on v.plan_id = plan.id
    where v.status = 'active' or (v.status = 'approved' and v.approving_pharmacy_id = p.pharmacy_id)
  ), chosen as (
    (select * from versions where status = 'active' order by accepted_at desc, id limit 1)
    union all
    (select * from versions as v where v.status = 'approved' and not exists (
      select from versions as newer where newer.plan_id = v.plan_id and newer.version > v.version
    ) order by approved_at desc, version desc, id limit 1)
  ), compiled as (
    select v.status,
      v.status = 'approved' and reflow_private.red_flag_since((select id from patient),
        case v.schedule_kind when 'normal' then 'infinity' else v.approved_at end) as held,
      jsonb_build_object(
      'id', v.id, 'version', v.version, 'pharmacist', v.pharmacist_name, 'scheduleKind', v.schedule_kind,
      'lines', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', l.id, 'medicineId', m.id, 'name', concat_ws(' ', coalesce(m.active_ingredient, m.product_id), m.strength),
          'productId', m.product_id, 'photo', m.keep_photo and not m.photo_mismatch and m.photo_path is not null,
          'kind', l.kind, 'slot', l.slot, 'timing', l.timing,
          'quantity', l.dose_quantity, 'unit', l.dose_unit
        ) order by l.id)
        from public.plan_lines as l
        join public.medicines as m on (m.id, m.patient_id) = (l.medicine_id, l.patient_id)
        where l.plan_version_id = v.id
      ), '[]'::jsonb)
    ) as body from chosen as v
  )
  select jsonb_build_object(
    'patientId', p.id, 'city', p.city, 'fake', p.fake,
    'ramadan', (select jsonb_build_object(
      'firstDay', period.first_day, 'lastDay', period.last_day, 'fake', period.fake,
      'reason', period.reason,
      'summary', case when period.last_day is not null then
        reflow_private.ramadan_summary(p.id, period.first_day, period.last_day) end
    ) from reflow_private.ramadan_period(p.id) as period),
    'active', (select body from compiled where status = 'active'),
    'approved', (select body from compiled where status = 'approved' and not held),
    'reviewHold', exists (select from compiled where held)
  ) from patient as p
$$;

create or replace function public.patient_plan_photo(medicine_id uuid) returns text
language sql stable security invoker set search_path = ''
as $$
  select m.photo_path from public.medicines as m
  join public.patients as p on p.id = m.patient_id
  where m.id = patient_plan_photo.medicine_id and m.patient_id = (select auth.uid())
    and m.keep_photo and not m.photo_mismatch and exists (
      select from public.plan_lines as l
      join public.plan_versions as v on v.id = l.plan_version_id
      where l.patient_id = p.id and l.medicine_id = m.id
        and (v.status = 'active' or (v.status = 'approved' and v.approving_pharmacy_id = p.pharmacy_id))
    )
$$;

-- The console knows from the product which medicines must not be split.
create or replace function public.ramadan_reports() returns jsonb
language sql stable security definer set search_path = ''
as $$
  with staff as (
    select id, pharmacy_id from public.app_users where id = (select auth.uid()) and role = 'pharmacist'
  ), versions as (
    select version.*
    from staff
    join public.plan_versions as version on version.approving_pharmacy_id = staff.pharmacy_id
    where version.approved_at is not null
  ), patients as (
    select patient.*, account.display_name
    from staff
    join public.patients as patient on patient.pharmacy_id = staff.pharmacy_id
    join public.app_users as account on account.id = patient.id
  ), closed as (
    select count(*) as total
    from staff
    join public.app_users as closer on closer.pharmacy_id = staff.pharmacy_id
    join public.alerts as alert on alert.closed_by = closer.id
    join patients as patient on patient.id = alert.patient_id
    where alert.status = 'closed'
  )
  select jsonb_build_object(
    'metrics', (
      select jsonb_build_object(
        'approvedPlans', count(*),
        'averageReviewMinutes', round(avg(extract(epoch from (approved_at - created_at)) / 60)
          filter (where schedule_kind = 'ramadan'), 1),
        'handledAlerts', (select total from closed)
      ) from versions
    ),
    'patients', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', patient.id, 'name', patient.display_name, 'fake', period.fake,
        'firstDay', period.first_day, 'lastDay', period.last_day,
        'summary', reflow_private.ramadan_summary(patient.id, period.first_day, period.last_day),
        'versionId', active.id,
        'medicines', case when active.id is not null then coalesce((
          select jsonb_agg(jsonb_build_object(
            'id', medicine.id, 'productId', medicine.product_id, 'name', coalesce(medicine.active_ingredient, medicine.product_id),
            'frequency', medicine.times_per_day, 'unit', source.dose_unit,
            'draftRule', bool_rule.draft_rule,
            'requiresPrescriber', source.requires_prescriber or bool_rule.requires_prescriber or source.labels @> array['prescriber'::public.label_id]
          ) order by medicine.active_ingredient, medicine.id)
          from public.medicines as medicine
          join lateral (
            select line.dose_unit, line.requires_prescriber, line.rule_id, line.rule_version, line.labels
            from public.plan_lines as line
            where line.plan_version_id = active.id and line.medicine_id = medicine.id
            order by line.id limit 1
          ) as source on true
          cross join lateral (
            select coalesce((rule.logic -> 'labels') ? 'prescriber', false) as requires_prescriber,
              rule.reviewer is null as draft_rule
            from public.rules as rule where (rule.id, rule.version) = (source.rule_id, source.rule_version)
          ) as bool_rule
          where medicine.patient_id = patient.id
        ), '[]'::jsonb) else '[]'::jsonb end
      ) order by patient.display_name, patient.id)
      from patients as patient
      cross join lateral reflow_private.ramadan_period(patient.id) as period
      left join public.demo_state as demo on period.fake and demo.pharmacy_id = patient.pharmacy_id
      left join lateral (
        select version.id
        from public.plans as plan
        join public.plan_versions as version on version.plan_id = plan.id
        where plan.patient_id = patient.id and version.status = 'active'
          and version.schedule_kind = 'ramadan' and version.approving_pharmacy_id = patient.pharmacy_id
          and not exists (
            select from public.plan_versions as newer where newer.plan_id = plan.id and newer.version > version.version
          )
        order by version.accepted_at desc, version.id limit 1
      ) as active on true
      where ((statement_timestamp() + coalesce(demo.clock_offset_ms, 0) * interval '1 millisecond')
        at time zone 'Asia/Qatar')::date > period.last_day
    ), '[]'::jsonb)
  ) from staff
$$;

-- A correction belongs to the draft until the plan is approved.
create or replace function public.patient_scan_intake() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', intake.id,
    'selections', (
      select jsonb_agg(jsonb_build_object(
        'id', entry.value -> 'id',
        -- D23 uses the fictional patient's picked medicines. The separate
        -- confirmation below still comes only from the durable confirmation row.
        'productId', case
          when not intake.verified or (profile.fake and entry.value ->> 'answer' = 'yes')
            then entry.value -> 'productId'
          when not corrected then to_jsonb(medicine.product_id)
        end,
        'strengthEntered', intake.verified and coalesce(jsonb_typeof(entry.value -> 'strength') = 'string', false),
        'medicine', case when medicine.id is not null and not corrected then to_jsonb(medicine) end,
        'confirmation', case when latest.product_id is not null then jsonb_build_object(
          'productId', latest.product_id, 'confirmedAt', latest.confirmed_at
        ) end
      ) order by position)
      from jsonb_array_elements(intake.selections) with ordinality as entry(value, position)
      left join public.medicines as medicine on intake.verified and medicine.patient_id = intake.patient_id
        and medicine.id = (entry.value ->> 'id')::uuid
      left join lateral (
        select record.product_id, record.confirmed_at from public.medicine_confirmations as record
        where record.patient_id = medicine.patient_id and record.medicine_id = medicine.id and record.confirmed_by is null
        order by record.recorded_at desc, record.id desc limit 1
      ) as latest on true
      cross join lateral (
        select exists (select from public.medicine_confirmations as record
          where record.medicine_id = medicine.id and record.confirmed_by is not null)
          or exists (select from public.plan_lines as line join public.plan_edits as edit on edit.plan_line_id = line.id
            where line.medicine_id = medicine.id and edit.new_value ? 'medicine_fields') as corrected
      ) as review
    ),
    'submitted', exists (select from public.risk_assessments where id = intake.id and patient_id = auth.uid())
  )
  from reflow_private.patient_scan_intakes as intake
  join public.patients as profile on profile.id = intake.patient_id
  where intake.patient_id = auth.uid() and reflow_private.patient_can_submit_case(auth.uid());
$$;

-- The tables follow the same limits as the screens: no plan on hold, and no correction before approval.
create function reflow_private.approval_on_hold(target_version uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.plan_versions as version join public.plans as plan on plan.id = version.plan_id
    where version.id = target_version and version.status = 'approved' and reflow_private.red_flag_since(plan.patient_id,
      case version.schedule_kind when 'normal' then 'infinity' else version.approved_at end)
  );
$$;
revoke execute on function reflow_private.approval_on_hold(uuid) from public, anon, authenticated, service_role;
grant execute on function reflow_private.approval_on_hold(uuid) to authenticated;

alter policy plan_versions_select on public.plan_versions using (
  status <> 'draft' and exists (
    select from public.plans as plan where plan.id = plan_versions.plan_id
      and (plan.patient_id = (select auth.uid()) or plan_versions.status in ('active','ended'))
  ) and not reflow_private.approval_on_hold(id)
);
alter policy medicines_select on public.medicines using (
  reflow_private.can_read_patient(patient_id) and (not reflow_private.in_patient_circle(patient_id)
    or exists (select from public.plan_lines as line where line.medicine_id = medicines.id))
);
alter policy medicine_confirmations_select on public.medicine_confirmations using (
  -- A pharmacist's confirmation can carry a note for staff.
  reflow_private.can_read_patient(patient_id) and (confirmed_by is null or not reflow_private.in_patient_circle(patient_id))
);
