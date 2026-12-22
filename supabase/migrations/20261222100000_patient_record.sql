-- Dose history, undo, the medicines a new plan would replace, and the pharmacy's phone number.
-- Everything here is new or adds to a result, so the app that is live before this release keeps working.

-- The accounts that every demo visitor shares.
create function reflow_private.is_demo_account(account uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from reflow_private.demo_seed as seed
    cross join jsonb_array_elements(coalesce(seed.snapshot -> 'accounts', '[]'::jsonb)) as shared
    where shared ->> 'id' = account::text
  );
$$;

-- "I understand" does not solve a red alert, so the patient keeps seeing it until the pharmacy closes it.
create or replace function public.monitor_viewer() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', viewer.id, 'role', viewer.role, 'alerts', coalesce((
    select jsonb_agg(jsonb_build_object('id', alert.id, 'occurredAt', alert.occurred_at, 'type', alert.type, 'level', alert.level,
      'slot', alert.monitor_slot, 'simulated', alert.monitor_simulated, 'status', alert.status,
      'patientName', case when viewer.role = 'caregiver' then account.display_name end,
      'acknowledged', seen.acknowledged)
      order by alert.occurred_at desc, alert.id)
    from public.alerts as alert join public.app_users as account on account.id = alert.patient_id
    cross join lateral (select exists (select from reflow_private.monitor_acknowledgements as entry where entry.alert_id = alert.id)
      or reflow_private.monitor_existing_ack(alert.id, alert.patient_id) as acknowledged) as seen
    where reflow_private.in_patient_circle(alert.patient_id)
      and (alert.status = 'open' or (viewer.role = 'patient' and alert.level in ('red','amber')))
      and (viewer.role <> 'patient' or not seen.acknowledged or (alert.status = 'open' and alert.level = 'red'))
  ), '[]'::jsonb)) from public.app_users as viewer where viewer.id = (select auth.uid())
    and viewer.role in ('patient','caregiver','pharmacist')
$$;

-- The board says whether a plan is active, so a patient without one does not show as on track.
create or replace function public.monitor_board() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', account.display_name, 'fake', p.fake,
    'phone', case when identity.phone_confirmed_at is not null and identity.phone ~ '^\+?[0-9]{6,15}$' then identity.phone end,
    'email', case when identity.email_confirmed_at is not null then identity.email end,
    'caseId', (select assessment.id from public.risk_assessments as assessment
      join public.plan_versions as version on version.id = assessment.plan_version_id and version.status = 'active'
      where assessment.patient_id = p.id and assessment.case_intake is not null
      order by assessment.assessed_at desc, assessment.id limit 1),
    'hasPlan', exists (select from public.plans as plan join public.plan_versions as version on version.plan_id = plan.id
      where plan.patient_id = p.id and version.status = 'active'),
    'alerts', coalesce((select jsonb_agg(jsonb_build_object('id', entry.id, 'occurredAt', entry.occurred_at, 'type', entry.type,
      'level', entry.level, 'slot', entry.monitor_slot, 'simulated', entry.monitor_simulated, 'status', entry.status,
      'note', (select note.note from reflow_private.monitor_close_notes as note where note.alert_id = entry.id))
      order by entry.occurred_at desc, entry.id) from (
        select * from public.alerts as alert where alert.patient_id = p.id and alert.status = 'open'
        union all
        (select * from public.alerts as alert where alert.patient_id = p.id and alert.status = 'closed'
          order by alert.occurred_at desc limit 10)
      ) as entry), '[]'::jsonb)
  ) order by account.display_name, p.id), '[]'::jsonb)
  from public.patients as p join public.app_users as account on account.id = p.id
  left join auth.users as identity on identity.id = p.id
  where reflow_private.at_pharmacy(p.pharmacy_id)
$$;

