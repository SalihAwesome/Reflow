-- Sign-up never proved an email. So when a Google login meets an account with a password, the person
-- proves that password once or sets a new one. A row here says that this happened.
create table reflow_private.google_links (
  account_id uuid primary key references auth.users (id) on delete cascade,
  confirmed_at timestamptz not null default now()
);
alter table reflow_private.google_links enable row level security;
revoke all on reflow_private.google_links from public, anon, authenticated, service_role;

create function reflow_private.has_password(account uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select from auth.users where id = account and coalesce(encrypted_password, '') <> '');
$$;

-- Somebody chose a password for this email, and the owner of the email now arrives with Google for the first time.
create function reflow_private.unproven_password(account uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select reflow_private.has_password(account)
    and exists (select from auth.identities where user_id = account and provider = 'google')
    and not exists (select from reflow_private.google_links where account_id = account);
$$;

-- A pharmacist's request with an unproven password does not hold up the owner of the email, who starts as new.
create function public.google_state() returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when exists (select from reflow_private.pharmacist_requests where id = viewer.id and approved_at is null)
      and not reflow_private.unproven_password(viewer.id) then 'waiting'
    when not exists (select from public.app_users where id = viewer.id) then 'new'
    when reflow_private.unproven_password(viewer.id) then 'confirm'
    else 'ready'
  end
  from (select auth.uid() as id) as viewer;
$$;

-- How the person of this session can sign in. The methods and their times come from the verified token,
-- and renewing a session keeps the time of its sign-in.
create function public.my_login() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('id', auth.uid(), 'password', reflow_private.has_password(auth.uid()),
    'google', count(*) > 0,
    'googleNow', coalesce(max((entry ->> 'timestamp')::numeric) > extract(epoch from now() - interval '10 minutes'), false))
  from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) as entry
  where entry ->> 'method' = 'oauth';
$$;

-- The server calls this after it checked the password of the account.
create function public.confirm_google_link(account uuid) returns void
language sql security definer set search_path = ''
as $$
  insert into reflow_private.google_links (account_id) values (account) on conflict do nothing;
$$;

-- The person did not know the password of the account and set a new one, so somebody else may have made the account.
-- Whatever that person could still read or change it with goes before the link counts.
create function public.claim_google_account(account uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  -- Lock invites before links, as acceptance does.
  delete from reflow_private.caregiver_invites where patient_id = claim_google_account.account;
  update public.caregiver_links as link set revoked_at = greatest(now(), link.linked_at)
  where link.patient_id = claim_google_account.account and link.revoked_at is null;
  delete from public.push_subscriptions where user_id = claim_google_account.account;
  delete from reflow_private.app_devices where account_id = claim_google_account.account;
  delete from reflow_private.patient_phones where patient_id = claim_google_account.account;
  perform public.confirm_google_link(claim_google_account.account);
end;
$$;

-- An access token outlives its session by up to an hour. In that time, a session that was signed out
-- must not add a caregiver, a browser, a phone or a number, because those would stay.
create function reflow_private.require_open_session() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  session uuid := (auth.jwt() ->> 'session_id')::uuid;
begin
  if session is not null and not exists (select from auth.sessions where id = session) then
    raise sqlstate 'PT401' using message = 'The session has ended';
  end if;
  return new;
end;
$$;
create trigger require_open_session before insert on reflow_private.caregiver_invites
  for each row execute function reflow_private.require_open_session();
create trigger require_open_session before insert on public.push_subscriptions
  for each row execute function reflow_private.require_open_session();
create trigger require_open_session before insert on reflow_private.app_devices
  for each row execute function reflow_private.require_open_session();

-- A login without a role can hold a password that somebody chose without proving the email. It goes when the owner
-- of the email signs in with Google, and so does a pharmacist's request that came with it.
-- The person then has no password, so the account asks for Google where it would ask for one.
create function public.drop_unproven_password(account uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update auth.users as login set encrypted_password = null
  where login.id = drop_unproven_password.account
    and not exists (select from public.app_users where id = login.id)
    and exists (select from auth.identities where user_id = login.id and provider = 'google');
  if not found then return false; end if;
  delete from reflow_private.pharmacist_requests where id = drop_unproven_password.account and approved_at is null;
  return true;
end;
$$;

revoke execute on function reflow_private.has_password(uuid), reflow_private.unproven_password(uuid),
  reflow_private.require_open_session(), public.google_state(), public.my_login(),
  public.confirm_google_link(uuid), public.claim_google_account(uuid), public.drop_unproven_password(uuid) from public, anon, authenticated, service_role;
grant execute on function public.google_state(), public.my_login() to authenticated;
grant execute on function public.confirm_google_link(uuid), public.claim_google_account(uuid), public.drop_unproven_password(uuid) to service_role;
