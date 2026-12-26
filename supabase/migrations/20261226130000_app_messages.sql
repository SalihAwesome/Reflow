-- Alerts and daily summaries for the installed app, and web push for Safari on the Home Screen.
-- Functions that are live before this release keep their names, arguments and answers.

-- Whether an alert about this patient may reach this account. The website's own recipients stay as they are,
-- but a shared demo account never hears about a real person, and a real pharmacist never about a demo patient.
create function reflow_private.may_notice(account uuid, patient uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from reflow_private.monitor_recipients(patient, 'red') as receiver
    join public.app_users as viewer on viewer.id = receiver.user_id
    where viewer.id = account
      and (not reflow_private.is_demo_account(account) or reflow_private.is_demo_account(patient))
      and (viewer.role <> 'pharmacist' or reflow_private.is_demo_account(account) = reflow_private.is_demo_account(patient))
  );
$$;

-- The Doha day that a summary covers at this moment. There is none before 10:00.
create function reflow_private.summary_day_at(moment timestamptz) returns date
language sql immutable set search_path = ''
as $$
  select case when (moment at time zone 'Asia/Qatar')::time >= time '10:00' then (moment at time zone 'Asia/Qatar')::date - 1 end;
$$;

create function reflow_private.summary_due(day date) returns timestamptz
language sql immutable set search_path = ''
as $$
  select ((day + 1) + time '10:00') at time zone 'Asia/Qatar';
$$;

-- The patient hears only about red alerts, so a patient has no summary.
create function reflow_private.summary_of(viewer uuid, day date) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when count(*) > 0 then jsonb_build_object('day', day,
    'amber', count(*) filter (where alert.level = 'amber'), 'green', count(*) filter (where alert.level = 'green')) end
  from public.alerts as alert
  where alert.level <> 'red' and alert.patient_id <> viewer
    and alert.monitor_logged_at >= day::timestamp at time zone 'Asia/Qatar'
    and alert.monitor_logged_at < (day + 1)::timestamp at time zone 'Asia/Qatar'
    and reflow_private.may_notice(viewer, alert.patient_id)
    -- The dose was taken on time and only reached the server late, so nothing was wrong.
    and not exists (select from reflow_private.monitor_close_notes as closing
      where closing.alert_id = alert.id and closing.note = 'sent-late' and alert.closed_by = alert.patient_id);
$$;

create function reflow_private.notices_of(viewer_id uuid, moment timestamptz) returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'alerts', coalesce((
      select jsonb_agg(jsonb_build_object('id', alert.id, 'type', alert.type, 'level', alert.level, 'slot', alert.monitor_slot,
        'occurredAt', alert.occurred_at, 'simulated', alert.monitor_simulated, 'patientId', alert.patient_id,
        'patientName', case when viewer.role <> 'patient' then account.display_name end)
        order by alert.occurred_at desc, alert.id)
      from public.alerts as alert join public.app_users as account on account.id = alert.patient_id
      where alert.status = 'open' and alert.level = 'red' and reflow_private.may_notice(viewer.id, alert.patient_id)
    ), '[]'::jsonb),
    'summary', reflow_private.summary_of(viewer.id, reflow_private.summary_day_at(moment))
  )
  from public.app_users as viewer where viewer.id = viewer_id and viewer.role in ('patient', 'caregiver', 'pharmacist');
$$;

create function public.my_notices() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select reflow_private.notices_of((select auth.uid()), now());
$$;

create function public.register_app_device(device_address text, device_language text) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select from public.app_users where id = (select auth.uid()) and role in ('patient', 'caregiver', 'pharmacist'))
    or device_address is null or char_length(device_address) not between 1 and 4096
    or device_language is null or device_language not in ('en', 'ar') then
    return false;
  end if;
  -- What waited for the account that used this phone before is not for the new one.
  delete from reflow_private.notices where address = device_address and account_id <> (select auth.uid());
  insert into reflow_private.app_devices (address, account_id, language)
  values (device_address, (select auth.uid()), device_language)
  on conflict (address) do update set account_id = excluded.account_id, language = excluded.language, seen_at = now();
  -- Ten phones for one account. Without a limit, one account could fill the queue that urgent alerts wait in.
  delete from reflow_private.app_devices where account_id = (select auth.uid()) and address not in (
    select address from reflow_private.app_devices where account_id = (select auth.uid())
    order by address = device_address desc, seen_at desc limit 10);
  return true;
end;
$$;

create function public.remove_app_device(device_address text) returns void
language sql security definer set search_path = ''
as $$
  delete from reflow_private.app_devices where address = device_address and account_id = (select auth.uid());
$$;

create or replace function reflow_private.monitor_enqueue() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  local_day date := (new.monitor_logged_at at time zone 'Asia/Qatar')::date;
  browsers integer;
  apps integer;
