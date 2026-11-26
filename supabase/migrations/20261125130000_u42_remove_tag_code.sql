-- Stop producing hardware-only dose times and alerts. Historical patient
-- entries keep their original source and time.
alter table public.dose_logs
  drop constraint dose_logs_source_check,
  add constraint dose_logs_source_check check (source = 'patient') not valid;
delete from public.dose_logs where source = 'tag';
alter table public.dose_logs
  drop column inferred_at,
  validate constraint dose_logs_source_check;

-- Keep this exclusion independent of the alert allowlist so other units can
-- add alert types without re-enabling this retired event.
alter table public.alerts
  add constraint alerts_no_box_pickup check (type <> 'wrongBoxPickup') not valid;
delete from public.alerts where type = 'wrongBoxPickup';
alter table public.alerts validate constraint alerts_no_box_pickup;

drop policy tags_select on public.tags;
drop policy tag_events_select on public.tag_events;
drop policy tag_bindings_select on public.tag_bindings;

drop table public.tag_events;
drop table public.tag_bindings;
drop table public.tags;

-- Keep the existing reset privileges and remove its references to retired tables.
create or replace function public.reset_demo() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  seed reflow_private.demo_seed;
  patient_ids uuid[];
  version_ids uuid[];
  restored_users integer;
begin
  if not reflow_private.is_admin() then
    raise exception 'Only an admin can reset the demo' using errcode = '42501';
  end if;

  select * into seed from reflow_private.demo_seed where singleton for update;
  if not found or not exists (
    select from public.pharmacies where id = seed.pharmacy_id and fake
  ) then
    raise exception 'Demo pharmacy is not seeded' using errcode = '55000';
  end if;

  select coalesce(array_agg(patient.id), '{}'::uuid[]) into patient_ids
  from (
    select id from public.patients where pharmacy_id = seed.pharmacy_id and fake for update
  ) as patient;
  select coalesce(array_agg(version.id), '{}'::uuid[]) into version_ids
  from public.plan_versions as version
  join public.plans as plan on plan.id = version.plan_id
  where plan.patient_id = any(patient_ids);

  -- The FKs restrict deletes. Remove dependent demo rows before the patient rows.
  delete from public.dose_logs where plan_version_id = any(version_ids);
  delete from public.band_summaries where plan_version_id = any(version_ids);
  delete from public.band_events where plan_version_id = any(version_ids);
  delete from public.alerts where plan_version_id = any(version_ids);
  delete from public.plan_edits where plan_version_id = any(version_ids);
  delete from public.plan_lines where plan_version_id = any(version_ids);
  delete from public.plan_versions where id = any(version_ids);
  delete from public.plans where patient_id = any(patient_ids);
  delete from public.medicine_confirmations where patient_id = any(patient_ids);
  delete from public.medicines where patient_id = any(patient_ids);
  delete from public.risk_factors where assessment_id in (
    select id from public.risk_assessments where patient_id = any(patient_ids)
  );
  delete from public.risk_assessments where patient_id = any(patient_ids);
  delete from public.caregiver_links where patient_id = any(patient_ids);
  delete from public.patient_consents where patient_id = any(patient_ids);
  delete from public.push_subscriptions where user_id = any(patient_ids);
  delete from public.patients where id = any(patient_ids);

  update public.pharmacies set name = seed.snapshot #>> '{pharmacy,name}'
  where id = seed.pharmacy_id and fake;
  if not found then
    raise exception 'Demo pharmacy is not seeded' using errcode = '55000';
  end if;

  -- Keep the account IDs and existing Auth sessions while restoring the profiles.
  insert into public.app_users
  select * from jsonb_populate_recordset(null::public.app_users, seed.snapshot -> 'users')
  on conflict (id) do update set display_name = excluded.display_name, licence_number = excluded.licence_number
    where app_users.fake and app_users.role = excluded.role
      and app_users.pharmacy_id is not distinct from excluded.pharmacy_id;
  get diagnostics restored_users = row_count;
  if restored_users <> jsonb_array_length(seed.snapshot -> 'users') then
    raise exception 'Demo accounts conflict with existing accounts' using errcode = '55000';
  end if;

  insert into public.patients select * from jsonb_populate_record(null::public.patients, seed.snapshot -> 'patient');
  insert into public.caregiver_links
  select * from jsonb_populate_record(null::public.caregiver_links, seed.snapshot -> 'caregiverLink');
  delete from public.demo_state where pharmacy_id = seed.pharmacy_id;
  insert into public.demo_state
  select * from jsonb_populate_record(null::public.demo_state, seed.snapshot -> 'state');
end;
$$;
