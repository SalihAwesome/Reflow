insert into storage.buckets (id, name, public)
values ('box-photos', 'box-photos', false)
on conflict (id) do update set public = false;

create table reflow_private.box_photo_deletions (
  plan_version_id uuid not null,
  photo_path text not null,
  primary key (plan_version_id, photo_path)
);
alter table reflow_private.box_photo_deletions enable row level security;
revoke all on reflow_private.box_photo_deletions from public, anon, authenticated, service_role;

create function reflow_private.queue_box_photo_deletions() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Two approvals may detach different medicines that share an object key.
  -- Lock the keys in a stable order before checking for surviving references.
  perform pg_advisory_xact_lock(hashtextextended(keys.photo_path, 0))
  from (
    select distinct medicine.photo_path
    from public.plan_lines as line
    join public.medicines as medicine on medicine.id = line.medicine_id
      and medicine.patient_id = line.patient_id
    where line.plan_version_id = new.id and medicine.photo_path is not null and not medicine.keep_photo
    order by medicine.photo_path
  ) as keys;

  -- Select the exact version's medicines and take the consent decision under a row lock.
  with candidates as (
    select medicine.id, medicine.photo_path
    from public.medicines as medicine
    where medicine.photo_path is not null and not medicine.keep_photo
      and exists (
        select from public.plan_lines as line
        where line.plan_version_id = new.id and line.medicine_id = medicine.id
          and line.patient_id = medicine.patient_id
      )
    for update of medicine
  ), detached as (
    update public.medicines as medicine
    set photo_path = null,
      missing_reasons = jsonb_set(medicine.missing_reasons, '{photo}',
        to_jsonb('Photo removed from the medicine after pharmacist approval'::text))
    from candidates
    where medicine.id = candidates.id
    returning medicine.id, candidates.photo_path
  )
  insert into reflow_private.box_photo_deletions (plan_version_id, photo_path)
  select distinct new.id, detached.photo_path from detached
  where btrim(detached.photo_path) <> ''
    and not exists (
      select from public.medicines as other
      where other.photo_path = detached.photo_path
        and not exists (select from detached as removed where removed.id = other.id)
    )
  on conflict do nothing;
  return null;
end;
$$;
revoke execute on function reflow_private.queue_box_photo_deletions() from public, anon, authenticated, service_role;

create trigger queue_box_photo_deletions after update of status on public.plan_versions
for each row when (old.status = 'draft' and new.status = 'approved')
execute function reflow_private.queue_box_photo_deletions();
comment on trigger queue_box_photo_deletions on public.plan_versions is
  '{"status":"default","id":"D19","retention":"Keep box photos through pharmacist review. Delete at approval unless the patient chose to keep them."}';

-- Pending keys survive a Storage failure and can be acknowledged only by the server.
create function public.pending_box_photo_deletions(version_id uuid) returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(photo_path order by photo_path), '{}'::text[])
  from reflow_private.box_photo_deletions
  where plan_version_id = version_id;
$$;

create function public.complete_box_photo_deletions(version_id uuid, paths text[]) returns void
language sql security definer set search_path = ''
as $$
  delete from reflow_private.box_photo_deletions
  where plan_version_id = version_id and photo_path = any(paths);
$$;

revoke execute on function public.pending_box_photo_deletions(uuid), public.complete_box_photo_deletions(uuid, text[])
  from public, anon, authenticated, service_role;
grant execute on function public.pending_box_photo_deletions(uuid), public.complete_box_photo_deletions(uuid, text[])
  to service_role;