begin
  insert into reflow_private.monitor_outbox (alert_id, summary_day, subscription_id, recipient_id, available_at, priority)
  select case when receiver.delivery = 'immediate' then new.id end,
    case when receiver.delivery = 'summary' then local_day end,
    subscription.id, receiver.user_id,
    case when receiver.delivery = 'immediate' then new.monitor_logged_at else reflow_private.summary_due(local_day) end,
    receiver.priority
  from reflow_private.monitor_recipients(new.patient_id, new.level) as receiver
  join public.push_subscriptions as subscription on subscription.user_id = receiver.user_id
  on conflict do nothing;
  get diagnostics browsers = row_count;

  insert into reflow_private.notices (account_id, kind, address, alert_id, summary_day, available_at)
  select device.account_id, case when new.level = 'red' then 'alert' else 'summary' end, device.address,
    case when new.level = 'red' then new.id end,
    case when new.level <> 'red' then local_day end,
    case when new.level = 'red' then now() else reflow_private.summary_due(local_day) end
  from reflow_private.monitor_recipients(new.patient_id, new.level) as receiver
  join reflow_private.app_devices as device on device.account_id = receiver.user_id
  where (new.level = 'red' or receiver.user_id <> new.patient_id)
    and reflow_private.may_notice(receiver.user_id, new.patient_id)
  on conflict do nothing;
  get diagnostics apps = row_count;

  if browsers + apps > 0 then perform reflow_private.wake_dispatcher(); end if;
  return new;
end;
$$;

-- Summaries that still wait for midnight move to the new hour.
update reflow_private.monitor_outbox set available_at = reflow_private.summary_due(summary_day)
where summary_day is not null and not sent and available_at > now();

-- Whether a waiting notice still has something to say to whoever holds its phone or browser now.
-- A chat notice goes out without a look at what is unread.
create function reflow_private.notice_current(notice reflow_private.notices) returns boolean
language sql stable security definer set search_path = ''
as $$
  select (
    exists (select from reflow_private.app_devices as device
      where device.address = notice.address and device.account_id = notice.account_id)
    or exists (select from public.push_subscriptions as subscription
      where subscription.id = notice.subscription_id and subscription.user_id = notice.account_id)
  ) and case notice.kind
    when 'alert' then exists (select from public.alerts as alert where alert.id = notice.alert_id and alert.status = 'open'
      and alert.level = 'red' and reflow_private.may_notice(notice.account_id, alert.patient_id))
    when 'summary' then reflow_private.summary_of(notice.account_id, notice.summary_day) is not null
    else true
  end;
$$;

-- The app looks by itself every 15 minutes, so a late alert or message is not worth sending.
create function reflow_private.notice_expires(notice reflow_private.notices) returns timestamptz
language sql immutable set search_path = ''
as $$
  select notice.available_at + case when notice.kind = 'summary' then interval '12 hours' else interval '1 hour' end;
$$;

-- channels says what the server can send now, so it never takes a notice it has no way to deliver.
create function public.claim_notices(attempt uuid, channels text[] default array['app', 'browser']) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  jobs jsonb;
begin
  delete from reflow_private.notices as old where coalesce(old.sent_at, old.available_at) < now() - interval '7 days';
  -- Dropped before the claim, so a batch is never empty while other notices wait.
  delete from reflow_private.notices where id in (
    select notice.id from reflow_private.notices as notice
    where notice.sent_at is null and notice.available_at <= now() and (notice.lease_until is null or notice.lease_until <= now())
      and reflow_private.notice_expires(notice) > now() and not reflow_private.notice_current(notice)
    for update skip locked
  );
  with pending as (
    select notice.id from reflow_private.notices as notice
    where notice.sent_at is null and notice.available_at <= now() and (notice.lease_until is null or notice.lease_until <= now())
      and reflow_private.notice_expires(notice) > now()
      and case when notice.address is null then 'browser' else 'app' end = any(channels)
    order by case notice.kind when 'alert' then 1 when 'chat' then 2 else 3 end, notice.available_at, notice.id
    limit 40 for update skip locked
  ), claimed as (
    update reflow_private.notices as notice
    set attempt_id = claim_notices.attempt, lease_until = now() + interval '90 seconds', attempts = notice.attempts + 1
    from pending where notice.id = pending.id returning notice.*
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', notice.id, 'kind', notice.kind, 'account', notice.account_id,
    'role', viewer.role, 'address', notice.address, 'language', coalesce(device.language, subscription.language),
    'subscription', case when subscription.id is not null then jsonb_build_object('endpoint', subscription.endpoint,
      'keys', jsonb_build_object('p256dh', subscription.p256dh, 'auth', subscription.auth_secret)) end
  ) order by case notice.kind when 'alert' then 1 when 'chat' then 2 else 3 end, notice.available_at, notice.id), '[]'::jsonb)
  into jobs
  from claimed as notice
  join public.app_users as viewer on viewer.id = notice.account_id
  left join reflow_private.app_devices as device on device.address = notice.address
  left join public.push_subscriptions as subscription on subscription.id = notice.subscription_id;
  return jobs;
end;
$$;

