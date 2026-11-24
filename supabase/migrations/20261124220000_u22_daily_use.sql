alter table public.alerts drop constraint alerts_type_check;
alter table public.alerts add constraint alerts_type_check check (type in (
  'sos', 'fall', 'seizure', 'glucoseOutOfRange', 'alarmingSymptom', 'breakFastOutOfRange',
  'lowSugarWarning', 'heartRateTooLow', 'wearingOff', 'missedDose', 'breakFastNoReading', 'wrongBoxPickup', 'lateDose'
)) not valid;
alter table public.alerts validate constraint alerts_type_check;

create table public.daily_check_ins (
  id uuid primary key,
  patient_id uuid not null references public.patients(id) on delete restrict,
  plan_version_id uuid not null references public.plan_versions(id) on delete cascade,
  occurred_at timestamptz not null,
  glucose_value numeric,
  glucose_unit text,
  symptoms text[] not null,
  broke_fast boolean not null,
  alert_id uuid unique references public.alerts(id) on delete cascade,
  acknowledged_at timestamptz,
  check ((glucose_value is null and glucose_unit is null) or (
    glucose_value is not null and glucose_unit is not null
    and glucose_value >= 0 and glucose_value < 'Infinity'::numeric and glucose_unit in ('mg/dL', 'mmol/L')
  )),
  check (array_position(symptoms, null) is null and symptoms <@ array['shaking', 'sweating', 'confusion', 'fainting']),
  check (glucose_value is not null or cardinality(symptoms) > 0 or broke_fast),
  check (acknowledged_at is null or alert_id is not null)
);
create index daily_check_ins_version on public.daily_check_ins (plan_version_id);
create index daily_check_ins_patient on public.daily_check_ins (patient_id, occurred_at desc, id);
alter table public.daily_check_ins enable row level security;
revoke all on public.daily_check_ins from public, anon, authenticated, service_role;

create function reflow_private.lock_daily_version(owner_id uuid, version_id uuid) returns boolean
language sql security definer set search_path = '' as $$
  select exists (
    select from public.plan_versions as version
    join public.plans as plan on plan.id = version.plan_id
    where version.id = version_id and plan.patient_id = owner_id and version.status = 'active'
    for share of version
  )
$$;

create function public.record_daily_check_in(
  entry_id uuid, owner_id uuid, version_id uuid, recorded_at timestamptz,
  reading_value numeric, reading_unit text, reported_symptoms text[], broke_fast boolean, alert_type text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  raised_id uuid;
  inserted_id uuid;
begin
  if not reflow_private.lock_daily_version(owner_id, version_id) then return false; end if;
  if alert_type is not null and alert_type not in (
    'glucoseOutOfRange', 'alarmingSymptom', 'breakFastOutOfRange', 'breakFastNoReading'
  ) then return false; end if;

  insert into public.daily_check_ins (
    id, patient_id, plan_version_id, occurred_at, glucose_value, glucose_unit, symptoms, broke_fast
  ) values (entry_id, owner_id, version_id, recorded_at, reading_value, reading_unit, reported_symptoms, broke_fast)
  on conflict (id) do nothing returning id into inserted_id;

  if inserted_id is null then
    return exists (select from public.daily_check_ins as entry where entry.id = entry_id and entry.patient_id = owner_id
      and entry.glucose_value is not distinct from reading_value and entry.glucose_unit is not distinct from reading_unit
      and entry.symptoms = reported_symptoms and entry.broke_fast = record_daily_check_in.broke_fast);
  end if;
  if alert_type is not null then
    insert into public.alerts (patient_id, plan_version_id, occurred_at, type, level)
    values (owner_id, version_id, recorded_at, alert_type,
      case when alert_type = 'breakFastNoReading' then 'amber'::public.alert_level else 'red'::public.alert_level end)
    returning id into raised_id;
    update public.daily_check_ins set alert_id = raised_id where id = inserted_id;
  end if;
  return true;
end;
$$;

create function public.record_daily_dose(
  owner_id uuid, version_id uuid, line_id uuid, occurrence_id uuid, recorded_at timestamptz, new_status text
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if new_status is null or new_status not in ('taken', 'not-taken')
    or not reflow_private.lock_daily_version(owner_id, version_id)
    or not exists (select from public.plan_lines as line
      where line.id = line_id and line.plan_version_id = version_id and line.kind = 'scheduled')
  then return false; end if;

  insert into public.dose_logs as log (plan_version_id, dose_id, occurred_at, status, source, taken_at)
  values (version_id, occurrence_id::text, recorded_at, new_status, 'patient',
    case when new_status = 'taken' then recorded_at end)
  on conflict (plan_version_id, dose_id) do update
    set occurred_at = excluded.occurred_at, status = excluded.status, source = excluded.source, taken_at = excluded.taken_at
    where (log.status, log.source) is distinct from (excluded.status, excluded.source);
  return true;
end;
$$;

create function public.patient_daily_details(version_id uuid, occurrence_ids text[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'logs', coalesce((select jsonb_agg(jsonb_build_object(
      'dose_id', log.dose_id, 'status', log.status, 'source', log.source, 'taken_at', log.taken_at
    )) from public.dose_logs as log where log.plan_version_id = version.id and log.dose_id = any(occurrence_ids)), '[]'::jsonb),
    'openAlert', (select entry.id from public.daily_check_ins as entry
      join public.alerts as alert on alert.id = entry.alert_id
      where entry.patient_id = plan.patient_id and alert.level = 'red' and entry.acknowledged_at is null
      order by entry.occurred_at desc, entry.id limit 1)
  )
  from public.plan_versions as version join public.plans as plan on plan.id = version.plan_id
  where version.id = version_id and version.status = 'active' and plan.patient_id = (select auth.uid())
$$;

create function public.acknowledge_daily_check_in(entry_id uuid) returns boolean
language sql security definer set search_path = '' as $$
  with acknowledged as (
    update public.daily_check_ins as entry set acknowledged_at = coalesce(entry.acknowledged_at, clock_timestamp())
    where entry.id = entry_id and entry.patient_id = (select auth.uid()) and entry.alert_id is not null
    returning entry.id
  ) select exists (select from acknowledged)
$$;

revoke execute on function reflow_private.lock_daily_version(uuid, uuid),
  public.record_daily_check_in(uuid, uuid, uuid, timestamptz, numeric, text, text[], boolean, text),
  public.record_daily_dose(uuid, uuid, uuid, uuid, timestamptz, text), public.patient_daily_details(uuid, text[]),
  public.acknowledge_daily_check_in(uuid) from public, anon, authenticated, service_role;
grant execute on function public.record_daily_check_in(uuid, uuid, uuid, timestamptz, numeric, text, text[], boolean, text),
  public.record_daily_dose(uuid, uuid, uuid, uuid, timestamptz, text) to service_role;
grant execute on function public.patient_daily_details(uuid, text[]), public.acknowledge_daily_check_in(uuid) to authenticated;

alter publication supabase_realtime add table public.dose_logs;
