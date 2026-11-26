create table reflow_private.notification_firings (
  id uuid primary key,
  version_id uuid not null references public.plan_versions (id) on delete cascade,
  dose_id uuid not null,
  fired_at_ms bigint not null check (fired_at_ms between 0 and 281474976710655),
  received_at timestamptz not null default clock_timestamp()
);

create index notification_firings_version_id on reflow_private.notification_firings (version_id, received_at);
alter table reflow_private.notification_firings enable row level security;
revoke all on reflow_private.notification_firings from public, anon, authenticated, service_role;

create function public.record_reflow_notification_firing(
  plan_version uuid, scheduled_dose uuid, firing_id uuid, corrected_fired_at_ms bigint
) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform from public.plan_versions as version
    join public.plans as plan on plan.id = version.plan_id
    where version.id = plan_version and version.status in ('active', 'ended')
      and version.accepted_at is not null and plan.patient_id = (select auth.uid())
    for share of version;
  if not found then
    raise exception 'Notification firing is unavailable for this plan' using errcode = '42501';
  end if;

  insert into reflow_private.notification_firings (id, version_id, dose_id, fired_at_ms)
  values (firing_id, plan_version, scheduled_dose, corrected_fired_at_ms)
  on conflict (id) do nothing;
  perform public.record_reflow_notification_shown(plan_version, scheduled_dose);
end;
$$;

revoke execute on function public.record_reflow_notification_firing(uuid, uuid, uuid, bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.record_reflow_notification_firing(uuid, uuid, uuid, bigint) to authenticated;
