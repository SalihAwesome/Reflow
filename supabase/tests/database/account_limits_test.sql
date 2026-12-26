begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(12);

create function pg_temp.key(value text) returns text language sql as $$ select encode(extensions.digest(value, 'sha256'), 'hex') $$;
create function pg_temp.take(email text, address text, times integer) returns integer language sql as $$
  select count(*) filter (where public.take_attempt(pg_temp.key(email), pg_temp.key(address)))::integer from generate_series(1, times)
$$;

set local role anon;
select throws_ok($$ select public.take_attempt(repeat('a', 64), repeat('b', 64)) $$, '42501', null, 'a visitor cannot count attempts');
reset role;
set local role authenticated;
select throws_ok($$ select public.take_attempt(repeat('a', 64), repeat('b', 64)) $$, '42501', null, 'a session cannot count attempts');
reset role;
select ok(not has_table_privilege('service_role', 'reflow_private.attempts', 'select'), 'no role reads the attempts');

select is(pg_temp.take('one@reflow.test', '10.0.0.1', 7), 5, 'one email gets five attempts an hour');
select is(pg_temp.take('two@reflow.test', '10.0.0.1', 1), 1, 'another email from the same address still passes');
select is((select sum(pg_temp.take('many-' || n, '10.0.0.2', 1)) from generate_series(1, 33) as n), 30::bigint,
  'one address gets thirty attempts an hour');
select is(pg_temp.take('many-1', '10.0.0.3', 1), 1, 'the email of a refused address is not used up by the address');
select is(pg_temp.take('one@reflow.test', '10.0.0.4', 1), 0, 'a full email is refused from a new address');
select is((select count(*) from reflow_private.attempts where key = pg_temp.key('10.0.0.4')), 0::bigint, 'a refused attempt is not counted');
select throws_ok($$ select public.take_attempt('one@reflow.test', repeat('b', 64)) $$, '23514', null, 'a value that is not a hash is not stored');

update reflow_private.attempts set made_at = now() - interval '61 minutes';
select is(pg_temp.take('one@reflow.test', '10.0.0.1', 1), 1, 'after an hour the email passes again');
select is((select count(*) from reflow_private.attempts), 2::bigint, 'the old rows are gone');

select * from finish();
rollback;
