-- U11 adds a server-verified intake without changing the legacy patient RPC.
alter table reflow_private.patient_scan_intakes add column verified boolean not null default false;

-- A reservation outlives a failed HTTP upload or stage call. Once the medicine
-- owns the photo, D19's existing approval-time cleanup takes over.
create table reflow_private.scan_photo_uploads (
  path text primary key,
  patient_id uuid not null references public.patients(id) on delete cascade,
  expires_at timestamptz not null default (clock_timestamp() + interval '1 hour')
);
create index scan_photo_uploads_patient_expiry on reflow_private.scan_photo_uploads (patient_id, expires_at);
alter table reflow_private.scan_photo_uploads enable row level security;
revoke all on reflow_private.scan_photo_uploads from public, anon, authenticated, service_role;

create function public.reserve_scan_photos(expected_patient uuid, paths text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not reflow_private.patient_can_submit_case(expected_patient) or exists (
    select from unnest(paths) as path where split_part(path, '/', 1) is distinct from expected_patient::text
  ) then raise exception 'Invalid box photo reservation' using errcode = '42501'; end if;
  insert into reflow_private.scan_photo_uploads (patient_id, path)
  select expected_patient, path from unnest(paths) as path;
end;
$$;

create function public.scan_photos_to_clean(expected_patient uuid, completed_attempt text[]) returns text[]
language plpgsql security definer set search_path = '' as $$
begin
  update reflow_private.scan_photo_uploads set expires_at = clock_timestamp()
  where patient_id = expected_patient and path = any(completed_attempt);
  return array(
    select path from reflow_private.scan_photo_uploads
    where patient_id = expected_patient and expires_at <= clock_timestamp()
  );
end;
$$;

create function public.complete_scan_photo_cleanup(expected_patient uuid, paths text[]) returns void
language sql security definer set search_path = '' as $$
  delete from reflow_private.scan_photo_uploads
  where patient_id = expected_patient and path = any(paths) and expires_at <= clock_timestamp();
$$;

revoke execute on function public.reserve_scan_photos(uuid, text[]), public.scan_photos_to_clean(uuid, text[]),
  public.complete_scan_photo_cleanup(uuid, text[]) from public, anon, authenticated, service_role;
grant execute on function public.reserve_scan_photos(uuid, text[]), public.scan_photos_to_clean(uuid, text[]),
  public.complete_scan_photo_cleanup(uuid, text[]) to service_role;

create function reflow_private.discard_superseded_scan_photos() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.verified and old.id <> new.id and not exists (
    select from public.risk_assessments where id = old.id and patient_id = old.patient_id
  ) then
    with obsolete as (
      select medicine.id, medicine.photo_path from public.medicines as medicine
      where medicine.patient_id = old.patient_id and medicine.photo_path is not null
        and exists (
          select from jsonb_array_elements(old.selections) as entry(value)
          where (value ->> 'id')::uuid = medicine.id
        )
    ), detached as (
      update public.medicines as medicine set photo_path = null,
        missing_reasons = jsonb_set(medicine.missing_reasons, '{photo}', '"Scan was replaced before submission"')
      from obsolete where medicine.id = obsolete.id returning obsolete.photo_path
    )
    insert into reflow_private.scan_photo_uploads (patient_id, path, expires_at)
    select old.patient_id, photo_path, clock_timestamp() from detached on conflict (path) do nothing;
  end if;
  return new;
end;
$$;
revoke execute on function reflow_private.discard_superseded_scan_photos() from public, anon, authenticated, service_role;
create trigger discard_superseded_scan_photos before update of id on reflow_private.patient_scan_intakes
for each row execute function reflow_private.discard_superseded_scan_photos();

create function public.confirmed_scan_exists(expected_patient uuid, scan_id uuid, selections jsonb)
returns boolean language plpgsql stable security definer set search_path = '' as $$
declare
  previous jsonb;
begin
  select intake.selections into previous from reflow_private.patient_scan_intakes as intake
  where intake.patient_id = expected_patient and intake.id = scan_id and intake.verified
  union all
  select details.selections from reflow_private.patient_case_medicine_details as details
  join public.risk_assessments as assessment on assessment.id = details.assessment_id
  where assessment.id = scan_id and assessment.patient_id = expected_patient
  limit 1;
  if previous is null then return false; end if;
  if (select jsonb_agg(value - 'photoPath' order by position)
      from jsonb_array_elements(previous) with ordinality as entry(value, position))
     is distinct from
     (select jsonb_agg(value - 'photoPath' order by position)
      from jsonb_array_elements(selections) with ordinality as entry(value, position)) then
    raise exception 'The scan identifier already belongs to a different submission' using errcode = '23505';
  end if;
  return true;
end;
$$;

create function public.stage_confirmed_patient_scan(expected_patient uuid, scan_id uuid, selections jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  patient public.patients;
begin
  select * into patient from public.patients where id = expected_patient for update;
  if not found or not reflow_private.patient_can_submit_case(expected_patient) then
    raise exception 'Complete the patient profile and consent first' using errcode = '42501';
  end if;
  if public.confirmed_scan_exists(expected_patient, scan_id, selections) then return scan_id; end if;
  if scan_id is null or jsonb_typeof(selections) is distinct from 'array' or selections = '[]'::jsonb then
    raise exception 'A medicine answer is required' using errcode = '22023';
  end if;
  if exists (
    select from jsonb_to_recordset(selections) as entry(id uuid, "productId" text, answer text, result text, source text)
    where id is null or source is null or source not in ('camera', 'manual', 'cache')
      or (source = 'cache' and not patient.fake)
      or answer is null or answer not in ('yes', 'no', 'unreadable') or nullif(btrim(result), '') is null
      or (result = 'confirmed' and (answer <> 'yes' or nullif(btrim("productId"), '') is null))
  ) then
    raise exception 'Invalid medicine answer' using errcode = '22023';
  end if;
  perform 1 from reflow_private.scan_photo_uploads as upload
  where upload.patient_id = patient.id and upload.path in (
    select value ->> 'photoPath' from jsonb_array_elements(selections)
  ) for update;
  if exists (
    select from jsonb_array_elements(selections) as entry(value)
    where value ->> 'photoPath' is not null and not exists (
      select from reflow_private.scan_photo_uploads as upload
      where upload.patient_id = patient.id and upload.path = value ->> 'photoPath' and upload.expires_at > clock_timestamp()
    )
  ) then raise exception 'A box photo reservation expired' using errcode = '55000'; end if;

  insert into public.medicines (
    id, patient_id, product_id, active_ingredient, strength, form, times_per_day, frequency_source,
    photo_path, match_confidence, missing_reasons
  )
  select entry.id, patient.id, case when entry.result = 'confirmed' then entry."productId" end,
    entry.ingredient, entry."catalogStrength", entry.form, entry."timesPerDay",
    case when entry."timesPerDay" is not null then 'patient-entered'::public.frequency_source end,
    entry."photoPath", entry.confidence, jsonb_build_object(
      'product_id', entry.result, 'active_ingredient', 'Ingredient not confirmed',
      'strength', case when entry.strength is null then 'Strength not confirmed' else 'Patient-entered strength awaits review' end,
      'form', 'Dosage form not confirmed',
      'frequency', case when entry.frequency is null then 'Frequency not supplied' else 'Patient-entered frequency needs review' end,
      'photo', 'No box photo supplied', 'match_confidence', 'No confirmed AI confidence'
    )
  from jsonb_to_recordset(selections) as entry(
    id uuid, "productId" text, result text, ingredient text, "catalogStrength" text, form text, "timesPerDay" integer,
    "photoPath" text, confidence numeric, strength text, frequency text
  );

  insert into public.medicine_confirmations (patient_id, medicine_id, product_id, confirmed_at, reason)
  select patient.id, entry.id,
    case when entry.result = 'confirmed' then entry."productId" end,
    case when entry.result = 'confirmed' then clock_timestamp() end,
    case when entry.result <> 'confirmed' then entry.result end
  from jsonb_to_recordset(selections) as entry(id uuid, "productId" text, result text);

  insert into reflow_private.patient_scan_intakes as intake (patient_id, id, selections, verified)
  values (patient.id, scan_id, selections, true)
  on conflict (patient_id) do update set id = excluded.id, selections = excluded.selections, verified = true;
  delete from reflow_private.scan_photo_uploads as upload
  where upload.patient_id = patient.id and upload.path in (
    select value ->> 'photoPath' from jsonb_array_elements(selections)
  );
  return scan_id;
end;
$$;

revoke execute on function public.confirmed_scan_exists(uuid, uuid, jsonb),
  public.stage_confirmed_patient_scan(uuid, uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.confirmed_scan_exists(uuid, uuid, jsonb),
  public.stage_confirmed_patient_scan(uuid, uuid, jsonb) to service_role;

create function reflow_private.can_read_intake_box_photo(object_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.medicines as medicine
    join public.patients as patient on patient.id = medicine.patient_id
    join public.risk_assessments as assessment on assessment.patient_id = patient.id
    join reflow_private.patient_case_medicine_details as details on details.assessment_id = assessment.id
    where medicine.photo_path = object_name and reflow_private.at_pharmacy(patient.pharmacy_id)
      and details.selections @> jsonb_build_array(jsonb_build_object('id', medicine.id))
  );
$$;
revoke execute on function reflow_private.can_read_intake_box_photo(text) from public, anon, authenticated, service_role;
grant execute on function reflow_private.can_read_intake_box_photo(text) to authenticated;
create policy box_photo_intake_review on storage.objects for select to authenticated
using (bucket_id = 'box-photos' and reflow_private.can_read_intake_box_photo(name));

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
          else to_jsonb(medicine.product_id)
        end,
        'strengthEntered', intake.verified and coalesce(jsonb_typeof(entry.value -> 'strength') = 'string', false),
        'medicine', case when medicine.id is not null then to_jsonb(medicine) end,
        'confirmation', case when latest.product_id is not null then jsonb_build_object(
          'productId', latest.product_id, 'confirmedAt', latest.confirmed_at
        ) end
      ) order by position)
      from jsonb_array_elements(intake.selections) with ordinality as entry(value, position)
      left join public.medicines as medicine on intake.verified and medicine.patient_id = intake.patient_id
        and medicine.id = (entry.value ->> 'id')::uuid
      left join lateral (
        select record.product_id, record.confirmed_at from public.medicine_confirmations as record
        where record.patient_id = medicine.patient_id and record.medicine_id = medicine.id
        order by record.recorded_at desc, record.id desc limit 1
      ) as latest on true
    ),
    'submitted', exists (select from public.risk_assessments where id = intake.id and patient_id = auth.uid())
  )
  from reflow_private.patient_scan_intakes as intake
  join public.patients as profile on profile.id = intake.patient_id
  where intake.patient_id = auth.uid() and reflow_private.patient_can_submit_case(auth.uid());
$$;

create or replace function public.stage_patient_scan(expected_patient uuid, selections jsonb) returns uuid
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
  values (patient.id, (
    select jsonb_agg(jsonb_build_object('id', value -> 'id', 'productId', value -> 'productId',
      'source', value -> 'source', 'strength', value -> 'strength', 'frequency', value -> 'frequency') order by position)
    from jsonb_array_elements(selections) with ordinality as entry(value, position)
  ))
  on conflict (patient_id) do update set id = excluded.id, selections = excluded.selections, verified = false
  returning id into intake_id;
  return intake_id;
end;
$$;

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
