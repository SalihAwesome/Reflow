-- Capture the clock offset at each lifecycle transition. Later demo jumps cannot move these instants.
alter table public.plan_versions
  add column monitor_accepted_at timestamptz,
  add column monitor_ended_at timestamptz;

create function reflow_private.monitor_plan_clock() returns trigger
language plpgsql security definer set search_path = '' as $$
declare offset_ms bigint := 0;
begin
  select coalesce(demo.clock_offset_ms, 0) into offset_ms
  from public.plans as plan
  join public.patients as patient on patient.id = plan.patient_id
  left join reflow_private.demo_seed as seed on seed.pharmacy_id = patient.pharmacy_id and patient.fake
  left join public.pharmacies as pharmacy on pharmacy.id = seed.pharmacy_id and pharmacy.fake
  left join public.demo_state as demo on demo.pharmacy_id = pharmacy.id and demo.fake
  where plan.id = new.plan_id;
  if tg_op = 'INSERT' then
    new.monitor_accepted_at := new.accepted_at + coalesce(offset_ms, 0) * interval '1 millisecond';
    new.monitor_ended_at := new.ended_at + coalesce(offset_ms, 0) * interval '1 millisecond';
  else
    new.monitor_accepted_at := old.monitor_accepted_at;
    new.monitor_ended_at := old.monitor_ended_at;
    if new.accepted_at is distinct from old.accepted_at then
      new.monitor_accepted_at := new.accepted_at + coalesce(offset_ms, 0) * interval '1 millisecond';
    end if;
    if new.ended_at is distinct from old.ended_at then
      new.monitor_ended_at := new.ended_at + coalesce(offset_ms, 0) * interval '1 millisecond';
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function reflow_private.monitor_plan_clock() from public, anon, authenticated, service_role;
create trigger monitor_plan_clock before insert or update on public.plan_versions
for each row execute function reflow_private.monitor_plan_clock();

alter table public.alerts
  add column monitor_slot public.slot_id,
  add column monitor_dose_id uuid,
  add column monitor_logged_at timestamptz not null default transaction_timestamp(),
  add column monitor_simulated boolean not null default false;
create unique index monitor_dose_alert_once on public.alerts (plan_version_id, monitor_dose_id, type)
where monitor_dose_id is not null;

create table reflow_private.monitor_acknowledgements (
  alert_id uuid primary key references public.alerts(id) on delete cascade,
  acknowledged_at timestamptz not null default now()
);
create table reflow_private.monitor_close_notes (
  alert_id uuid primary key references public.alerts(id) on delete cascade,
  note text not null check (length(btrim(note)) between 1 and 1000)
);
create table reflow_private.monitor_outbox (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid references public.alerts(id) on delete cascade,
  summary_day date,
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  recipient_id uuid not null references public.app_users(id) on delete cascade,
  available_at timestamptz not null,
  priority int not null check (priority between 1 and 3),
  attempted boolean not null default false,
  attempt_id uuid,
  lease_until timestamptz,
  sent boolean not null default false,
  unique (alert_id, subscription_id),
  unique (summary_day, subscription_id, recipient_id),
  check ((alert_id is null) <> (summary_day is null))
);
create index monitor_outbox_pending on reflow_private.monitor_outbox (available_at, priority) where not sent;
create index monitor_outbox_subscription on reflow_private.monitor_outbox (subscription_id);
create index monitor_outbox_recipient on reflow_private.monitor_outbox (recipient_id);
alter table reflow_private.monitor_acknowledgements enable row level security;
alter table reflow_private.monitor_close_notes enable row level security;
alter table reflow_private.monitor_outbox enable row level security;
revoke all on reflow_private.monitor_acknowledgements, reflow_private.monitor_close_notes,
  reflow_private.monitor_outbox from public, anon, authenticated, service_role;

