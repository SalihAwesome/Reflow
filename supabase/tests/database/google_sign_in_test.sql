begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(24);

-- 01 password patient, 02 Google-only patient, 03 waiting pharmacist with a password, 04 new Google login,
-- 05 password patient without a Google login, 06 password login without a role
insert into auth.users (id, email, encrypted_password) select ('45000000-0000-4000-8000-00000000000' || n)::uuid, 'google-' || n || '@reflow.test',
  case when n in (2, 4) then '' else 'fixture-hash' end from generate_series(1, 6) as n;
insert into auth.identities (provider_id, user_id, identity_data, provider)
select 'sub-' || n, ('45000000-0000-4000-8000-00000000000' || n)::uuid, '{}', 'google' from unnest(array[1, 2, 3, 4, 6]) as n;
insert into public.pharmacies (id, name, fake) values ('45000000-0000-4000-8000-000000000010', 'Google fixture', true);
insert into public.app_users (id, role, display_name, fake) select ('45000000-0000-4000-8000-00000000000' || n)::uuid, 'patient', 'Fixture', true
from unnest(array[1, 2, 5]) as n;
insert into public.patients (id, pharmacy_id, language, city, fake)
values ('45000000-0000-4000-8000-000000000001', '45000000-0000-4000-8000-000000000010', 'en', 'Doha', true);
select public.request_pharmacist_access('45000000-0000-4000-8000-000000000003', 'Sara', 'Clinic', 'QA-1');

create function pg_temp.sign_in(n integer, method text default 'oauth', age interval default '0') returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', '45000000-0000-4000-8000-00000000000' || n,
    'amr', jsonb_build_array(jsonb_build_object('method', method, 'timestamp', floor(extract(epoch from now() - age)))))::text, true)
$$;

set local role anon;
select throws_ok($$ select public.google_state() $$, '42501', null, 'a visitor has no state');
select throws_ok($$ select public.my_login() $$, '42501', null, 'a visitor has no login');
select throws_ok($$ select public.confirm_google_link('45000000-0000-4000-8000-000000000001') $$, '42501', null, 'a visitor cannot confirm a link');
reset role;
set local role authenticated;
select pg_temp.sign_in(1);
select throws_ok($$ select public.confirm_google_link('45000000-0000-4000-8000-000000000001') $$, '42501', null,
  'a session cannot confirm its own link');
select is(public.google_state(), 'confirm', 'a password account meets a new Google login');
select pg_temp.sign_in(2);
select is(public.google_state(), 'ready', 'an account without a password is ready');
select pg_temp.sign_in(3);
select is(public.google_state(), 'waiting', 'a waiting request waits');
select pg_temp.sign_in(4);
select is(public.google_state(), 'new', 'a login without an account is new');
select pg_temp.sign_in(5);
select is(public.google_state(), 'ready', 'a password account without a Google login is ready');
select pg_temp.sign_in(6);
select is(public.google_state(), 'new', 'a login without a role is new');

select pg_temp.sign_in(1);
select is(public.my_login(), '{"id": "45000000-0000-4000-8000-000000000001", "password": true, "google": true, "googleNow": true}'::jsonb,
  'a fresh Google sign-in to a password account');
select pg_temp.sign_in(2, 'oauth', '11 minutes');
select is(public.my_login() ->> 'googleNow', 'false', 'a Google sign-in of eleven minutes ago is old');
select is(public.my_login() ->> 'google', 'true', 'the session still came from Google');
select is(public.my_login() ->> 'password', 'false', 'a Google account has no password');
select pg_temp.sign_in(2, 'password');
select is(public.my_login() ->> 'google', 'false', 'a password sign-in is not a Google sign-in');
select is(public.my_login() ->> 'googleNow', 'false', 'a password sign-in does not count as a fresh Google sign-in');
reset role;

set local role service_role;
select lives_ok($$ select public.confirm_google_link('45000000-0000-4000-8000-000000000001'),
  public.confirm_google_link('45000000-0000-4000-8000-000000000001') $$, 'the server confirms a link, also twice');
reset role;
update auth.users set encrypted_password = 'another-hash' where id = '45000000-0000-4000-8000-000000000001';
set local role authenticated;
select pg_temp.sign_in(1);
select is(public.google_state(), 'ready', 'a confirmed link stays confirmed after a new password');
reset role;

-- 01 has an account, 06 has none, and nobody but the server may ask.
set local role authenticated;
select throws_ok($$ select public.drop_unproven_password('45000000-0000-4000-8000-000000000006') $$, '42501', null,
  'a session cannot drop a password');
reset role;
set local role service_role;
select is(public.drop_unproven_password('45000000-0000-4000-8000-000000000001'), false, 'an account keeps its password');
select is(public.drop_unproven_password('45000000-0000-4000-8000-000000000006'), true, 'a password without an account goes');
reset role;
set local role authenticated;
select pg_temp.sign_in(6);
select is(public.my_login() ->> 'password', 'false', 'and the person has no password then');
reset role;

set local role service_role;
select is(public.delete_account('45000000-0000-4000-8000-000000000001'), true, 'an account with a confirmed link can be deleted');
reset role;
select is((select count(*) from reflow_private.google_links), 0::bigint, 'its link goes with it');

select * from finish();
rollback;
