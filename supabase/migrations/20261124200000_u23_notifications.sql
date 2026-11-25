alter table public.push_subscriptions
  add column language text not null default 'en' check (language in ('en', 'ar'));

create table reflow_private.notification_shown (
  version_id uuid not null references public.plan_versions (id) on delete cascade,
  dose_id uuid not null,
  primary key (version_id, dose_id)
);

create table reflow_private.notification_pushes (
  version_id uuid not null references public.plan_versions (id) on delete cascade,
  subscription_id uuid not null references public.push_subscriptions (id) on delete cascade,
  tag text not null,
  attempt_id uuid not null,
  lease_until timestamptz not null,
  sent boolean not null default false,
  primary key (version_id, subscription_id, tag)
);
create index notification_pushes_subscription on reflow_private.notification_pushes (subscription_id);

alter table reflow_private.notification_shown enable row level security;
alter table reflow_private.notification_pushes enable row level security;
revoke all on reflow_private.notification_shown, reflow_private.notification_pushes from public, anon, authenticated, service_role;

create function public.save_reflow_push_subscription(
  device_endpoint text, device_p256dh text, device_auth text, device_language text
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select from public.patients where id = (select auth.uid())) then
    raise exception 'Patient subscription is not available' using errcode = '42501';
  end if;
  if device_endpoint is null or length(device_endpoint) > 2048
    or device_endpoint !~ '^https://fcm[.]googleapis[.]com/fcm/send/[^?#[:space:]]+$'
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

create function public.record_reflow_notification_shown(plan_version uuid, scheduled_dose uuid) returns void
language sql security definer set search_path = ''
as $$
  insert into reflow_private.notification_shown (version_id, dose_id)
  select v.id, scheduled_dose
  from public.plan_versions as v
  join public.plans as plan on plan.id = v.plan_id
  where v.id = plan_version and v.status = 'active' and plan.patient_id = (select auth.uid())
  on conflict do nothing
$$;

create function public.reflow_push_targets(after_patient uuid) returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'patientId', p.id, 'city', p.city, 'offsetMs', case when p.fake then coalesce(ds.clock_offset_ms, 0) else 0 end,
    'plan', jsonb_build_object('id', v.id, 'version', v.version, 'pharmacist', v.pharmacist_name, 'lines', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'id', l.id, 'medicineId', l.medicine_id, 'name', coalesce(m.active_ingredient, m.product_id),
        'photo', false, 'kind', l.kind, 'slot', l.slot, 'timing', l.timing,
        'quantity', l.dose_quantity, 'unit', l.dose_unit
      ) order by l.id), '[]'::jsonb)
      from public.plan_lines as l
      join public.medicines as m on (m.id, m.patient_id) = (l.medicine_id, l.patient_id)
      where l.plan_version_id = v.id and l.kind = 'scheduled'
    )),
    'subscriptions', (
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'language', s.language, 'endpoint', s.endpoint,
        'keys', jsonb_build_object('p256dh', s.p256dh, 'auth', s.auth_secret)
      ) order by s.id)
      from public.push_subscriptions as s where s.user_id = p.id
    )
  ) order by p.id), '[]'::jsonb)
  from (
    select patient.id, patient.city, patient.fake, patient.pharmacy_id
    from public.patients as patient
    where (after_patient is null or patient.id > after_patient)
      and exists (select from public.push_subscriptions where user_id = patient.id)
      and exists (
        select from public.plans as plan join public.plan_versions as v on v.plan_id = plan.id
        where plan.patient_id = patient.id and v.status = 'active'
      )
    order by patient.id
    limit 50
  ) as p
  join lateral (
    select version.id, version.version, version.pharmacist_name
    from public.plans as plan
    join public.plan_versions as version on version.plan_id = plan.id
    where plan.patient_id = p.id and version.status = 'active'
    order by version.accepted_at desc, version.id
    limit 1
  ) as v on true
  left join public.demo_state as ds on ds.pharmacy_id = p.pharmacy_id and ds.fake
$$;

create function public.claim_reflow_push(
  plan_version uuid, device_id uuid, notification_tag text, scheduled_doses uuid[], push_attempt uuid
) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  insert into reflow_private.notification_pushes (version_id, subscription_id, tag, attempt_id, lease_until)
  select v.id, s.id, notification_tag, push_attempt, clock_timestamp() + interval '1 minute'
  from public.plan_versions as v
  join public.plans as plan on plan.id = v.plan_id
  join public.push_subscriptions as s on s.id = device_id and s.user_id = plan.patient_id
  where v.id = plan_version and v.status = 'active'
    and not exists (
      select from reflow_private.notification_shown as shown
      where shown.version_id = v.id and shown.dose_id::text = notification_tag
    )
    and exists (
      select from unnest(scheduled_doses) as candidate(dose_id)
      where not exists (
        select from public.dose_logs as log
        where log.plan_version_id = v.id and log.dose_id = candidate.dose_id::text and log.status = 'taken'
      )
    )
  on conflict (version_id, subscription_id, tag) do update
    set attempt_id = excluded.attempt_id, lease_until = excluded.lease_until
    where notification_pushes.lease_until <= clock_timestamp() and not notification_pushes.sent;
  return found;
end;
$$;

create function public.finish_reflow_push(
  plan_version uuid, device_id uuid, notification_tag text, push_attempt uuid, outcome text
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if outcome = 'expired' then
    -- Match the attempt before deleting. A stale worker cannot retire a newer subscription.
    delete from public.push_subscriptions as s
    using reflow_private.notification_pushes as claim, public.plan_versions as v, public.plans as plan
    where s.id = claim.subscription_id and s.id = device_id and claim.version_id = plan_version
      and claim.tag = notification_tag and claim.attempt_id = push_attempt
      and v.id = claim.version_id and plan.id = v.plan_id and s.user_id = plan.patient_id;
  elsif outcome = 'sent' then
    update reflow_private.notification_pushes as claim set sent = true
    where claim.version_id = plan_version and claim.subscription_id = device_id
      and claim.tag = notification_tag and claim.attempt_id = push_attempt;
  else
    delete from reflow_private.notification_pushes as claim
    where claim.version_id = plan_version and claim.subscription_id = device_id
      and claim.tag = notification_tag and claim.attempt_id = push_attempt and not claim.sent;
  end if;
end;
$$;

revoke execute on function public.save_reflow_push_subscription(text, text, text, text),
  public.record_reflow_notification_shown(uuid, uuid), public.reflow_push_targets(uuid),
  public.claim_reflow_push(uuid, uuid, text, uuid[], uuid),
  public.finish_reflow_push(uuid, uuid, text, uuid, text)
  from public, anon, authenticated, service_role;


grant execute on function public.save_reflow_push_subscription(text, text, text, text),
  public.record_reflow_notification_shown(uuid, uuid) to authenticated;
grant execute on function public.reflow_push_targets(uuid),
  public.claim_reflow_push(uuid, uuid, text, uuid[], uuid),
  public.finish_reflow_push(uuid, uuid, text, uuid, text) to service_role;