create function reflow_private.monitor_level(event_type text) returns public.alert_level
language sql immutable set search_path = '' as $$
  select case
    when event_type in ('sos','fall','seizure','glucoseOutOfRange','breakFastOutOfRange','alarmingSymptom') then 'red'::public.alert_level
    when event_type in ('lowSugarWarning','heartRateTooLow','wearingOff','missedDose','breakFastNoReading') then 'amber'::public.alert_level
    when event_type = 'lateDose' then 'green'::public.alert_level end
$$;

create function reflow_private.monitor_recipients(owner_id uuid, severity public.alert_level)
returns table (user_id uuid, delivery text, priority int) language sql stable set search_path = '' as $$
  select patient.id, 'immediate', 1 from public.patients as patient where patient.id = owner_id
  union all
  select link.caregiver_id, 'immediate', 1 from public.caregiver_links as link
  where link.patient_id = owner_id and link.revoked_at is null
  union all
  select staff.id, case when severity = 'red' then 'immediate' else 'summary' end,
    case when severity = 'red' then 2 else 3 end
  from public.patients as patient join public.app_users as staff on staff.pharmacy_id = patient.pharmacy_id and staff.role = 'pharmacist'
  where patient.id = owner_id
$$;

create function reflow_private.monitor_enqueue() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  local_day date := (new.monitor_logged_at at time zone 'Asia/Qatar')::date;
  destination text;
  secret text;
begin
  insert into reflow_private.monitor_outbox (alert_id, summary_day, subscription_id, recipient_id, available_at, priority)
  select case when receiver.delivery = 'immediate' then new.id end,
    case when receiver.delivery = 'summary' then local_day end,
    subscription.id, receiver.user_id,
    case when receiver.delivery = 'immediate' then new.monitor_logged_at
      else (local_day + 1)::timestamp at time zone 'Asia/Qatar' end,
    receiver.priority
  from reflow_private.monitor_recipients(new.patient_id, new.level) as receiver
  join public.push_subscriptions as subscription on subscription.user_id = receiver.user_id
  on conflict do nothing;

  if found then
    begin
      select decrypted_secret into destination from vault.decrypted_secrets where name = 'reflow_notification_url';
      select decrypted_secret into secret from vault.decrypted_secrets where name = 'reflow_notification_cron_secret';
      if destination like 'https://%/api/notifications/cron' and length(secret) >= 32 then
        -- pg_net starts the queued request after commit. Cron retries queued work if dispatch fails.
        perform net.http_post(url := regexp_replace(destination, '/api/notifications/cron$', '/api/monitor/dispatch'),
          headers := jsonb_build_object('Content-Type','application/json','x-reflow-cron-secret',secret), body := '{}'::jsonb);
      end if;
    exception when others then
      null;
    end;
  end if;
  return new;
end;
$$;
create trigger monitor_enqueue after insert on public.alerts for each row execute function reflow_private.monitor_enqueue();

create function reflow_private.monitor_normalize_event() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  severity public.alert_level := reflow_private.monitor_level(new.type);
  owner_id uuid;
  is_simulated boolean;
begin
  if severity is null then return new; end if;
  select plan.patient_id into owner_id from public.plan_versions as version
  join public.plans as plan on plan.id = version.plan_id
  where version.id = new.plan_version_id and version.status in ('active','ended');
  if owner_id is null then return new; end if;
  is_simulated := new.simulated;
  insert into public.alerts (id, plan_version_id, patient_id, occurred_at, type, level, monitor_simulated)
  values (new.id, new.plan_version_id, owner_id, new.occurred_at, new.type, severity, coalesce(is_simulated,false))
  on conflict (id) do nothing;
  return new;
end;
$$;
create trigger monitor_band_event after insert on public.band_events for each row execute function reflow_private.monitor_normalize_event();

