begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(17);

-- 01 patient, 02 and 03 pharmacists, 04 caregiver, 05 admin, 06 demo patient
insert into auth.users (id, phone, phone_confirmed_at) select ('48000000-0000-4000-8000-00000000000' || n)::uuid,
  '9745000000' || n, now() from generate_series(1, 6) as n;
insert into public.pharmacies (id, name, fake) values ('48000000-0000-4000-8000-000000000010', 'Phone fixture', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('48000000-0000-4000-8000-000000000001', 'patient', null, 'Patient fixture', null, true),
  ('48000000-0000-4000-8000-000000000002', 'pharmacist', '48000000-0000-4000-8000-000000000010', 'Own pharmacist', 'fixture', true),
  ('48000000-0000-4000-8000-000000000003', 'pharmacist', '48000000-0000-4000-8000-000000000010', 'Other pharmacist', 'fixture', true),
  ('48000000-0000-4000-8000-000000000004', 'caregiver', null, 'Caregiver fixture', null, true),
  ('48000000-0000-4000-8000-000000000005', 'admin', null, 'Admin fixture', null, true),
  ('48000000-0000-4000-8000-000000000006', 'patient', null, 'Demo patient', null, true);
insert into public.patients (id, pharmacy_id, language, city, fake)
select ('48000000-0000-4000-8000-00000000000' || n)::uuid, '48000000-0000-4000-8000-000000000010', 'en', 'Doha', true from unnest(array[1, 6]) as n;
insert into reflow_private.demo_seed (pharmacy_id, snapshot, status, fake) values ('48000000-0000-4000-8000-000000000010',
  '{"accounts": [{"id": "48000000-0000-4000-8000-000000000006"}]}', 'default', true);
insert into public.plans (id, patient_id) values ('48000000-0000-4000-8000-000000000020', '48000000-0000-4000-8000-000000000001');
insert into public.plan_versions (plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name, licence_number, approved_at)
values ('48000000-0000-4000-8000-000000000020', 1, 'approved', '{}', '48000000-0000-4000-8000-000000000002',
  '48000000-0000-4000-8000-000000000010', 'Fixture', 'fixture', now());
create function pg_temp.sign_in(n integer) returns text language sql as $$
  select set_config('request.jwt.claim.sub', '48000000-0000-4000-8000-00000000000' || n, true);
$$;
create function pg_temp.board_phone() returns text language sql as $$
  select entry ->> 'phone' from jsonb_array_elements(public.monitor_board()) as entry where entry ->> 'name' = 'Patient fixture';
$$;

set local role authenticated;
select pg_temp.sign_in(2);
select is(pg_temp.board_phone(), null, 'the number of the login is not shown');
select pg_temp.sign_in(1);
select is(public.my_phone(), null, 'no number at first');
select is(public.set_my_phone('call me'), 'invalid', 'words are refused');
select is(public.set_my_phone(null), 'invalid', 'so is nothing');
select is(public.set_my_phone('+97450000000'), 'saved', 'the patient gives a number');
select is(public.my_phone(), '+97450000000', 'and reads it back');
select pg_temp.sign_in(2);
select is(pg_temp.board_phone(), '+97450000000', 'the pharmacist of the patient sees it');
select is(public.my_phone(), null, 'my_phone only answers about the caller');
select is(public.set_my_phone('+97450000001'), 'invalid', 'a pharmacist stores none');
select pg_temp.sign_in(3);
select is(pg_temp.board_phone(), null, 'another pharmacist of the pharmacy does not');
select pg_temp.sign_in(4);
select is(public.my_phone(), null, 'nor a caregiver');
select pg_temp.sign_in(6);
select is(public.set_my_phone('+97450000000'), 'demo', 'a shared demo account stores none');
set local role anon;
select throws_ok($$ select public.my_phone() $$, '42501', null, 'an anonymous caller is refused');
set local role authenticated;
select throws_ok($$ select * from reflow_private.patient_phones $$, '42501', null, 'nobody reads the table');
select pg_temp.sign_in(1);
select is(public.set_my_phone(''), 'saved', 'an empty text removes the number');
select is(public.my_phone(), null, 'and it is gone');
select public.set_my_phone('+97450000000');
reset role;
delete from public.plan_versions where plan_id = '48000000-0000-4000-8000-000000000020';
delete from public.plans where patient_id = '48000000-0000-4000-8000-000000000001';
select public.delete_account('48000000-0000-4000-8000-000000000001');
select is((select count(*) from reflow_private.patient_phones), 0::bigint, 'the number goes with the account');
select * from finish();
rollback;
