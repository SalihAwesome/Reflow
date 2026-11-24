create table reflow_private.band_event_acknowledgments (
  event_id uuid primary key references public.band_events (id) on delete cascade
);
alter table reflow_private.band_event_acknowledgments enable row level security;

create function public.band_screen_state(for_day date) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with active as (
    select version.id, patient.city
    from public.patients as patient
    join public.plans as plan on plan.patient_id = patient.id
    join public.plan_versions as version on version.plan_id = plan.id
    where patient.id = auth.uid() and version.status = 'active'
    order by version.accepted_at desc, version.id desc
    limit 1
  ), summaries as (
    select summary.*
    from public.band_summaries as summary
    join public.plan_versions as version on version.id = summary.plan_version_id
    join public.plans as plan on plan.id = version.plan_id
    where plan.patient_id = auth.uid()
      and summary.occurred_at >= (for_day::timestamp at time zone 'Asia/Qatar')
      and summary.occurred_at < ((for_day + 1)::timestamp at time zone 'Asia/Qatar')
  ), events as (
    select event.*
    from public.band_events as event
    join public.plan_versions as version on version.id = event.plan_version_id
    join public.plans as plan on plan.id = version.plan_id
    left join reflow_private.band_event_acknowledgments as ack on ack.event_id = event.id
    where plan.patient_id = auth.uid()
      and event.type in ('sos', 'fall', 'seizure', 'lowSugarWarning', 'heartRateTooLow', 'wearingOff', 'shortSleep')
      and ack.event_id is null
  )
  select jsonb_build_object(
    'fake', coalesce((select fake from public.patients where id = auth.uid()), false),
    'canRecord', exists (select from public.app_users where id = auth.uid() and role in ('admin', 'pharmacist')),
    'plan', (select jsonb_build_object('id', active.id, 'city', active.city, 'lines', coalesce((
      select jsonb_agg(jsonb_build_object('drugClass', rule.drug_class, 'slot', line.slot, 'timing', line.timing)
        order by line.id)
      from public.plan_lines as line
      left join public.rules as rule on rule.id = line.rule_id and rule.version = line.rule_version
      where line.plan_version_id = active.id and line.kind = 'scheduled'
    ), '[]'::jsonb)) from active),
    'summaries', coalesce((select jsonb_agg(jsonb_build_object(
      'kind', 'summary', 'id', id, 'timeMs', extract(epoch from occurred_at) * 1000, 'simulated', simulated,
      'tremorShareBps', tremor_share * 10000, 'tremorMinutes', tremor_minutes,
      'heartRateBpm', heart_rate, 'skinConductanceResponses', skin_conductance_responses,
      'activity', activity, 'batteryPercent', battery_percent)
      order by occurred_at, id) from summaries), '[]'::jsonb),
    'events', coalesce((select jsonb_agg(jsonb_build_object(
      'kind', 'event', 'id', id, 'timeMs', extract(epoch from occurred_at) * 1000, 'simulated', simulated,
      'type', type, 'confidenceBps', confidence * 10000, 'tremorShareBps', features -> 'tremorShareBps',
      'heartRateBpm', features -> 'heartRateBpm', 'skinConductanceResponses', features -> 'skinConductanceResponses',
      'activity', features -> 'activity') order by occurred_at desc, id) from events), '[]'::jsonb),
    'acknowledged', '[]'::jsonb
  );
$$;

