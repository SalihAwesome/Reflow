alter table public.plan_versions
  add column schedule_kind text not null default 'ramadan'
  check (schedule_kind in ('ramadan', 'normal'));

create table reflow_private.ramadan_periods (
  fake boolean primary key,
  first_day date,
  last_day date,
  reason text,
  check ((first_day is not null and last_day >= first_day and last_day is not null and reason is null)
    or (first_day is null and last_day is null and nullif(btrim(reason), '') is not null))
);

insert into reflow_private.ramadan_periods (fake, reason)
values (false, 'The team has not confirmed the first and last days of Ramadan in Doha.');

create function reflow_private.ramadan_period(patient_id uuid)
returns reflow_private.ramadan_periods
language sql stable security definer set search_path = ''
as $$
  select period.*
  from public.patients as patient
  join reflow_private.ramadan_periods as period on period.fake = (
    patient.fake and exists (
      select from reflow_private.demo_seed as seed
      join public.pharmacies as pharmacy on pharmacy.id = seed.pharmacy_id and pharmacy.fake
      where seed.pharmacy_id = patient.pharmacy_id
    )
  )
  where patient.id = ramadan_period.patient_id and patient.city = 'Doha'
$$;

create function reflow_private.ramadan_summary(patient_id uuid, first_day date, last_day date)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'taken', count(*) filter (where log.status = 'taken'),
    'notTaken', count(*) filter (where log.status = 'not-taken'),
    'alerts', (
      select count(*) from public.alerts as alert
      where alert.patient_id = ramadan_summary.patient_id
        and (alert.occurred_at at time zone 'Asia/Qatar')::date between first_day and last_day
    )
  )
  from public.dose_logs as log
  join public.plan_versions as version on version.id = log.plan_version_id
  join public.plans as plan on plan.id = version.plan_id
  where plan.patient_id = ramadan_summary.patient_id and version.schedule_kind = 'ramadan'
    and (log.occurred_at at time zone 'Asia/Qatar')::date between first_day and last_day
$$;

create function public.ramadan_reports() returns jsonb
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
            'id', medicine.id, 'name', coalesce(medicine.active_ingredient, medicine.product_id),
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

create function public.approve_normal_schedule(source_version uuid, doses jsonb) returns uuid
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

revoke execute on function reflow_private.ramadan_period(uuid),
  reflow_private.ramadan_summary(uuid, date, date), public.ramadan_reports(),
  public.approve_normal_schedule(uuid, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.ramadan_reports(),
  public.approve_normal_schedule(uuid, jsonb) to authenticated;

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
    select v.status, jsonb_build_object(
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
    'approved', (select body from compiled where status = 'approved')
  ) from patient as p
$$;
