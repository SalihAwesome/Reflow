-- The switch back to normal times waits while a red flag sent after the last approval is not reviewed.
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
  -- A red flag case has no draft version until a pharmacist reviews it. Intake takes the patient lock.
  if reflow_private.red_flag_since(patient.id, source.approved_at) then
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
        or medicine.frequency_source is distinct from 'pharmacist-confirmed'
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
