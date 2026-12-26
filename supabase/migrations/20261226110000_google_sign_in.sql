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

create function public.google_state() returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when exists (select from reflow_private.pharmacist_requests where id = viewer.id and approved_at is null) then 'waiting'
    when not exists (select from public.app_users where id = viewer.id) then 'new'
    when reflow_private.has_password(viewer.id)
      and exists (select from auth.identities where user_id = viewer.id and provider = 'google')
      and not exists (select from reflow_private.google_links where account_id = viewer.id) then 'confirm'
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

-- The server calls this after it checked the password or set a new one.
create function public.confirm_google_link(account uuid) returns void
language sql security definer set search_path = ''
as $$
  insert into reflow_private.google_links (account_id) values (account) on conflict do nothing;
$$;

-- A login without a role can hold a password that somebody chose without proving the email. It goes when the owner
-- of the email signs in with Google. The person then has no password, so the account asks for Google where it would ask for one.
create function public.drop_unproven_password(account uuid) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update auth.users as login set encrypted_password = null
  where login.id = drop_unproven_password.account
    and not exists (select from public.app_users where id = login.id)
    and exists (select from auth.identities where user_id = login.id and provider = 'google');
  return found;
end;
$$;

revoke execute on function reflow_private.has_password(uuid), public.google_state(), public.my_login(),
  public.confirm_google_link(uuid), public.drop_unproven_password(uuid) from public, anon, authenticated, service_role;
grant execute on function public.google_state(), public.my_login() to authenticated;
grant execute on function public.confirm_google_link(uuid), public.drop_unproven_password(uuid) to service_role;