-- Undo removes the row. A row with the status 'pending' would stop monitor_closed_dose from reporting a missed dose.
create function public.clear_daily_dose(owner_id uuid, version_id uuid, occurrence_id uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not reflow_private.lock_daily_version(owner_id, version_id) then return false; end if;
  delete from public.dose_logs where plan_version_id = version_id and dose_id = occurrence_id::text and source = 'patient';
  return true;
end;
$$;

-- One reader for the patient's history and report, the caregiver's view of today and the pharmacist's recent record.
-- A dose that nobody recorded has no row, so the app compares these logs with the doses it expects from each version.
create function public.patient_record(target_patient uuid, since timestamptz) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'patientId', patient.id, 'name', account.display_name, 'city', patient.city, 'fake', patient.fake,
    'versions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'acceptedAt', coalesce(version.monitor_accepted_at, version.accepted_at),
        'endedAt', coalesce(version.monitor_ended_at, version.ended_at),
        'plan', jsonb_build_object('id', version.id, 'version', version.version, 'pharmacist', version.pharmacist_name,
          'scheduleKind', version.schedule_kind, 'lines', coalesce((
            select jsonb_agg(jsonb_build_object(
              'id', line.id, 'medicineId', medicine.id,
              'name', concat_ws(' ', coalesce(medicine.active_ingredient, medicine.product_id), medicine.strength),
              'productId', medicine.product_id, 'photo', false, 'kind', line.kind, 'slot', line.slot, 'timing', line.timing,
              'quantity', line.dose_quantity, 'unit', line.dose_unit
            ) order by line.id)
            from public.plan_lines as line
            join public.medicines as medicine on (medicine.id, medicine.patient_id) = (line.medicine_id, line.patient_id)
            where line.plan_version_id = version.id
          ), '[]'::jsonb))
      ) order by version.accepted_at, version.id)
      from public.plans as plan join public.plan_versions as version on version.plan_id = plan.id
      where plan.patient_id = patient.id and version.status in ('active', 'ended') and version.accepted_at is not null
        and (version.ended_at is null or coalesce(version.monitor_ended_at, version.ended_at) >= since)
    ), '[]'::jsonb),
    'logs', coalesce((
      select jsonb_agg(jsonb_build_object('dose_id', log.dose_id, 'status', log.status, 'taken_at', log.taken_at) order by log.occurred_at)
      from public.dose_logs as log
      join public.plan_versions as version on version.id = log.plan_version_id
      join public.plans as plan on plan.id = version.plan_id
      where plan.patient_id = patient.id and log.source = 'patient' and log.occurred_at >= since - interval '1 day'
    ), '[]'::jsonb),
    -- A caregiver sees alerts, not readings. The patient agreed to share only the plan, its doses and the alerts.
    'checkIns', case when viewer.role <> 'caregiver' then coalesce((
      select jsonb_agg(jsonb_build_object('id', entry.id, 'occurredAt', entry.occurred_at, 'value', entry.glucose_value,
        'unit', entry.glucose_unit, 'symptoms', entry.symptoms, 'brokeFast', entry.broke_fast) order by entry.occurred_at desc, entry.id)
      from public.daily_check_ins as entry where entry.patient_id = patient.id and entry.occurred_at >= since
    ), '[]'::jsonb) end
  )
  from public.patients as patient
  join public.app_users as account on account.id = patient.id
  join public.app_users as viewer on viewer.id = (select auth.uid())
  where patient.id = target_patient and (
    reflow_private.in_patient_circle(patient.id)
    -- Anyone can open the demo pharmacist, so that account reads the record of the demo patients only.
    or (reflow_private.at_pharmacy(patient.pharmacy_id)
      and (not reflow_private.is_demo_account(viewer.id) or reflow_private.is_demo_account(patient.id)))
  );
$$;

-- The medicines the patient takes now. The patient starts from this list when something changes,
-- and the pharmacist sees which of them a new plan leaves out.
create function reflow_private.active_medicines(owner uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('productId', medicine.product_id, 'strength', medicine.strength,
    'timesPerDay', medicine.times_per_day,
    'name', concat_ws(' ', coalesce(medicine.active_ingredient, medicine.product_id), medicine.strength)) order by medicine.id), '[]'::jsonb)
  from public.medicines as medicine
  where medicine.patient_id = owner and exists (
    select from public.plan_lines as line join public.plan_versions as version on version.id = line.plan_version_id
    where line.medicine_id = medicine.id and version.status = 'active'
  );
$$;

create function public.patient_current_medicines() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select reflow_private.active_medicines(id) from public.patients where id = (select auth.uid());
$$;

create function public.console_current_medicines(case_id uuid) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select reflow_private.active_medicines(patient.id)
  from public.risk_assessments as assessment join public.patients as patient on patient.id = assessment.patient_id
  where assessment.id = case_id and reflow_private.at_pharmacy(patient.pharmacy_id);
$$;

-- Null until an admin adds the real number, so the app never shows an invented one.
alter table public.pharmacies add column phone text check (phone ~ '^\+?[0-9]{6,15}$');

create function public.patient_pharmacy() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('name', pharmacy.name, 'phone', pharmacy.phone)
  from public.patients as patient join public.pharmacies as pharmacy on pharmacy.id = patient.pharmacy_id
  where patient.id = (select auth.uid());
$$;

create function public.admin_pharmacies() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when reflow_private.is_admin() then coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'phone', phone) order by name, id) from public.pharmacies
  ), '[]'::jsonb) end;
$$;

create function public.set_pharmacy_phone(pharmacy uuid, new_phone text) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not reflow_private.is_admin() then
    raise exception 'Only an admin can set the pharmacy phone' using errcode = '42501';
  end if;
  update public.pharmacies set phone = nullif(btrim(new_phone), '') where id = pharmacy;
  return found;
end;
$$;

revoke execute on function reflow_private.is_demo_account(uuid), reflow_private.active_medicines(uuid),
  public.clear_daily_dose(uuid, uuid, uuid), public.patient_record(uuid, timestamptz), public.patient_current_medicines(),
  public.console_current_medicines(uuid), public.patient_pharmacy(), public.admin_pharmacies(), public.set_pharmacy_phone(uuid, text) from public, anon, authenticated, service_role;
grant execute on function public.clear_daily_dose(uuid, uuid, uuid) to service_role;
grant execute on function public.patient_record(uuid, timestamptz), public.patient_current_medicines(),
  public.console_current_medicines(uuid), public.patient_pharmacy(), public.admin_pharmacies(), public.set_pharmacy_phone(uuid, text) to authenticated;