create function public.relay_band_packet(target_version uuid, source_key text, packet jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  receipt uuid;
  is_fake boolean;
  version_status public.plan_status;
  simulated_packet boolean := (packet ->> 'simulated')::boolean;
  captured_at timestamptz := to_timestamp((packet ->> 'timeMs')::double precision / 1000);
  tremor numeric := (packet ->> 'tremorShareBps')::numeric;
  pulse numeric := (packet ->> 'heartRateBpm')::numeric;
  skin integer := (packet ->> 'skinConductanceResponses')::integer;
  motion numeric := (packet ->> 'activity')::numeric;
  packet_kind text := packet ->> 'kind';
begin
  -- The demo reset locks the patient before removing version telemetry.
  select patient.fake into is_fake from public.patients as patient where patient.id = auth.uid() for share;
  select version.status into version_status
    from public.plan_versions as version
    join public.plans as plan on plan.id = version.plan_id
    where version.id = target_version and plan.patient_id = auth.uid() and version.status in ('active', 'ended')
    for share of version;
  if not found or is_fake is null or simulated_packet is null or (simulated_packet and not is_fake)
    or (source_key !~ '^ble:.+' and simulated_packet = false) then
    raise exception 'Band packet is unavailable to this account' using errcode = '42501';
  end if;

  if source_key is null or length(source_key) > 180 or source_key !~ '^(ble:.+|sim:[A-Za-z]+|replay)$'
    or coalesce(packet ->> 'wire', '') !~ '^(01|02)[0-9a-f]{36}$' or captured_at is null
    or tremor not between 0 and 10000 or pulse not between 0 and 65535
    or skin not between 0 and 65535 or motion not between 0 and 65535 then
    raise exception 'Invalid band packet' using errcode = '22023';
  end if;
  receipt := md5(auth.uid()::text || ':' || source_key || ':' || (packet ->> 'wire'))::uuid;
  if packet_kind = 'summary' and left(packet ->> 'wire', 2) = '01' then
    if exists (select from public.band_summaries where id = receipt) then return receipt; end if;
    if version_status <> 'active' then raise exception 'Band plan has changed' using errcode = '55000'; end if;
    insert into public.band_summaries
      (id, plan_version_id, occurred_at, tremor_share, tremor_minutes, heart_rate, heart_rate_reason,
        skin_conductance_responses, activity, battery_percent, simulated)
    values (receipt, target_version, captured_at, tremor / 10000, (packet ->> 'tremorMinutes')::numeric,
      nullif(pulse, 0), case when nullif(pulse, 0) is null then 'Heart rate not recorded' else '' end,
      skin, motion, (packet ->> 'batteryPercent')::integer, simulated_packet)
    on conflict (id) do nothing;
  elsif packet_kind = 'event' and left(packet ->> 'wire', 2) = '02' then
    if exists (select from public.band_events where id = receipt) then return receipt; end if;
    if version_status <> 'active' then raise exception 'Band plan has changed' using errcode = '55000'; end if;
    insert into public.band_events (id, plan_version_id, occurred_at, type, confidence, features, simulated)
    values (receipt, target_version, captured_at, packet ->> 'type', (packet ->> 'confidenceBps')::numeric / 10000,
      jsonb_build_object('tremorShareBps', tremor, 'heartRateBpm', nullif(pulse, 0),
        'skinConductanceResponses', skin, 'activity', motion), simulated_packet)
    on conflict (id) do nothing;
  else
    raise exception 'Invalid band packet kind' using errcode = '22023';
  end if;
  return receipt;
end;
$$;

create function public.acknowledge_band_event(event_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select from public.band_events as event
    join public.plan_versions as version on version.id = event.plan_version_id
    join public.plans as plan on plan.id = version.plan_id
    where event.id = acknowledge_band_event.event_id and plan.patient_id = auth.uid()
  ) then
    raise exception 'Band event is unavailable to this account' using errcode = '42501';
  end if;
  insert into reflow_private.band_event_acknowledgments values (acknowledge_band_event.event_id)
    on conflict do nothing;
end;
$$;

revoke execute on function public.band_screen_state(date), public.relay_band_packet(uuid, text, jsonb),
  public.acknowledge_band_event(uuid) from public, anon, authenticated;
grant execute on function public.band_screen_state(date), public.relay_band_packet(uuid, text, jsonb),
  public.acknowledge_band_event(uuid) to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('band-recordings', 'band-recordings', false, 2000000, array['application/json']);

create function reflow_private.owns_band_recording(object_name text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select object_name ~ ('^data/recordings/' || auth.uid()::text || '/[0-9a-f-]{36}[.]json$')
    and exists (select from public.app_users where id = auth.uid() and role in ('admin', 'pharmacist'));
$$;
revoke execute on function reflow_private.owns_band_recording(text) from public;
grant execute on function reflow_private.owns_band_recording(text) to authenticated;

create policy band_recordings_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'band-recordings' and reflow_private.owns_band_recording(name));
create policy band_recordings_select on storage.objects for select to authenticated
  using (bucket_id = 'band-recordings' and reflow_private.owns_band_recording(name));
