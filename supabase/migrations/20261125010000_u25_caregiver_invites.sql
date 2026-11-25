-- Invitations are short-lived bearer credentials. Only their hashes are stored.
alter policy plan_versions_select on public.plan_versions using (
  status <> 'draft' and exists (
    select from public.plans as plan where plan.id = plan_versions.plan_id
      and (plan.patient_id = (select auth.uid()) or plan_versions.status in ('active','ended'))
  )
);

create table reflow_private.caregiver_invites (
  patient_id uuid primary key references public.patients(id) on delete cascade,
  token_hash bytea not null unique check (octet_length(token_hash) = 32),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at > created_at),
  accepted_by uuid references public.app_users(id) on delete restrict,
  accepted_at timestamptz,
  check ((accepted_by is null) = (accepted_at is null))
);
create index caregiver_invites_acceptor on reflow_private.caregiver_invites(accepted_by);
alter table reflow_private.caregiver_invites enable row level security;
revoke all on reflow_private.caregiver_invites from public, anon, authenticated, service_role;

create function public.create_caregiver_invite() returns text
language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid;
  invitation text;
begin
  select patient.id into owner_id from public.patients as patient
  join public.app_users as account on account.id = patient.id and account.role = 'patient'
  where patient.id = (select auth.uid()) for update of patient;
  if owner_id is null then return null; end if;
  invitation := encode(extensions.gen_random_bytes(32), 'hex');
  insert into reflow_private.caregiver_invites(patient_id, token_hash, expires_at)
  values (owner_id, extensions.digest(invitation,'sha256'), now() + interval '24 hours')
  on conflict (patient_id) do update set token_hash = excluded.token_hash,
    created_at = excluded.created_at, expires_at = excluded.expires_at, accepted_by = null, accepted_at = null;
  return invitation;
end;
$$;

create function public.accept_caregiver_invite(invitation text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  receiver public.app_users;
  invite reflow_private.caregiver_invites;
  is_fake boolean;
begin
  if invitation is null or invitation !~ '^[a-f0-9]{64}$' then return false; end if;
  select * into receiver from public.app_users where id = (select auth.uid()) and role = 'caregiver' for share;
  if receiver.id is null then return false; end if;
  select * into invite from reflow_private.caregiver_invites
  where token_hash = extensions.digest(invitation,'sha256') for update;
  if invite.patient_id is null or invite.expires_at <= now() then return false; end if;
  if invite.accepted_by is not null then
    return invite.accepted_by = receiver.id and exists (
      select from public.caregiver_links where patient_id = invite.patient_id and caregiver_id = receiver.id and revoked_at is null
    );
  end if;
  select fake into is_fake from public.patients where id = invite.patient_id;
  insert into public.caregiver_links(patient_id, caregiver_id, fake)
  values (invite.patient_id, receiver.id, is_fake and receiver.fake)
  on conflict (patient_id, caregiver_id) do update set linked_at = now(), revoked_at = null, fake = excluded.fake;
  update reflow_private.caregiver_invites set accepted_by = receiver.id, accepted_at = now()
  where patient_id = invite.patient_id;
  return true;
end;
$$;

create function public.revoke_caregiver(target_caregiver uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid();
begin
  -- Lock pending/redeemed invites before links, matching acceptance.
  perform from reflow_private.caregiver_invites where patient_id = owner_id for update;
  update public.caregiver_links as link set revoked_at = greatest(now(), link.linked_at)
  where link.patient_id = owner_id and link.caregiver_id = target_caregiver and link.revoked_at is null
    and exists (select from public.app_users where id = owner_id and role = 'patient');
  if not found then
    return exists (select from public.caregiver_links as link
      join public.app_users as owner on owner.id = link.patient_id and owner.role = 'patient'
      where link.patient_id = owner_id and link.caregiver_id = target_caregiver and link.revoked_at is not null);
  end if;
  delete from reflow_private.caregiver_invites where patient_id = owner_id;
  return true;
end;
$$;

create function public.preview_caregiver_invite(invitation text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('patientName', owner.display_name)
  from reflow_private.caregiver_invites as invite
  join public.app_users as owner on owner.id = invite.patient_id
  join public.app_users as receiver on receiver.id = (select auth.uid()) and receiver.role = 'caregiver'
  where invitation ~ '^[a-f0-9]{64}$' and invite.token_hash = extensions.digest(invitation, 'sha256')
    and invite.expires_at > now() and (invite.accepted_by is null or invite.accepted_by = receiver.id)
$$;

create function public.caregiver_context() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'role', viewer.role, 'id', viewer.id, 'name', viewer.display_name,
    'links', coalesce((
      select jsonb_agg(jsonb_build_object('id', account.id, 'name', account.display_name) order by link.linked_at, account.id)
      from public.caregiver_links as link join public.app_users as account on account.id = link.caregiver_id
      where viewer.role = 'patient' and link.patient_id = viewer.id and link.revoked_at is null
    ), '[]'::jsonb),
    'patients', coalesce((
      select jsonb_agg(jsonb_build_object('id', patient.id, 'name', account.display_name, 'city', patient.city, 'fake', patient.fake,
        'active', (
          select jsonb_build_object('id', version.id, 'version', version.version, 'pharmacist', version.pharmacist_name,
            'lines', (select coalesce(jsonb_agg(jsonb_build_object(
              'id', line.id, 'medicineId', medicine.id, 'name', coalesce(medicine.active_ingredient, medicine.product_id),
              'productId', medicine.product_id, 'photo', false, 'kind', line.kind,
              'slot', line.slot, 'timing', line.timing, 'quantity', line.dose_quantity, 'unit', line.dose_unit
            ) order by line.id), '[]'::jsonb)
            from public.plan_lines as line join public.medicines as medicine on medicine.id = line.medicine_id
            where line.plan_version_id = version.id))
          from public.plans as plan join public.plan_versions as version on version.plan_id = plan.id
          where plan.patient_id = patient.id and version.status = 'active'
          order by version.accepted_at desc, version.id limit 1
        )) order by account.display_name, patient.id)
      from public.caregiver_links as link join public.patients as patient on patient.id = link.patient_id
      join public.app_users as account on account.id = patient.id
      where viewer.role = 'caregiver' and link.caregiver_id = viewer.id and link.revoked_at is null
    ), '[]'::jsonb)
  ) from public.app_users as viewer where viewer.id = (select auth.uid()) and viewer.role in ('patient','caregiver')
$$;

revoke execute on function public.create_caregiver_invite(), public.accept_caregiver_invite(text),
  public.preview_caregiver_invite(text), public.revoke_caregiver(uuid), public.caregiver_context() from public, anon, authenticated, service_role;
grant execute on function public.create_caregiver_invite(), public.accept_caregiver_invite(text),
  public.preview_caregiver_invite(text), public.revoke_caregiver(uuid), public.caregiver_context() to authenticated;
