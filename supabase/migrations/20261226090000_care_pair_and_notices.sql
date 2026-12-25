-- Who a patient's own pharmacist is, and the messages that wait for a phone or a browser.
-- Everything here is new, so the website and the app that are live before this release keep working.

-- The pharmacist who approved the patient's newest plan, while they still work at the patient's pharmacy.
-- Every visitor shares the demo accounts, so a demo account is never paired with a real person.
create function reflow_private.patient_pharmacist(patient uuid) returns uuid
language sql stable security definer set search_path = ''
as $$
  select staff.id
  from public.patients as owner
  cross join lateral (
    select version.approved_by from public.plan_versions as version join public.plans as plan on plan.id = version.plan_id
    where plan.patient_id = owner.id and version.status in ('approved', 'active')
    order by version.approved_at desc, version.version desc limit 1
  ) as newest
  join public.app_users as staff on staff.id = newest.approved_by
  where owner.id = patient and staff.role = 'pharmacist' and staff.pharmacy_id = owner.pharmacy_id
    and reflow_private.is_demo_account(staff.id) = reflow_private.is_demo_account(owner.id);
$$;

-- One row for each installed app that someone is signed in to.
create table reflow_private.app_devices (
  -- What Firebase needs to reach this app.
  address text primary key check (char_length(address) between 1 and 4096),
  account_id uuid not null references public.app_users (id) on delete cascade,
  language text not null check (language in ('en', 'ar')),
  seen_at timestamptz not null default now()
);
create index app_devices_account on reflow_private.app_devices (account_id);

-- A row tells one app or one browser that there is something to look at. It holds no health data.
create table reflow_private.notices (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references public.app_users (id) on delete cascade,
  kind text not null check (kind in ('alert', 'summary', 'chat')),
  address text references reflow_private.app_devices (address) on update cascade on delete cascade,
  subscription_id uuid references public.push_subscriptions (id) on delete cascade,
  alert_id uuid references public.alerts (id) on delete cascade,
  summary_day date,
  available_at timestamptz not null default now(),
  attempt_id uuid,
  lease_until timestamptz,
  attempts integer not null default 0,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  check ((address is null) <> (subscription_id is null)),
  check ((kind = 'alert') = (alert_id is not null)),
  check ((kind = 'summary') = (summary_day is not null)),
  unique (address, alert_id),
  unique (address, account_id, summary_day)
);
create index notices_waiting on reflow_private.notices (available_at) where sent_at is null;
create index notices_account on reflow_private.notices (account_id);
create index notices_alert on reflow_private.notices (alert_id);
create index notices_subscription on reflow_private.notices (subscription_id);
-- Several chat messages in a row need one notice, until the server has picked it up.
create unique index notices_chat_app on reflow_private.notices (address, account_id) where kind = 'chat' and sent_at is null and attempt_id is null;
create unique index notices_chat_browser on reflow_private.notices (subscription_id, account_id) where kind = 'chat' and sent_at is null and attempt_id is null;

alter table reflow_private.app_devices enable row level security;
alter table reflow_private.notices enable row level security;
revoke all on reflow_private.app_devices, reflow_private.notices from public, anon, authenticated, service_role;

-- Asks the website to send what waits. The request starts after the commit, and the job of every minute repeats what fails.
create function reflow_private.wake_dispatcher() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  destination text;
  secret text;
begin
  select decrypted_secret into destination from vault.decrypted_secrets where name = 'reflow_notification_url';
  select decrypted_secret into secret from vault.decrypted_secrets where name = 'reflow_notification_cron_secret';
  if destination like 'https://%/api/notifications/cron' and length(secret) >= 32 then
    perform net.http_post(url := regexp_replace(destination, '/api/notifications/cron$', '/api/monitor/dispatch'),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-reflow-cron-secret', secret), body := '{}'::jsonb);
  end if;
exception when others then
  null;
end;
$$;

-- Tells every app and browser of this person that a new chat message waits. The notice never holds the message.
create function reflow_private.notify_chat(receiver uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  added integer;
  total integer := 0;
begin
  insert into reflow_private.notices (account_id, kind, address)
  select receiver, 'chat', device.address from reflow_private.app_devices as device where device.account_id = receiver
  on conflict do nothing;
  get diagnostics added = row_count;
  total := total + added;
  insert into reflow_private.notices (account_id, kind, subscription_id)
  select receiver, 'chat', subscription.id from public.push_subscriptions as subscription where subscription.user_id = receiver
  on conflict do nothing;
  get diagnostics added = row_count;
  if total + added > 0 then perform reflow_private.wake_dispatcher(); end if;
end;
$$;

revoke execute on function reflow_private.patient_pharmacist(uuid), reflow_private.wake_dispatcher(),
  reflow_private.notify_chat(uuid) from public, anon, authenticated, service_role;
