create table reflow_private.patient_scan_intakes (
  patient_id uuid primary key references public.patients (id) on delete cascade,
  id uuid not null unique default gen_random_uuid(),
  selections jsonb not null check (jsonb_typeof(selections) = 'array' and selections <> '[]'::jsonb)
);
alter table reflow_private.patient_scan_intakes enable row level security;
revoke all on reflow_private.patient_scan_intakes from public, anon, authenticated, service_role;

alter table public.risk_assessments
  add column case_intake jsonb check (jsonb_typeof(case_intake) = 'object'),
  add column plan_version_id uuid references public.plan_versions (id) on delete set null;
create index risk_assessments_plan_version on public.risk_assessments (plan_version_id);

create table reflow_private.patient_case_medicine_details (
  assessment_id uuid primary key references public.risk_assessments (id) on delete cascade,
  selections jsonb not null check (jsonb_typeof(selections) = 'array')
);
alter table reflow_private.patient_case_medicine_details enable row level security;
revoke all on reflow_private.patient_case_medicine_details from public, anon, authenticated, service_role;

create function reflow_private.patient_can_submit_case(patient uuid) returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select from public.patients as profile
    join public.app_users as account on account.id = profile.id and account.role = 'patient'
    where profile.id = patient and profile.pharmacy_id is not null
      and profile.age_years is not null and profile.weight_kg is not null
      and (reflow_private.latest_patient_consent(patient, 'onboarding-data')).granted is true
      and (reflow_private.latest_patient_consent(patient, 'box-photo-retention')).granted is not null
  );
$$;
revoke execute on function reflow_private.patient_can_submit_case(uuid) from public, anon, authenticated, service_role;

create function public.stage_patient_scan(expected_patient uuid, selections jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  patient public.patients;
  intake_id uuid;
begin
  select * into patient from public.patients where id = auth.uid() and id = expected_patient for update;
  if not found or not reflow_private.patient_can_submit_case(patient.id) then
    raise exception 'Complete the patient profile and consent first' using errcode = '42501';
  end if;

  if jsonb_typeof(selections) is distinct from 'array' or selections = '[]'::jsonb then
    raise exception 'A medicine selection is required' using errcode = '22023';
  end if;
  if exists (
    select from jsonb_to_recordset(selections) as entry(id uuid, "productId" text, source text)
    where id is null or nullif(btrim("productId"), '') is null or source is null
      or source not in ('camera', 'manual', 'cache', 'simulation')
      or (source in ('cache', 'simulation') and not patient.fake)
  ) or jsonb_array_length(selections) <> (
    select count(distinct id) from jsonb_to_recordset(selections) as entry(id uuid)
  ) then
    raise exception 'Invalid medicine selection' using errcode = '22023';
  end if;

  insert into reflow_private.patient_scan_intakes (patient_id, selections)
  values (patient.id, selections)
  on conflict (patient_id) do update set id = excluded.id, selections = excluded.selections
  returning id into intake_id;
  return intake_id;
end;
$$;

create function public.patient_scan_intake() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', intake.id,
    'selections', (
      select jsonb_agg(jsonb_build_object('id', value -> 'id', 'productId', value -> 'productId') order by position)
      from jsonb_array_elements(intake.selections) with ordinality as entry(value, position)
    ),
    'submitted', exists (select from public.risk_assessments where id = intake.id and patient_id = auth.uid())
  )
  from reflow_private.patient_scan_intakes as intake
  where intake.patient_id = auth.uid() and reflow_private.patient_can_submit_case(auth.uid());
$$;