create function public.monitor_targets(after_patient uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('patientId', p.id, 'city', p.city,
    'offsetMs', coalesce(demo.clock_offset_ms, 0),
    'acceptedAt', coalesce(v.monitor_accepted_at, case when seed.pharmacy_id is null then v.accepted_at end),
    'endedAt', coalesce(v.monitor_ended_at, case when seed.pharmacy_id is null then v.ended_at end),
    'clockReason', case when seed.pharmacy_id is not null and
      (v.monitor_accepted_at is null or (v.ended_at is not null and v.monitor_ended_at is null))
      then 'The historical demo clock offset was not recorded. Accept a new demo plan version before monitoring missed doses.' end,
    'plan', jsonb_build_object('id', v.id, 'version', v.version, 'pharmacist', v.pharmacist_name, 'lines', (
      select coalesce(jsonb_agg(jsonb_build_object('id', line.id, 'medicineId', line.medicine_id,
        'name', coalesce(m.active_ingredient,m.product_id,'Medicine'), 'photo', false, 'kind', line.kind, 'slot', line.slot,
        'timing', line.timing, 'quantity', line.dose_quantity, 'unit', line.dose_unit) order by line.id), '[]'::jsonb)
      from public.plan_lines as line join public.medicines as m on m.id = line.medicine_id
      where line.plan_version_id = v.id and line.kind = 'scheduled'
    ))) order by p.id), '[]'::jsonb)
  from (
    select patient.* from public.patients as patient
    where (after_patient is null or patient.id > after_patient)
      and exists (select from public.plans as plan join public.plan_versions as version on version.plan_id = plan.id
        where plan.patient_id = patient.id and (version.status = 'active' or version.ended_at >= now() - interval '2 days'))
    order by patient.id limit 50
  ) as p
  join lateral (select version.* from public.plans as plan join public.plan_versions as version on version.plan_id = plan.id
    where plan.patient_id = p.id and (version.status = 'active' or version.ended_at >= now() - interval '2 days')) as v on true
  left join reflow_private.demo_seed as seed on seed.pharmacy_id = p.pharmacy_id and p.fake
  left join public.demo_state as demo on demo.pharmacy_id = seed.pharmacy_id and demo.fake
$$;

create function public.monitor_closed_dose(plan_version uuid, dose uuid, slot public.slot_id, closed_at timestamptz)
returns boolean language plpgsql security definer set search_path = '' as $$
declare owner_id uuid; entry public.dose_logs; event_type text; event_time timestamptz;
begin
  select plan.patient_id into owner_id from public.plan_versions as version
  join public.plans as plan on plan.id = version.plan_id
  join public.patients as patient on patient.id = plan.patient_id
  left join reflow_private.demo_seed as seed on seed.pharmacy_id = patient.pharmacy_id and patient.fake
  left join public.demo_state as demo on demo.pharmacy_id = seed.pharmacy_id and demo.fake
  where version.id = plan_version and version.status in ('active','ended')
    and closed_at >= coalesce(version.monitor_accepted_at, case when seed.pharmacy_id is null then version.accepted_at end)
    and (version.ended_at is null or closed_at <= coalesce(version.monitor_ended_at, case when seed.pharmacy_id is null then version.ended_at end))
  for update of version;
  if owner_id is null then return false; end if;
  select log.* into entry from public.dose_logs as log where log.plan_version_id = plan_version and log.dose_id = dose::text;
  if entry.id is null or entry.status = 'not-taken' then event_type := 'missedDose'; event_time := closed_at;
  elsif entry.taken_at is not null and entry.taken_at >= closed_at then event_type := 'lateDose'; event_time := entry.taken_at;
  else return false;
  end if;
  insert into public.alerts (plan_version_id, patient_id, occurred_at, type, level, monitor_slot, monitor_dose_id)
  values (plan_version, owner_id, event_time, event_type, reflow_private.monitor_level(event_type), slot, dose)
  on conflict do nothing;
  return found;
end;
$$;

