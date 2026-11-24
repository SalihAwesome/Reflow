create function public.wearing_off_history(first_day date, last_day date) returns jsonb
language sql stable security definer set search_path = ''
as $$
  with active as (
    select version.id, patient.city
    from public.patients as patient
    join public.plans as plan on plan.patient_id = patient.id
    join public.plan_versions as version on version.plan_id = plan.id
    where patient.id = (select auth.uid()) and version.status = 'active'
      and last_day - first_day between 0 and 7
    order by version.accepted_at desc, version.id desc limit 1
  ), levodopa as (
    select line.id, line.slot, line.timing
    from active join public.plan_lines as line on line.plan_version_id = active.id
    join public.rules as rule on rule.id = line.rule_id and rule.version = line.rule_version
    where line.kind = 'scheduled' and rule.drug_class = 'levodopa'
  )
  select jsonb_build_object(
    'versionId', active.id,
    'city', active.city,
    'lines', (select jsonb_agg(to_jsonb(levodopa) order by levodopa.id) from levodopa),
    'logs', coalesce((select jsonb_object_agg(log.dose_id, jsonb_build_object(
      'status', log.status, 'takenAtMs', extract(epoch from log.taken_at) * 1000))
      from public.dose_logs as log
      where log.plan_version_id = active.id and log.source = 'patient'
        and log.occurred_at >= ((first_day - 1)::timestamp at time zone 'Asia/Qatar')
        and log.occurred_at < ((last_day + 1)::timestamp at time zone 'Asia/Qatar')), '{}'::jsonb),
    'summaries', coalesce((select jsonb_agg(jsonb_build_object(
      'id', summary.id, 'timeMs', extract(epoch from summary.occurred_at) * 1000,
      'tremorShareBps', summary.tremor_share * 10000, 'activity', summary.activity,
      'simulated', summary.simulated) order by summary.occurred_at, summary.id)
      from public.band_summaries as summary
      where summary.plan_version_id = active.id
        and summary.occurred_at >= (first_day::timestamp at time zone 'Asia/Qatar')
        and summary.occurred_at < ((last_day + 1)::timestamp at time zone 'Asia/Qatar')), '[]'::jsonb)
  ) from active where exists (select from levodopa)
$$;

-- Only the server can submit a result of its analysis. Sensor packets cannot raise this event.
alter function public.relay_band_packet(uuid, text, jsonb) set schema reflow_private;
revoke execute on function reflow_private.relay_band_packet(uuid, text, jsonb) from authenticated;
create function public.relay_band_packet(target_version uuid, source_key text, packet jsonb) returns uuid
language plpgsql security definer set search_path = ''
as $$
begin
  if packet ->> 'type' = 'wearingOff' then
    raise exception 'Wearing-off is computed from dose logs and summaries' using errcode = '22023';
  end if;
  return reflow_private.relay_band_packet(target_version, source_key, packet);
end;
$$;

create function public.record_wearing_off_events(target_version uuid, matches jsonb) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  -- Lock in the same order as band relay and demo reset.
  perform patient.id from public.patients as patient
    join public.plans as plan on plan.patient_id = patient.id
    join public.plan_versions as version on version.plan_id = plan.id
    where version.id = target_version for share of patient;
  perform id from public.plan_versions where id = target_version and status = 'active' for share;
  if not found then return false; end if;

  insert into public.band_events (id, plan_version_id, occurred_at, type, confidence, features, simulated)
  select md5(target_version::text || ':' || evidence.dose_id || ':' || summary.simulated::text || ':wearingOff')::uuid,
    target_version, summary.occurred_at, 'wearingOff', 0,
    jsonb_build_object('tremorShareBps', summary.tremor_share * 10000, 'heartRateBpm', summary.heart_rate,
      'skinConductanceResponses', summary.skin_conductance_responses, 'activity', summary.activity,
      'lineId', evidence.line_id, 'doseId', evidence.dose_id, 'summaryId', evidence.summary_id, 'status', 'clinical-draft'),
    summary.simulated
  from jsonb_to_recordset(matches) as evidence(summary_id uuid, line_id uuid, dose_id text, taken_at_ms numeric)
  join public.band_summaries as summary on summary.id = evidence.summary_id and summary.plan_version_id = target_version
  join public.plan_lines as line on line.id = evidence.line_id and line.plan_version_id = target_version
  join public.rules as rule on rule.id = line.rule_id and rule.version = line.rule_version
  join public.dose_logs as log on log.plan_version_id = target_version and log.dose_id = evidence.dose_id
  where line.kind = 'scheduled' and rule.drug_class = 'levodopa'
    and log.source = 'patient' and log.status = 'taken' and log.taken_at <= summary.occurred_at
    and extract(epoch from log.taken_at) * 1000 = evidence.taken_at_ms
  on conflict (id) do nothing;
  return found;
end;
$$;

revoke execute on function public.wearing_off_history(date, date), public.relay_band_packet(uuid, text, jsonb),
  public.record_wearing_off_events(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.wearing_off_history(date, date), public.relay_band_packet(uuid, text, jsonb)
  to authenticated;
grant execute on function public.record_wearing_off_events(uuid, jsonb) to service_role;
