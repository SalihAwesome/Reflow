begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(38);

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
select is(public.google_state(), 'new', 'a request with an unproven password does not hold up the owner of the email');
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

-- 03 finishes: the password and the request that came with it go, and a request without a password waits.
set local role service_role;
select is(public.drop_unproven_password('45000000-0000-4000-8000-000000000003'), true, 'the unproven password of a request goes');
reset role;
select is((select count(*) from reflow_private.pharmacist_requests where id = '45000000-0000-4000-8000-000000000003'), 0::bigint, 'the request goes with it');
select public.request_pharmacist_access('45000000-0000-4000-8000-000000000003', 'Sara', 'Clinic', 'QA-1');
set local role authenticated;
select pg_temp.sign_in(3);
select is(public.google_state(), 'waiting', 'a waiting request of the owner waits');
reset role;

-- Somebody made account 07 with this email. The owner sets a new password, and nothing of the other person stays.
insert into auth.users (id, email, encrypted_password) values ('45000000-0000-4000-8000-000000000007', 'google-7@reflow.test', 'fixture-hash');
insert into auth.identities (provider_id, user_id, identity_data, provider) values ('sub-7', '45000000-0000-4000-8000-000000000007', '{}', 'google');
insert into public.app_users (id, role, display_name, fake) values ('45000000-0000-4000-8000-000000000007', 'patient', 'Fixture', true);
insert into public.patients (id, pharmacy_id, language, city, fake)
values ('45000000-0000-4000-8000-000000000007', '45000000-0000-4000-8000-000000000010', 'en', 'Doha', true);
update public.app_users set role = 'caregiver' where id = '45000000-0000-4000-8000-000000000005';
insert into public.caregiver_links (caregiver_id, patient_id) values ('45000000-0000-4000-8000-000000000005', '45000000-0000-4000-8000-000000000007');
insert into reflow_private.app_devices (address, account_id, language) values ('phone-7', '45000000-0000-4000-8000-000000000007', 'en');
set local role authenticated;
select pg_temp.sign_in(7);
select is(public.set_my_phone('+97450000000'), 'saved', 'a phone number is on the account');
select throws_ok($$ select public.claim_google_account('45000000-0000-4000-8000-000000000007') $$, '42501', null, 'a session cannot claim an account');
reset role;
set local role service_role;
select lives_ok($$ select public.claim_google_account('45000000-0000-4000-8000-000000000007') $$, 'the server claims the account');
reset role;
select is((select count(*) from public.caregiver_links where patient_id = '45000000-0000-4000-8000-000000000007' and revoked_at is null), 0::bigint, 'no caregiver stays');
select is((select count(*) from reflow_private.app_devices where account_id = '45000000-0000-4000-8000-000000000007')
  + (select count(*) from reflow_private.patient_phones where patient_id = '45000000-0000-4000-8000-000000000007'), 0::bigint, 'no phone and no number stay');
set local role authenticated;
select pg_temp.sign_in(7);
select is(public.google_state(), 'ready', 'and the link counts');
reset role;

-- The other person's access token still lives for a while after their session has ended.
insert into auth.sessions (id, user_id) values ('45000000-0000-4000-8000-000000000071', '45000000-0000-4000-8000-000000000007');
create function pg_temp.with_session(session uuid) returns void language sql as $$
  select set_config('request.jwt.claims', jsonb_build_object('sub', '45000000-0000-4000-8000-000000000007', 'session_id', session)::text, true)
$$;
set local role authenticated;
select pg_temp.with_session('45000000-0000-4000-8000-000000000072');
select throws_ok($$ select public.create_caregiver_invite() $$, 'PT401', null, 'an ended session invites no caregiver');
select throws_ok($$ select public.register_app_device('phone-8', 'en') $$, 'PT401', null, 'an ended session adds no phone');
select throws_ok($$ select public.set_my_phone('+97450000001') $$, 'PT401', null, 'an ended session adds no number');
select throws_ok($$ select public.subscribe_monitor_account('https://fcm.googleapis.com/fcm/send/x9', repeat('a', 87), repeat('b', 22), 'en') $$,
  'PT401', null, 'an ended session adds no browser');
select pg_temp.with_session('45000000-0000-4000-8000-000000000071');
select isnt(public.create_caregiver_invite(), null, 'an open session invites a caregiver');
reset role;

select * from finish();
rollback;