-- A retry keeps its attempt. Without it, the row would collide with a newer chat notice that waits for the same phone.
create function public.finish_notice(notice_id uuid, attempt uuid, outcome text) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if outcome = 'sent' then
    update reflow_private.notices as notice set sent_at = now(), lease_until = null
    where notice.id = notice_id and notice.attempt_id = finish_notice.attempt;
  elsif outcome = 'gone' then
    -- The app is no longer on the phone. A browser notice is only dropped.
    with gone as (
      delete from reflow_private.notices as notice where notice.id = notice_id and notice.attempt_id = finish_notice.attempt
      returning notice.address
    )
    delete from reflow_private.app_devices where address in (select address from gone);
  else
    update reflow_private.notices as notice set lease_until = now() + interval '1 minute'
    where notice.id = notice_id and notice.attempt_id = finish_notice.attempt;
  end if;
end;
$$;

-- A chat notice that nobody could send must not block the next message, so a new message makes the waiting one fresh.
create or replace function reflow_private.notify_chat(receiver uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  apps integer;
  browsers integer;
begin
  insert into reflow_private.notices (account_id, kind, address)
  select receiver, 'chat', device.address from reflow_private.app_devices as device where device.account_id = receiver
  on conflict (address, account_id) where kind = 'chat' and sent_at is null and attempt_id is null
  do update set available_at = now();
  get diagnostics apps = row_count;
  insert into reflow_private.notices (account_id, kind, subscription_id)
  select receiver, 'chat', subscription.id from public.push_subscriptions as subscription where subscription.user_id = receiver
  on conflict (subscription_id, account_id) where kind = 'chat' and sent_at is null and attempt_id is null
  do update set available_at = now();
  get diagnostics browsers = row_count;
  if apps + browsers > 0 then perform reflow_private.wake_dispatcher(); end if;
end;
$$;

-- The push services of Chrome and of Safari. Nothing else receives a request from the server.
create function reflow_private.is_push_endpoint(endpoint text) returns boolean
language sql immutable set search_path = ''
as $$
  select endpoint is not null and length(endpoint) <= 2048
    and endpoint ~ '^https://(fcm[.]googleapis[.]com/fcm/send|web[.]push[.]apple[.]com)/[^?#[:space:]]+$';
$$;

create or replace function public.save_reflow_push_subscription(
  device_endpoint text, device_p256dh text, device_auth text, device_language text
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select from public.patients where id = (select auth.uid())) then
    raise exception 'Patient subscription is not available' using errcode = '42501';
  end if;
  if not reflow_private.is_push_endpoint(device_endpoint)
    or device_p256dh is null or device_p256dh !~ '^[A-Za-z0-9_-]{87}$'
    or device_auth is null or device_auth !~ '^[A-Za-z0-9_-]{22}$'
    or device_language is null or device_language not in ('en', 'ar') then
    return false;
  end if;
  -- A browser can move its existing subscription when the signed-in patient changes.
  -- The endpoint alone is insufficient proof that the caller controls the subscription.
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_secret, language)
  values (auth.uid(), device_endpoint, device_p256dh, device_auth, device_language)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, language = excluded.language
    where push_subscriptions.p256dh = excluded.p256dh and push_subscriptions.auth_secret = excluded.auth_secret;
  return found;
end;
$$;

create or replace function public.subscribe_monitor_account(device_endpoint text, device_p256dh text, device_auth text, device_language text)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select from public.app_users where id = (select auth.uid()) and role in ('patient','caregiver','pharmacist')) then return false; end if;
  if not reflow_private.is_push_endpoint(device_endpoint)
    or device_p256dh is null or device_p256dh !~ '^[A-Za-z0-9_-]{87}$' or device_auth is null or device_auth !~ '^[A-Za-z0-9_-]{22}$'
    or device_language is null or device_language not in ('en','ar') then return false; end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_secret, language)
  values (auth.uid(), device_endpoint, device_p256dh, device_auth, device_language)
  on conflict (endpoint) do update set user_id = excluded.user_id, language = excluded.language
  where push_subscriptions.p256dh = excluded.p256dh and push_subscriptions.auth_secret = excluded.auth_secret;
  return found;
end;
$$;

revoke execute on function reflow_private.may_notice(uuid, uuid), reflow_private.summary_day_at(timestamptz),
  reflow_private.summary_due(date), reflow_private.summary_of(uuid, date), reflow_private.notices_of(uuid, timestamptz),
  reflow_private.notice_current(reflow_private.notices), reflow_private.notice_expires(reflow_private.notices),
  reflow_private.is_push_endpoint(text), public.my_notices(), public.register_app_device(text, text),
  public.remove_app_device(text), public.claim_notices(uuid, text[]), public.finish_notice(uuid, uuid, text)
  from public, anon, authenticated, service_role;
grant execute on function public.my_notices(), public.register_app_device(text, text), public.remove_app_device(text)
  to authenticated;
grant execute on function public.claim_notices(uuid, text[]), public.finish_notice(uuid, uuid, text) to service_role;

-- Every visitor shares the demo accounts, so a phone that tried the demo does not stay on one for longer than a day.
select cron.schedule('reflow-demo-phones', '0 0 * * *',
  'delete from reflow_private.app_devices where reflow_private.is_demo_account(account_id)');
