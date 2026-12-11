-- Console repair: a pharmacist can confirm a medicine, sign its doses together and
-- review red flags on a revision. An outdated or newly flagged plan cannot go live.
alter table public.medicine_confirmations
  add column confirmed_by uuid references public.app_users (id) on delete restrict,
  add column evidence text check (evidence in ('box-photo', 'box-seen', 'patient', 'prescriber')),
  add column evidence_note text check (btrim(evidence_note) <> ''),
  add constraint medicine_confirmations_confirmer_check check (
    (confirmed_by is null) = (evidence is null) and (confirmed_by is null or product_id is not null)
  );
create index medicine_confirmations_confirmer on public.medicine_confirmations (confirmed_by);

create function reflow_private.version_superseded(target_version uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select from public.plan_versions as version join public.plan_versions as newer
      on newer.plan_id = version.plan_id and newer.version > version.version
    where version.id = target_version and newer.status in ('approved', 'active')
  );
$$;

create function reflow_private.red_flag_since(target_patient uuid, since timestamptz) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select from public.risk_assessments as assessment
    where assessment.patient_id = target_patient and assessment.assessed_at > since
      and jsonb_typeof(assessment.case_intake -> 'redFlags') = 'array'
      and assessment.case_intake -> 'redFlags' <> '[]'::jsonb
  );
$$;

