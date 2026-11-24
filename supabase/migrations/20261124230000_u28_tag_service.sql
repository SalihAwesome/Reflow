alter table public.tag_bindings add column revision uuid not null default gen_random_uuid();
alter table public.tag_events add column binding_revision uuid;

create table reflow_private.tag_credentials (
  tag_id uuid primary key references public.tags(id) on delete cascade,
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  pairing_hash text not null unique check (pairing_hash ~ '^[a-f0-9]{64}$'),
  simulated boolean not null default false
);
alter table reflow_private.tag_credentials enable row level security;
revoke all on reflow_private.tag_credentials from public, anon, authenticated, service_role;

create function public.provision_tag(target_pharmacy uuid, tag_name text, device_hash text, claim_hash text, simulation boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare new_id uuid;
begin
  insert into public.tags (pharmacy_id, name, fake)
  select pharmacy.id, tag_name, pharmacy.fake from public.pharmacies as pharmacy
  where pharmacy.id = target_pharmacy and (not simulation or pharmacy.fake)
  returning id into new_id;
  if new_id is null then return null; end if;
  insert into reflow_private.tag_credentials values (new_id, device_hash, claim_hash, simulation);
  return new_id;
end;
$$;

create function public.bind_patient_tag(claim_hash text, box_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  target uuid;
  current_owner uuid;
  current_box uuid;
begin
  select tag.id into target from reflow_private.tag_credentials as credential
  join public.tags as tag on tag.id = credential.tag_id
  join public.patients as patient on patient.id = owner_id and patient.pharmacy_id = tag.pharmacy_id
  where credential.pairing_hash = claim_hash and tag.fake = patient.fake
  for update of tag;
  if target is null or not exists (
    select from public.medicine_confirmations as confirmation
    where confirmation.medicine_id = box_id and confirmation.patient_id = owner_id
  ) then return false; end if;

  select binding.patient_id, binding.medicine_id into current_owner, current_box
  from public.tag_bindings as binding where binding.tag_id = target;
  if current_owner is not null and current_owner <> owner_id then return false; end if;
  if current_box = box_id then return true; end if;
  insert into public.tag_bindings (tag_id, patient_id, medicine_id)
  values (target, owner_id, box_id)
  on conflict (tag_id) do update set medicine_id = excluded.medicine_id,
    bound_at = clock_timestamp(), revision = gen_random_uuid();
  return true;
exception when unique_violation then
  return false;
end;
$$;

create function public.patient_tags() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('boxes', coalesce((
    select jsonb_agg(jsonb_build_object('id', medicine.id,
      'name', coalesce(medicine.active_ingredient, medicine.product_id),
      'linked', binding.tag_id is not null, 'simulated', coalesce(credential.simulated, false),
      'lastPickup', (select event.occurred_at from public.tag_events as event
        where event.tag_id = binding.tag_id and event.binding_revision = binding.revision
          and event.type = 'pickup' order by event.occurred_at desc limit 1)
    ) order by medicine.id)
    from public.medicines as medicine
    join public.medicine_confirmations as confirmation on confirmation.medicine_id = medicine.id
    left join public.tag_bindings as binding on binding.medicine_id = medicine.id
    left join reflow_private.tag_credentials as credential on credential.tag_id = binding.tag_id
    where medicine.patient_id = patient.id
  ), '[]'::jsonb)) from public.patients as patient where patient.id = (select auth.uid())
$$;

create function public.tag_device_snapshot(device_id uuid, device_hash text, wanted_version uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('binding', binding.revision, 'version', chosen.id,
    'city', coalesce(patient.city, ''), 'language', coalesce(patient.language, 'en'),
    'offsetMs', coalesce(demo.clock_offset_ms, 0), 'lines', coalesce((
      select jsonb_agg(jsonb_build_object('id', line.id, 'slot', line.slot, 'timing', line.timing,
        'quantity', line.dose_quantity, 'unit', line.dose_unit) order by line.id)
      from public.plan_lines as line
      where line.plan_version_id = chosen.id and line.medicine_id = binding.medicine_id and line.kind = 'scheduled'
    ), '[]'::jsonb))
  from public.tags as tag
  join reflow_private.tag_credentials as credential on credential.tag_id = tag.id and credential.token_hash = device_hash
  left join public.tag_bindings as binding on binding.tag_id = tag.id
  left join public.patients as patient on patient.id = binding.patient_id
  left join reflow_private.demo_seed as seed on seed.pharmacy_id = tag.pharmacy_id and tag.fake and patient.fake
  left join public.demo_state as demo on demo.pharmacy_id = seed.pharmacy_id and demo.fake
  left join lateral (
    select version.id from public.plan_versions as version
    join public.plans as plan on plan.id = version.plan_id and plan.patient_id = binding.patient_id
    where (wanted_version is null and version.status = 'active')
      or (wanted_version = version.id and version.status in ('active', 'ended'))
    order by version.accepted_at desc, version.id limit 1
  ) as chosen on true
  where tag.id = device_id
$$;

create function public.record_tag_pickup(
  device_id uuid, device_hash text, binding_id uuid, version_id uuid, event_id uuid,
  pickup_time timestamptz, matched_line uuid, occurrence_id uuid
) returns text language plpgsql security definer set search_path = '' as $$
declare
  tag_binding public.tag_bindings;
  inserted_id uuid;
begin
  if not exists (select from reflow_private.tag_credentials as credential
    where credential.tag_id = device_id and credential.token_hash = device_hash) then return 'stale'; end if;
  select binding.* into tag_binding from public.tag_bindings as binding
  where binding.tag_id = device_id and binding.revision = binding_id for share;
  if not found then return 'stale'; end if;
  perform version.id from public.plan_versions as version join public.plans as plan on plan.id = version.plan_id
  where version.id = version_id and plan.patient_id = tag_binding.patient_id and version.status in ('active', 'ended')
  for share of version;
  if not found or (matched_line is null) <> (occurrence_id is null) then return 'stale'; end if;
  if matched_line is not null and not exists (select from public.plan_lines as line where line.id = matched_line
    and line.plan_version_id = version_id and line.medicine_id = tag_binding.medicine_id and line.kind = 'scheduled')
  then return 'stale'; end if;

  insert into public.tag_events (id, plan_version_id, tag_id, occurred_at, type, binding_revision)
  values (event_id, version_id, device_id, pickup_time,
    case when matched_line is null then 'wrongBoxPickup' else 'pickup' end, binding_id)
  on conflict (id) do nothing returning id into inserted_id;
  if inserted_id is null then
    if exists (select from public.tag_events where id = event_id and tag_id = device_id
      and plan_version_id = version_id and occurred_at = pickup_time and binding_revision = binding_id)
    then return 'duplicate'; end if;
    return 'stale';
  end if;

  if occurrence_id is not null then
    insert into public.dose_logs as dose (plan_version_id, dose_id, occurred_at, status, source, taken_at, inferred_at)
    values (version_id, occurrence_id::text, pickup_time, 'taken', 'tag', pickup_time, pickup_time)
    on conflict (plan_version_id, dose_id) do update set
      inferred_at = excluded.inferred_at,
      occurred_at = case when dose.source is distinct from 'patient' then excluded.occurred_at else dose.occurred_at end,
      status = case when dose.source is distinct from 'patient' then excluded.status else dose.status end,
      source = coalesce(dose.source, excluded.source),
      taken_at = case when dose.source is distinct from 'patient' then excluded.taken_at else dose.taken_at end
    where dose.inferred_at is null;
  end if;
  return 'stored';
end;
$$;

revoke execute on function public.provision_tag(uuid,text,text,text,boolean), public.bind_patient_tag(text,uuid),
  public.patient_tags(), public.tag_device_snapshot(uuid,text,uuid), public.record_tag_pickup(uuid,text,uuid,uuid,uuid,timestamptz,uuid,uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.provision_tag(uuid,text,text,text,boolean), public.tag_device_snapshot(uuid,text,uuid),
  public.record_tag_pickup(uuid,text,uuid,uuid,uuid,timestamptz,uuid,uuid) to service_role;
grant execute on function public.bind_patient_tag(text,uuid), public.patient_tags() to authenticated;

alter publication supabase_realtime add table public.tag_events;