create function public.monitor_claim(push_attempt uuid) returns jsonb
language sql security definer set search_path = '' as $$
  with pending as (
    select work.id from reflow_private.monitor_outbox as work
    left join public.alerts as alert on alert.id = work.alert_id
    where not work.sent and work.available_at <= now() and (work.lease_until is null or work.lease_until <= now())
      and (work.priority <> 2 or not exists (
        select from reflow_private.monitor_outbox as first
        where first.alert_id = work.alert_id and first.priority = 1 and not first.attempted
      ))
    order by case when work.priority = 3 then 4 when alert.level = 'red' then work.priority else 3 end,
      work.available_at, work.id limit 12 for update of work skip locked
  ), claimed as (
    update reflow_private.monitor_outbox as work set attempt_id = push_attempt, lease_until = now() + interval '90 seconds'
    from pending where work.id = pending.id returning work.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', work.id, 'recipient', work.recipient_id,
    'patientId', alert.patient_id, 'patientName', (select display_name from public.app_users where id = alert.patient_id),
    'role', viewer.role, 'summaryDay', work.summary_day, 'type', alert.type, 'slot', alert.monitor_slot,
    'simulated', coalesce(alert.monitor_simulated,false), 'eventCount', case when work.summary_day is not null then (
      select count(*) from public.alerts as item join public.patients as owner on owner.id = item.patient_id
      where owner.pharmacy_id = viewer.pharmacy_id and item.level <> 'red' and item.monitor_logged_at >= work.summary_day::timestamp at time zone 'Asia/Qatar'
        and item.monitor_logged_at < (work.summary_day + 1)::timestamp at time zone 'Asia/Qatar'
    ) end,
    'subscription', case when subscription.id is not null and (
      (work.summary_day is not null and viewer.role = 'pharmacist') or exists (
        select from reflow_private.monitor_recipients(alert.patient_id, alert.level) as eligible
        where eligible.user_id = work.recipient_id and eligible.delivery = 'immediate'
      )
    ) then jsonb_build_object('endpoint', subscription.endpoint, 'language', subscription.language,
      'keys', jsonb_build_object('p256dh', subscription.p256dh, 'auth', subscription.auth_secret)) end
  ) order by case when work.priority = 3 then 4 when alert.level = 'red' then work.priority else 3 end,
    work.available_at, work.id), '[]'::jsonb)
  from claimed as work join public.app_users as viewer on viewer.id = work.recipient_id
  left join public.alerts as alert on alert.id = work.alert_id
  left join public.push_subscriptions as subscription on subscription.id = work.subscription_id and subscription.user_id = work.recipient_id
$$;

create function public.monitor_finish(job_id uuid, push_attempt uuid, complete boolean) returns void
language sql security definer set search_path = '' as $$
  update reflow_private.monitor_outbox set sent = complete, attempted = true, attempt_id = null,
    lease_until = case when complete then null else now() + interval '1 minute' end
  where id = job_id and attempt_id = push_attempt
$$;

create function reflow_private.monitor_existing_ack(alert_id uuid, owner_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select from public.daily_check_ins as check_in
    where check_in.alert_id = monitor_existing_ack.alert_id
      and check_in.patient_id = owner_id and check_in.acknowledged_at is not null
  );
$$;

