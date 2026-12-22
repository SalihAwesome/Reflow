-- A pharmacist asks for access and an admin approves it. Until then the login has no role and opens nothing.
create table reflow_private.pharmacist_requests (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (btrim(display_name) <> ''),
  workplace text not null check (btrim(workplace) <> ''),
  licence_number text not null check (btrim(licence_number) <> ''),
  requested_at timestamptz not null default now(),
  approved_by uuid references public.app_users (id) on delete restrict,
  approved_at timestamptz,
  check ((approved_by is null) = (approved_at is null))
);
create index pharmacist_requests_approver on reflow_private.pharmacist_requests (approved_by);
alter table reflow_private.pharmacist_requests enable row level security;
revoke all on reflow_private.pharmacist_requests from public, anon, authenticated, service_role;

create function public.request_pharmacist_access(account uuid, name text, workplace text, licence text) returns void
language sql security definer set search_path = ''
as $$
  insert into reflow_private.pharmacist_requests (id, display_name, workplace, licence_number)
  values (account, btrim(name), btrim(workplace), btrim(licence));
$$;

create function public.pharmacist_request_waiting() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select from reflow_private.pharmacist_requests where id = (select auth.uid()) and approved_at is null);
$$;

create function public.admin_pharmacist_requests() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select case when reflow_private.is_admin() then coalesce((
    select jsonb_agg(jsonb_build_object('id', request.id, 'name', request.display_name, 'email', login.email,
      'workplace', request.workplace, 'licence', request.licence_number, 'requestedAt', request.requested_at)
      order by request.requested_at, request.id)
    from reflow_private.pharmacist_requests as request join auth.users as login on login.id = request.id
    where request.approved_at is null
  ), '[]'::jsonb) end;
$$;

create function public.approve_pharmacist(request uuid, pharmacy uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  waiting reflow_private.pharmacist_requests;
begin
  if not reflow_private.is_admin() then
    raise exception 'Only an admin can approve a pharmacist' using errcode = '42501';
  end if;
  select * into waiting from reflow_private.pharmacist_requests where id = request and approved_at is null for update;
  if waiting.id is null then return false; end if;
  insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake)
  select waiting.id, 'pharmacist', place.id, waiting.display_name, waiting.licence_number, place.fake
  from public.pharmacies as place where place.id = pharmacy;
  if not found then return false; end if;
  update reflow_private.pharmacist_requests set approved_by = auth.uid(), approved_at = now() where id = request;
  return true;
end;
$$;

create function public.my_account() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', viewer.id, 'role', viewer.role, 'name', viewer.display_name, 'email', login.email,
    'demo', reflow_private.is_demo_account(viewer.id))
  from public.app_users as viewer join auth.users as login on login.id = viewer.id
  where viewer.id = (select auth.uid());
$$;

-- Everyone shares the demo accounts, so nobody can rename one.
create function public.rename_account(new_name text) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  if char_length(btrim(new_name)) not between 1 and 120 or reflow_private.is_demo_account(auth.uid()) then return false; end if;
  update public.app_users set display_name = btrim(new_name) where id = auth.uid();
  return found;
end;
$$;

create function reflow_private.can_delete_account(account uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select not reflow_private.is_demo_account(account)
    and exists (select from public.app_users where id = account and role in ('patient', 'caregiver'));
$$;

-- Only the Storage API can delete a photo, so the server removes these files before it calls delete_account.
create function public.account_photos(account uuid) returns text[]
language sql stable security definer set search_path = ''
as $$
  select case when reflow_private.can_delete_account(account) then array(
    select photo.name from storage.objects as photo
    where photo.bucket_id = 'box-photos' and split_part(photo.name, '/', 1) = account::text
    order by photo.name
  ) end;
$$;

create function public.delete_account(account uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  entry record;
begin
  if not reflow_private.can_delete_account(account) then return false; end if;
  perform from public.app_users where id = account for update;
  if cardinality(public.account_photos(account)) > 0 then
    raise exception 'The box photos of this account still exist' using errcode = '55000';
  end if;

  delete from reflow_private.box_photo_deletions where plan_version_id in (
    select version.id from public.plan_versions as version join public.plans as plan on plan.id = version.plan_id
    where plan.patient_id = account);
  delete from reflow_private.caregiver_invites where accepted_by = account;
  for entry in select * from reflow_private.demo_rows() order by step desc loop
    execute format('delete from %s where %s', entry.target, entry.owned) using array[account], array[account];
  end loop;
  delete from public.app_users where id = account;
  delete from auth.users where id = account;
  return true;
end;
$$;

revoke execute on function public.request_pharmacist_access(uuid, text, text, text), public.pharmacist_request_waiting(),
  public.admin_pharmacist_requests(), public.approve_pharmacist(uuid, uuid), public.my_account(), public.rename_account(text),
  reflow_private.can_delete_account(uuid), public.account_photos(uuid), public.delete_account(uuid)
  from public, anon, authenticated, service_role;
grant execute on function public.pharmacist_request_waiting(), public.admin_pharmacist_requests(),
  public.approve_pharmacist(uuid, uuid), public.my_account(), public.rename_account(text) to authenticated;
grant execute on function public.request_pharmacist_access(uuid, text, text, text), public.account_photos(uuid),
  public.delete_account(uuid) to service_role;