-- The web server validates the IDF-DAR answers and runs the pure engine.
-- A patient session cannot supply a risk category or a draft to this RPC.
create function public.submit_patient_case(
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
    or patient.pharmacy_id is distinct from expected_pharmacy then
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

  insert into public.medicines (id, patient_id, product_id, missing_reasons)
  select entry.id, patient.id, entry."productId", jsonb_build_object(
    'active_ingredient', 'Medicine match awaits confirmation',
    'strength', 'Strength awaits confirmation',
    'form', 'Form awaits confirmation',
    'frequency', 'Frequency awaits confirmation',
    'photo', 'Box photo persistence belongs to U11',
    'match_confidence', 'Medicine match awaits confirmation'
  )
  from jsonb_to_recordset(intake.selections) as entry(id uuid, "productId" text);

  if draft is not null then
    select id into patient_plan from public.plans where patient_id = patient.id
    order by created_at desc, id desc limit 1;
    if patient_plan is null then
      insert into public.plans (patient_id) values (patient.id) returning id into patient_plan;
    end if;
    select coalesce(max(version), 0) + 1 into next_version from public.plan_versions where plan_id = patient_plan;
    insert into public.plan_versions (plan_id, version, fasting)
    values (patient_plan, next_version, draft -> 'fasting') returning id into draft_id;
    -- U11 will supply durable product confirmations. The U18 intake is provisional.
    insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, reason)
    select patient.id, draft_id, line."medicineId", 'unscheduled', line.reason
    from jsonb_to_recordset(draft -> 'lines') as line("medicineId" uuid, reason text);
  end if;

  insert into public.risk_assessments (id, patient_id, assessed_at, category, score, reason, case_intake, plan_version_id)
  values (
    intake.id, patient.id, clock_timestamp(), (assessment ->> 'category')::public.risk_category,
    (assessment ->> 'score')::numeric, assessment ->> 'reason',
    (assessment - array['category', 'score', 'reason', 'factors', 'conditions'])
      || jsonb_build_object('medicineProductIds', (
        select jsonb_agg(value -> 'productId' order by position)
        from jsonb_array_elements(intake.selections) with ordinality as entry(value, position)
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

create function public.patient_waiting_case() returns jsonb
language sql stable security definer set search_path = ''
as $$
  -- Construct a patient projection from risk metadata and catalog ids only.
  -- Pharmacists continue to see the full plan through view_plan.
  select case when version.status is null or version.status = 'draft' then jsonb_build_object(
    'id', assessment.id,
    'status', case when version.status = 'draft' then 'draft' else 'review' end,
    'category', assessment.category,
    'redFlags', assessment.case_intake -> 'redFlags',
    'fastAnyway', assessment.case_intake -> 'fastAnyway',
    'medicineProductIds', assessment.case_intake -> 'medicineProductIds'
  ) end
  from public.risk_assessments as assessment
  left join public.plan_versions as version on version.id = assessment.plan_version_id
  where assessment.patient_id = auth.uid() and assessment.case_intake is not null
    and exists (select from public.app_users where id = auth.uid() and role = 'patient')
  order by assessment.assessed_at desc, assessment.id desc limit 1;
$$;

create function public.view_patient_case_medicine_details(case_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select details.selections
  from reflow_private.patient_case_medicine_details as details
  join public.risk_assessments as assessment on assessment.id = details.assessment_id
  join public.patients as patient on patient.id = assessment.patient_id
  where assessment.id = case_id and (
    reflow_private.is_admin() or reflow_private.at_pharmacy(patient.pharmacy_id)
  );
$$;

revoke execute on function public.stage_patient_scan(uuid, jsonb) from public, anon, authenticated, service_role;
revoke execute on function public.patient_scan_intake() from public, anon, authenticated, service_role;
revoke execute on function public.submit_patient_case(uuid, uuid, uuid, jsonb, jsonb) from public, anon, authenticated, service_role;
revoke execute on function public.patient_waiting_case() from public, anon, authenticated, service_role;
revoke execute on function public.view_patient_case_medicine_details(uuid) from public, anon, authenticated, service_role;
grant execute on function public.stage_patient_scan(uuid, jsonb) to authenticated;
grant execute on function public.patient_scan_intake() to authenticated;
grant execute on function public.submit_patient_case(uuid, uuid, uuid, jsonb, jsonb) to service_role;
grant execute on function public.patient_waiting_case() to authenticated;
grant execute on function public.view_patient_case_medicine_details(uuid) to authenticated;