create function public.ack_monitor_alert(target_alert uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid();
begin
  if not exists (select from public.alerts as alert where alert.id = target_alert and alert.patient_id = owner_id) then return false; end if;
  insert into reflow_private.monitor_acknowledgements (alert_id) values (target_alert) on conflict do nothing;
  update public.daily_check_ins as check_in
  set acknowledged_at = coalesce(check_in.acknowledged_at, now())
  where check_in.alert_id = target_alert and check_in.patient_id = owner_id;
  return true;
end;
$$;

create function public.close_monitor_alert(target_alert uuid, note text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if note is null or length(btrim(note)) not between 1 and 1000 then return false; end if;
  update public.alerts as alert set status = 'closed', closed_at = greatest(now(), alert.occurred_at),
    closed_by = auth.uid()
  from public.patients as patient where alert.id = target_alert and alert.patient_id = patient.id
    and alert.status = 'open' and reflow_private.at_pharmacy(patient.pharmacy_id);
  if not found then return false; end if;
  insert into reflow_private.monitor_close_notes (alert_id, note) values (target_alert, btrim(note));
  return true;
end;
$$;

create function public.monitor_viewer() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', viewer.id, 'role', viewer.role, 'alerts', coalesce((
    select jsonb_agg(jsonb_build_object('id', alert.id, 'occurredAt', alert.occurred_at, 'type', alert.type, 'level', alert.level,
      'slot', alert.monitor_slot, 'simulated', alert.monitor_simulated, 'status', alert.status,
      'patientName', case when viewer.role = 'caregiver' then account.display_name end,
      'acknowledged', coalesce(seen.alert_id is not null or reflow_private.monitor_existing_ack(alert.id, alert.patient_id), false))
      order by alert.occurred_at desc, alert.id)
    from public.alerts as alert join public.app_users as account on account.id = alert.patient_id
    left join reflow_private.monitor_acknowledgements as seen on seen.alert_id = alert.id
    where reflow_private.in_patient_circle(alert.patient_id)
      and (alert.status = 'open' or (viewer.role = 'patient' and alert.level in ('red','amber')))
      and (viewer.role <> 'patient' or (seen.alert_id is null and not reflow_private.monitor_existing_ack(alert.id, alert.patient_id)))
  ), '[]'::jsonb)) from public.app_users as viewer where viewer.id = (select auth.uid())
    and viewer.role in ('patient','caregiver','pharmacist')
$$;

create function public.monitor_board() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', account.display_name, 'fake', p.fake,
    'phone', case when identity.phone_confirmed_at is not null and identity.phone ~ '^\+?[0-9]{6,15}$' then identity.phone end,
    'email', case when identity.email_confirmed_at is not null then identity.email end,
    'caseId', (select assessment.id from public.risk_assessments as assessment
      join public.plan_versions as version on version.id = assessment.plan_version_id and version.status = 'active'
      where assessment.patient_id = p.id and assessment.case_intake is not null
      order by assessment.assessed_at desc, assessment.id limit 1),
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

create or replace function reflow_private.track_prescriber_requirement() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.requires_prescriber := new.requires_prescriber
    or coalesce(new.labels @> array['prescriber'::public.label_id], false)
    or exists (select from public.rules as rule where rule.id = new.rule_id and rule.version = new.rule_version
      and (rule.logic -> 'labels') ? 'prescriber');
  if tg_op = 'UPDATE' then
    new.requires_prescriber := new.requires_prescriber or old.requires_prescriber;
  end if;
  return new;
end;
$$;

