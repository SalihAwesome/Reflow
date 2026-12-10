alter table public.patients add column sex text check (sex in ('female', 'male'));

create or replace function reflow_private.onboarding_patient_row(patient public.patients) returns jsonb
language sql immutable strict set search_path = ''
as $$
  select jsonb_build_object(
    'id', patient.id, 'language', patient.language, 'city', patient.city,
    'sex', patient.sex, 'ageYears', patient.age_years, 'weightKg', patient.weight_kg, 'pharmacyId', patient.pharmacy_id
  );
$$;

drop function public.save_patient_onboarding(text, text, integer, numeric, uuid, boolean, boolean, uuid, uuid);

create function public.save_patient_onboarding(
  profile_language text, profile_city text, profile_age integer, profile_weight numeric,
  selected_pharmacy uuid, data_consent boolean, keep_box_photos boolean, expected_photo_consent uuid,
  expected_patient uuid, profile_sex text default null
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  patient_account public.app_users;
  saved_patient public.patients;
  previous_photo_consent public.patient_consents;
begin
  -- Reset locks the seed before the patient and account rows.
  perform from reflow_private.demo_seed where singleton for share;
  -- Lock the account even when the patient row has not been created yet.
  select * into patient_account from public.app_users
  where id = auth.uid() and role = 'patient' for update;
  if not found or patient_account.id is distinct from expected_patient then
    raise exception 'Only a patient can save their profile' using errcode = '42501';
  end if;

  if profile_language is null or profile_language not in ('en', 'ar')
     or profile_city is distinct from 'Doha' or profile_age is null or profile_age < 0
     or profile_weight is null or profile_weight <= 0 or profile_weight >= 'Infinity'::numeric
     or data_consent is distinct from true or keep_box_photos is null then
    raise exception 'A valid profile and both consent choices are required' using errcode = '22023';
  end if;
  if not exists (select from reflow_private.onboarding_pharmacies(patient_account.fake)
                 where id = selected_pharmacy) then
    raise exception 'Select a pharmacy from the list' using errcode = '22023';
  end if;

  previous_photo_consent := reflow_private.latest_patient_consent(patient_account.id, 'box-photo-retention');
  if previous_photo_consent.granted is distinct from keep_box_photos
     and previous_photo_consent.id is distinct from expected_photo_consent then
    raise exception 'The photo choice changed while this form was open' using errcode = '40001';
  end if;

  insert into public.patients (id, pharmacy_id, language, city, age_years, age_reason, weight_kg, weight_reason, fake, sex)
  values (patient_account.id, selected_pharmacy, profile_language, profile_city,
    profile_age, 'Provided by the patient', profile_weight, 'Provided by the patient', patient_account.fake, profile_sex)
  on conflict (id) do update set pharmacy_id = excluded.pharmacy_id, language = excluded.language,
    city = excluded.city, age_years = excluded.age_years, age_reason = excluded.age_reason,
    weight_kg = excluded.weight_kg, weight_reason = excluded.weight_reason,
    sex = coalesce(excluded.sex, patients.sex)
  returning * into saved_patient;

  if previous_photo_consent.granted is distinct from keep_box_photos then
    -- Align photos still attached to medicines with the patient's new decision.
    -- Approval still owns deletion, so an already-detached photo is never recreated.
    update public.medicines set keep_photo = keep_box_photos
    where patient_id = patient_account.id and photo_path is not null
      and keep_photo is distinct from keep_box_photos;
  end if;

  insert into public.patient_consents (patient_id, kind, granted, recorded_at)
  select patient_account.id, choice.kind, choice.granted, clock_timestamp()
  from (values ('onboarding-data', data_consent), ('box-photo-retention', keep_box_photos)) as choice(kind, granted)
  where (reflow_private.latest_patient_consent(patient_account.id, choice.kind)).granted is distinct from choice.granted;

  return reflow_private.onboarding_patient_row(saved_patient);
end;
$$;

revoke execute on function public.save_patient_onboarding(text, text, integer, numeric, uuid, boolean, boolean, uuid, uuid, text)
from public, anon, authenticated, service_role;
grant execute on function public.save_patient_onboarding(text, text, integer, numeric, uuid, boolean, boolean, uuid, uuid, text) to authenticated;

create or replace function public.submit_patient_case(
  expected_patient uuid, expected_pharmacy uuid, expected_intake uuid, assessment jsonb, draft jsonb
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  patient public.patients;
  intake reflow_private.patient_scan_intakes;
  existing_case jsonb;
  patient_plan uuid;
  next_version integer;
  draft_id uuid;
begin
  if jsonb_typeof(assessment -> 'redFlags') is distinct from 'array'
    or jsonb_typeof(assessment -> 'fastAnyway') is distinct from 'boolean' then
    raise exception 'A case requires red flags and a fast-anyway choice' using errcode = '22023';
  end if;

  select * into patient from public.patients where id = expected_patient for update;
  if not found or not reflow_private.patient_can_submit_case(patient.id)
    or patient.pharmacy_id is distinct from expected_pharmacy
    or (assessment ? 'sex' and patient.sex is distinct from (assessment ->> 'sex')) then
    raise exception 'The patient profile changed' using errcode = '23505';
  end if;

  -- The intake id also makes retries safe after the client loses a response.
  select case_intake into existing_case from public.risk_assessments
  where id = expected_intake and patient_id = patient.id;
  if found then
    if existing_case -> 'answers' is not distinct from assessment -> 'answers'
      and existing_case -> 'fastAnyway' is not distinct from assessment -> 'fastAnyway' then
      return expected_intake;
    end if;
    raise exception 'This intake was already submitted with different answers' using errcode = '23505';
  end if;
  select * into intake from reflow_private.patient_scan_intakes
  where patient_id = patient.id and id = expected_intake;
  if not found then
    raise exception 'The medicine selection changed' using errcode = '23505';
  end if;

  if (assessment -> 'redFlags' <> '[]'::jsonb and (
      draft is not null or (assessment ->> 'fastAnyway')::boolean
    )) or (draft is not null and (
      draft ->> 'status' is distinct from 'draft' or draft -> 'fake' is distinct from to_jsonb(patient.fake)
    )) then
    raise exception 'Invalid case state' using errcode = '22023';
  end if;

  if not intake.verified then
    insert into public.medicines (id, patient_id, product_id, missing_reasons)
    select entry.id, patient.id, entry."productId", jsonb_build_object(
      'active_ingredient', 'Medicine match awaits confirmation',
      'strength', 'Strength awaits confirmation',
      'form', 'Form awaits confirmation',
      'frequency', 'Frequency awaits confirmation',
      'photo', 'No box photo was saved for this intake',
      'match_confidence', 'Medicine match awaits confirmation'
    )
    from jsonb_to_recordset(intake.selections) as entry(id uuid, "productId" text);
  end if;

  if draft is not null then
    select id into patient_plan from public.plans where patient_id = patient.id
    order by created_at desc, id desc limit 1;
    if patient_plan is null then
      insert into public.plans (patient_id) values (patient.id) returning id into patient_plan;
    end if;
    select coalesce(max(version), 0) + 1 into next_version from public.plan_versions where plan_id = patient_plan;
    insert into public.plan_versions (plan_id, version, fasting)
    values (patient_plan, next_version, draft -> 'fasting') returning id into draft_id;
    insert into public.rules (id, version, drug_class, logic, source, status, reason)
    select entry ->> 'id', entry ->> 'version', entry ->> 'drugClass', entry,
      entry ->> 'source', 'clinical-draft', entry ->> 'reason'
    from jsonb_array_elements(coalesce(draft -> 'rules', '[]'::jsonb)) as rules(entry)
    where entry ->> 'status' = 'clinical-draft'
    on conflict (id, version) do nothing;

    insert into public.plan_lines (
      patient_id, plan_version_id, medicine_id, kind, slot, timing, dose_quantity, dose_unit,
      labels, rule_id, rule_version, reason, warning_template_ids, frequency_source, requires_prescriber
    )
    select patient.id, draft_id, (line ->> 'medicineId')::uuid,
      coalesce(line ->> 'kind', 'unscheduled')::public.line_kind,
      (line ->> 'slot')::public.slot_id, line -> 'timing',
      (line #>> '{dose,quantity}')::numeric, line #>> '{dose,unit}',
      case when jsonb_typeof(line -> 'labels') = 'array' then
        array(select label::public.label_id from jsonb_array_elements_text(line -> 'labels') as labels(label))
      end, line #>> '{rule,ruleId}', line #>> '{rule,ruleVersion}', line ->> 'reason',
      array(select warning from jsonb_array_elements_text(coalesce(line -> 'warnings', '[]'::jsonb)) as warnings(warning)),
      (line ->> 'frequencySource')::public.frequency_source,
      coalesce(line ->> 'kind' = 'waiting-for-prescriber', false)
    from jsonb_array_elements(draft -> 'lines') as lines(line);
  end if;

  insert into public.risk_assessments (id, patient_id, assessed_at, category, score, reason, case_intake, plan_version_id)
  values (
    intake.id, patient.id, clock_timestamp(), (assessment ->> 'category')::public.risk_category,
    (assessment ->> 'score')::numeric, assessment ->> 'reason',
    (assessment - array['category', 'score', 'reason', 'factors', 'conditions'])
      || jsonb_build_object('medicineProductIds', (
        select coalesce(jsonb_agg(value -> 'productId' order by position), '[]'::jsonb)
        from jsonb_array_elements(intake.selections) with ordinality as entry(value, position)
        where jsonb_typeof(value -> 'productId') = 'string'
          and (not intake.verified or value ->> 'result' = 'confirmed')
      )),
    draft_id
  );
  insert into reflow_private.patient_case_medicine_details (assessment_id, selections)
  values (intake.id, intake.selections);
  insert into public.risk_factors (assessment_id, factor_id, points)
  select intake.id, factor.id, factor.points
  from jsonb_to_recordset(assessment -> 'factors') as factor(id text, points numeric);
  update public.patients set conditions = array(
    select value from jsonb_array_elements_text(assessment -> 'conditions')
  ) where id = patient.id;
  return intake.id;
end;
$$;
