-- How often a sign-up or a reset mail was asked for, for the website and the app together.
-- A key is a keyed hash that the server computes, so no email and no network address is stored.
create table reflow_private.attempts (
  id bigint generated always as identity primary key,
  key text not null check (key ~ '^[0-9a-f]{64}$'),
  made_at timestamptz not null default now()
);
create index attempts_key on reflow_private.attempts (key, made_at);
create index attempts_age on reflow_private.attempts (made_at);
alter table reflow_private.attempts enable row level security;
revoke all on reflow_private.attempts from public, anon, authenticated, service_role;

-- Counts one attempt and answers whether it may happen: 5 an hour for one email, 30 an hour for one network address.
-- A refused attempt is not counted, so someone who keeps trying does not push the end of the wait away.
create function public.take_attempt(email_key text, address_key text) returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  -- Requests that share a key wait for each other, always in the same order.
  perform pg_advisory_xact_lock(hashtextextended(key, 0))
  from unnest(array[email_key, address_key]) as key order by key;
  delete from reflow_private.attempts where id in (
    select id from reflow_private.attempts where made_at <= now() - interval '1 hour' for update skip locked);
  if (select count(*) from reflow_private.attempts where key = email_key and made_at > now() - interval '1 hour') >= 5
    or (select count(*) from reflow_private.attempts where key = address_key and made_at > now() - interval '1 hour') >= 30 then
    return false;
  end if;
  insert into reflow_private.attempts (key) values (email_key), (address_key);
  return true;
end;
$$;

revoke execute on function public.take_attempt(text, text) from public, anon, authenticated, service_role;
grant execute on function public.take_attempt(text, text) to service_role;