-- An approved plan keeps the medicine details the pharmacist approved.
create function reflow_private.medicine_in_use(target_medicine uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select from public.plan_lines as line join public.plan_versions as version on version.id = line.plan_version_id
    where line.medicine_id = target_medicine and version.status <> 'draft'
  );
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
        where assessment.case_intake is not null and (version.status is null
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
    'newerRedFlagCase', (select newer.id from public.risk_assessments as newer
      where newer.patient_id = patient.id and newer.assessed_at > assessment.assessed_at
        and newer.case_intake -> 'redFlags' <> '[]'::jsonb
      order by newer.assessed_at desc, newer.id desc limit 1),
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

-- Every console write takes these locks in the order that intake, approval and acceptance use.
create function reflow_private.lock_console_case(version_id uuid, case_id uuid, console_actor uuid, checked_case jsonb)
returns jsonb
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
  perform 1 from public.plans as plan join public.plan_versions as version on version.plan_id = plan.id
  where version.id = version_id for no key update of plan;
  perform reflow_private.lock_pharmacist_draft(version_id);
  perform reflow_private.lock_review_medicines(version_id);
  perform from public.risk_assessments where id = case_id and plan_version_id = version_id for update;

  current_case := public.console_review_case(case_id);
  if current_case #>> '{version,id}' is distinct from version_id::text
    or current_case is distinct from checked_case then
    raise exception 'The case changed after it was checked' using errcode = '40001';
  end if;
  return current_case;
end;
$$;

create or replace function public.edit_console_plan_line(version_id uuid, line_id uuid, changes jsonb,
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
  current_case := reflow_private.lock_console_case(version_id, case_id, console_actor, checked_case);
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
    -- Rows and quantities both stay within the prescribed doses, so an added dose cannot block approval.
    if exists (
      select from public.plan_lines as base join public.medicines as medicine on medicine.id = base.medicine_id
      where base.id = line_id and base.plan_version_id = version_id and (
        select count(*) >= medicine.times_per_day
          or sum(line.dose_quantity) + (changes ->> 'dose_quantity')::numeric > medicine.times_per_day
        from public.plan_lines as line
        where line.plan_version_id = version_id and line.medicine_id = medicine.id and line.kind = 'scheduled'
      )
    ) then raise exception 'The prescribed doses are already scheduled' using errcode = '55000'; end if;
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

-- The server sends the lines of one medicine. It has checked that a signature hides no finding.
create function public.sign_console_plan_lines(version_id uuid, line_ids uuid[], console_actor uuid, case_id uuid,
  checked_case jsonb, entered_strength text, fast_anyway_safety jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  target_line uuid;
  strength_added boolean := false;
begin
  perform reflow_private.lock_console_case(version_id, case_id, console_actor, checked_case);
  if cardinality(line_ids) is distinct from (
    select count(*)::integer from public.plan_lines as line
    where line.plan_version_id = version_id and line.id = any(line_ids) and line.kind = 'scheduled' and line.signed_by is null
  ) or 1 is distinct from (
    select count(distinct line.medicine_id)::integer from public.plan_lines as line where line.id = any(line_ids)
  ) then raise exception 'Sign the open doses of one medicine' using errcode = '55000'; end if;

  if entered_strength is not null then
    update public.medicines as medicine set strength = btrim(entered_strength)
    from public.plan_lines as line
    where line.id = line_ids[1] and medicine.id = line.medicine_id and medicine.strength is null
      and nullif(btrim(entered_strength), '') is not null;
    if not found then raise exception 'The strength is already recorded' using errcode = '55000'; end if;
    strength_added := true;
  end if;
  foreach target_line in array line_ids loop
    perform public.edit_plan_line(version_id, target_line, '{"sign_off":true}');
  end loop;
  if strength_added then
    update public.plan_edits as edit
    set previous_value = edit.previous_value || jsonb_build_object('medicine_fields',
        jsonb_build_object('strength', null, 'frequency', medicine.times_per_day)),
      new_value = edit.new_value || jsonb_build_object('medicine_fields',
        jsonb_build_object('strength', medicine.strength, 'frequency', medicine.times_per_day))
    from public.plan_lines as line join public.medicines as medicine on medicine.id = line.medicine_id
    where line.id = line_ids[1] and edit.id = (select latest.id from public.plan_edits as latest
      where latest.plan_line_id = line_ids[1] order by latest.edited_at desc, latest.id desc limit 1);
  end if;
  perform reflow_private.save_band_modes(version_id, fast_anyway_safety);
  return version_id;
end;
$$;

-- A change in the confirmed medicines can change what the band watches for. The
-- pharmacist signed the earlier settings, so the advice needs a new signature.
create function reflow_private.save_band_modes(target_version uuid, safety jsonb) returns void
language sql set search_path = ''
as $$
  update public.plan_versions as version
  set fasting = jsonb_set(version.fasting, '{fastAnyway}', safety) || case
    when version.fasting #> '{fastAnyway,bandModes}' is distinct from safety -> 'bandModes'
      then '{"signOff":null}'::jsonb else '{}'::jsonb end
  where safety is not null and version.id = target_version and version.fasting ->> 'kind' = 'not-advised'
    and jsonb_typeof(version.fasting -> 'fastAnyway') = 'object';
$$;

-- D17: the pharmacist identifies a medicine, or corrects its strength or frequency.
-- The server drafts its lines again from the corrected record.
create function public.resolve_console_medicine(version_id uuid, target_medicine uuid, console_actor uuid, case_id uuid,
  checked_case jsonb, product jsonb, confirmation_evidence text, confirmation_note text, drafted_lines jsonb,
  draft_rules jsonb, fast_anyway_safety jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  current_case jsonb;
  before_fields jsonb;
  after_fields jsonb;
  replaced_line jsonb;
  edited_lines uuid[];
  target_line uuid;
  drafted jsonb;
  position integer := 0;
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

  update public.medicines as medicine
  set product_id = product ->> 'id', active_ingredient = product ->> 'ingredient', strength = btrim(product ->> 'strength'),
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
  select coalesce(array_agg(line.id order by line.id), '{}') into edited_lines from public.plan_lines as line
  where line.plan_version_id = version_id and line.medicine_id = target_medicine
    and exists (select from public.plan_edits as edit where edit.plan_line_id = line.id);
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
      set previous_value = coalesce(replaced_line, edit.previous_value) || jsonb_build_object('medicine_fields', before_fields),
        new_value = edit.new_value || jsonb_build_object('medicine_fields', after_fields)
      where edit.id = (select latest.id from public.plan_edits as latest where latest.plan_line_id = target_line
        order by latest.edited_at desc, latest.id desc limit 1);
    end if;
  end loop;
  perform reflow_private.save_band_modes(version_id, fast_anyway_safety);
  return target_medicine;
end;
$$;

-- A monitoring revision copies red flags into a new case that already has its draft.
create function public.review_draft_red_flags(version_id uuid, console_actor uuid, case_id uuid, checked_case jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  current_case jsonb;
begin
  current_case := reflow_private.lock_console_case(version_id, case_id, console_actor, checked_case);
  if current_case #> '{intake,redFlags}' = '[]'::jsonb or current_case ->> 'redFlagReview' is not null
    or current_case #>> '{version,fasting,kind}' is distinct from 'not-advised'
    or current_case #> '{version,fasting,fastAnyway}' is distinct from 'null'::jsonb then
    raise exception 'This case has no red flags to review' using errcode = '55000';
  end if;
  insert into reflow_private.red_flag_reviews (assessment_id, pharmacist_id, pharmacist_name, licence_number, red_flags)
  select case_id, actor.id, actor.display_name, actor.licence_number, current_case #> '{intake,redFlags}'
  from public.app_users as actor where actor.id = console_actor
  on conflict (assessment_id) do update set pharmacist_id = excluded.pharmacist_id, pharmacist_name = excluded.pharmacist_name,
    licence_number = excluded.licence_number, reviewed_at = clock_timestamp(), red_flags = excluded.red_flags;
  return version_id;
end;
$$;

create or replace function public.approve_plan_version(version_id uuid, pharmacist_name text, licence_number text,
  console_actor uuid, case_id uuid, checked_case jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  current_case jsonb;
begin
  current_case := reflow_private.lock_console_case(version_id, case_id, console_actor, checked_case);
  if reflow_private.version_superseded(version_id) then
    raise exception 'A newer plan replaced this draft' using errcode = '55000';
  end if;
  if current_case ->> 'newerRedFlagCase' is not null or (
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
  if reflow_private.red_flag_since(auth.uid(), accepted.approved_at) then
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
      v.status = 'approved' and reflow_private.red_flag_since((select id from patient), v.approved_at) as held,
      jsonb_build_object(
      'id', v.id, 'version', v.version, 'pharmacist', v.pharmacist_name, 'scheduleKind', v.schedule_kind,
      'lines', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', l.id, 'medicineId', m.id, 'name', coalesce(m.active_ingredient, m.product_id),
          'productId', m.product_id, 'photo', m.keep_photo and m.photo_path is not null,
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

revoke execute on function reflow_private.version_superseded(uuid), reflow_private.red_flag_since(uuid, timestamptz),
  reflow_private.medicine_in_use(uuid), reflow_private.lock_console_case(uuid, uuid, uuid, jsonb),
  reflow_private.save_band_modes(uuid, jsonb),
  public.sign_console_plan_lines(uuid, uuid[], uuid, uuid, jsonb, text, jsonb),
  public.resolve_console_medicine(uuid, uuid, uuid, uuid, jsonb, jsonb, text, text, jsonb, jsonb, jsonb),
  public.review_draft_red_flags(uuid, uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.sign_console_plan_lines(uuid, uuid[], uuid, uuid, jsonb, text, jsonb),
  public.resolve_console_medicine(uuid, uuid, uuid, uuid, jsonb, jsonb, text, text, jsonb, jsonb, jsonb),
  public.review_draft_red_flags(uuid, uuid, uuid, jsonb) to service_role;