create function public.open_monitor_revision(target_patient uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  patient_plan uuid;
  active public.plan_versions;
  source public.risk_assessments;
  draft_id uuid;
  next_case uuid;
begin
  -- Use the same plan lock as the approval and acceptance RPCs.
  select plan.id into patient_plan from public.plans as plan
  join public.patients as patient on patient.id = plan.patient_id
  where plan.patient_id = target_patient
    and reflow_private.at_pharmacy(patient.pharmacy_id)
    and exists (select from public.plan_versions as version where version.plan_id = plan.id and version.status = 'active')
  order by plan.created_at desc, plan.id limit 1 for no key update of plan for share of patient;
  select * into active from public.plan_versions as version where version.plan_id = patient_plan and version.status = 'active';
  if active.id is null then return null; end if;
  select assessment.id into next_case from public.plan_versions as version
  join public.risk_assessments as assessment on assessment.plan_version_id = version.id
  where version.plan_id = patient_plan and version.version > active.version
    and version.status in ('draft', 'approved') and assessment.case_intake is not null
  order by version.version desc, assessment.assessed_at desc, assessment.id limit 1;
  if next_case is not null then return next_case; end if;

  select assessment.* into source from public.risk_assessments as assessment
  where assessment.plan_version_id = active.id and assessment.case_intake is not null
  order by assessment.assessed_at desc, assessment.id limit 1;
  if source.id is null then return null; end if;
  insert into public.plan_versions (plan_id, version, fasting)
  select patient_plan, max(version.version) + 1,
    case when active.fasting ? 'signOff' then jsonb_set(active.fasting, '{signOff}', 'null'::jsonb) else active.fasting end
  from public.plan_versions as version where version.plan_id = patient_plan
  on conflict (plan_id, version) do nothing
  returning id into draft_id;
  if draft_id is null then return null; end if;
  insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit,
    labels, rule_id, rule_version, reason, warning_template_ids, frequency_source, timing,
    requires_prescriber, prescriber_name, prescriber_recorded_by, prescriber_recorded_by_name, prescriber_recorded_at)
  select patient_id, draft_id, medicine_id, kind, slot, dose_quantity, dose_unit,
    labels, rule_id, rule_version, reason, warning_template_ids, frequency_source, timing,
    requires_prescriber, prescriber_name, prescriber_recorded_by, prescriber_recorded_by_name, prescriber_recorded_at
  from public.plan_lines where plan_version_id = active.id;
  insert into public.risk_assessments (patient_id, assessed_at, category, score, reason, case_intake, plan_version_id)
  values (target_patient, source.assessed_at, source.category, source.score, source.reason, source.case_intake, draft_id)
  returning id into next_case;
  insert into public.risk_factors (assessment_id, factor_id, points)
  select next_case, factor_id, points from public.risk_factors where assessment_id = source.id;
  insert into reflow_private.patient_case_medicine_details (assessment_id, selections)
  select next_case, selections from reflow_private.patient_case_medicine_details where assessment_id = source.id;
  return next_case;
end;
$$;

create function public.subscribe_monitor_account(device_endpoint text, device_p256dh text, device_auth text, device_language text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from public.app_users where id = (select auth.uid()) and role in ('patient','caregiver','pharmacist')) then return false; end if;
  if device_endpoint is null or length(device_endpoint) > 2048 or device_endpoint !~ '^https://fcm[.]googleapis[.]com/fcm/send/[^?#[:space:]]+$'
    or device_p256dh is null or device_p256dh !~ '^[A-Za-z0-9_-]{87}$' or device_auth is null or device_auth !~ '^[A-Za-z0-9_-]{22}$'
    or device_language is null or device_language not in ('en','ar') then return false; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_secret, language)
  values (auth.uid(), device_endpoint, device_p256dh, device_auth, device_language)
  on conflict (endpoint) do update set user_id = excluded.user_id, language = excluded.language
  where push_subscriptions.p256dh = excluded.p256dh and push_subscriptions.auth_secret = excluded.auth_secret;
  return found;
end;
$$;

revoke execute on function reflow_private.monitor_level(text), reflow_private.monitor_recipients(uuid,public.alert_level),
  reflow_private.monitor_enqueue(), reflow_private.monitor_normalize_event(), reflow_private.monitor_existing_ack(uuid,uuid),
  public.monitor_targets(uuid), public.monitor_closed_dose(uuid,uuid,public.slot_id,timestamptz),
  public.monitor_claim(uuid), public.monitor_finish(uuid,uuid,boolean), public.ack_monitor_alert(uuid),
  public.close_monitor_alert(uuid,text), public.monitor_viewer(), public.monitor_board(), public.open_monitor_revision(uuid),
  public.subscribe_monitor_account(text,text,text,text)
  from public, anon, authenticated, service_role;
grant execute on function public.monitor_targets(uuid), public.monitor_closed_dose(uuid,uuid,public.slot_id,timestamptz),
  public.monitor_claim(uuid), public.monitor_finish(uuid,uuid,boolean) to service_role;
grant execute on function public.ack_monitor_alert(uuid), public.close_monitor_alert(uuid,text),
  public.monitor_viewer(), public.monitor_board(), public.open_monitor_revision(uuid),
  public.subscribe_monitor_account(text,text,text,text) to authenticated;
