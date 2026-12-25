begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(13);

-- 01 patient, 02 and 03 pharmacists of the pharmacy, 04 pharmacist of another pharmacy, 05 demo patient, 06 demo pharmacist
insert into auth.users (id, email) select ('45000000-0000-4000-8000-00000000000' || n)::uuid, 'pair-' || n || '@reflow.test'
from generate_series(1, 6) as n;
insert into public.pharmacies (id, name, fake) values
  ('45000000-0000-4000-8000-000000000010', 'Pair fixture', true), ('45000000-0000-4000-8000-000000000011', 'Other pharmacy', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('45000000-0000-4000-8000-000000000001', 'patient', null, 'Patient fixture', null, true),
  ('45000000-0000-4000-8000-000000000002', 'pharmacist', '45000000-0000-4000-8000-000000000010', 'First pharmacist', 'fixture', true),
  ('45000000-0000-4000-8000-000000000003', 'pharmacist', '45000000-0000-4000-8000-000000000010', 'Second pharmacist', 'fixture', true),
  ('45000000-0000-4000-8000-000000000004', 'pharmacist', '45000000-0000-4000-8000-000000000011', 'Other pharmacist', 'fixture', true),
  ('45000000-0000-4000-8000-000000000005', 'patient', null, 'Demo patient', null, true),
  ('45000000-0000-4000-8000-000000000006', 'pharmacist', '45000000-0000-4000-8000-000000000010', 'Demo pharmacist', 'fixture', true);
insert into public.patients (id, pharmacy_id, language, city, fake)
select ('45000000-0000-4000-8000-00000000000' || n)::uuid, '45000000-0000-4000-8000-000000000010', 'en', 'Doha', true from unnest(array[1, 5]) as n;
insert into reflow_private.demo_seed (pharmacy_id, snapshot, status, fake) values ('45000000-0000-4000-8000-000000000010',
  '{"accounts": [{"id": "45000000-0000-4000-8000-000000000005"}, {"id": "45000000-0000-4000-8000-000000000006"}]}', 'default', true);
insert into public.plans (id, patient_id) values
  ('45000000-0000-4000-8000-000000000021', '45000000-0000-4000-8000-000000000001'),
  ('45000000-0000-4000-8000-000000000025', '45000000-0000-4000-8000-000000000005');

create function pg_temp.approve(plan_id uuid, version integer, staff uuid, state public.plan_status) returns void language sql as $$
  insert into public.plan_versions (plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name, licence_number, approved_at, accepted_at)
  values (plan_id, version, state, '{}', staff, '45000000-0000-4000-8000-000000000010', 'Fixture', 'fixture',
    now() - interval '1 day' + version * interval '1 hour', case when state = 'active' then now() end);
$$;
create function pg_temp.pharmacist(n integer) returns text language sql as $$
  select right(reflow_private.patient_pharmacist(('45000000-0000-4000-8000-00000000000' || n)::uuid)::text, 2);
$$;

select is(pg_temp.pharmacist(1), null, 'a patient without an approved plan has no pharmacist');
select pg_temp.approve('45000000-0000-4000-8000-000000000021', 1, '45000000-0000-4000-8000-000000000002', 'active');
select is(pg_temp.pharmacist(1), '02', 'the pharmacist who approved the plan is the pharmacist of the patient');
select pg_temp.approve('45000000-0000-4000-8000-000000000021', 2, '45000000-0000-4000-8000-000000000003', 'approved');
select is(pg_temp.pharmacist(1), '03', 'a newer approved plan changes the pharmacist');
update public.app_users set pharmacy_id = '45000000-0000-4000-8000-000000000011' where id = '45000000-0000-4000-8000-000000000003';
select is(pg_temp.pharmacist(1), null, 'a pharmacist who moved to another pharmacy is no longer the pharmacist');
update public.app_users set pharmacy_id = '45000000-0000-4000-8000-000000000010' where id = '45000000-0000-4000-8000-000000000003';
select pg_temp.approve('45000000-0000-4000-8000-000000000021', 3, '45000000-0000-4000-8000-000000000006', 'approved');
select is(pg_temp.pharmacist(1), null, 'the shared demo pharmacist is never the pharmacist of a real patient');
select pg_temp.approve('45000000-0000-4000-8000-000000000025', 1, '45000000-0000-4000-8000-000000000006', 'active');
select is(pg_temp.pharmacist(5), '06', 'the demo patient has the demo pharmacist');
select pg_temp.approve('45000000-0000-4000-8000-000000000025', 2, '45000000-0000-4000-8000-000000000002', 'approved');
select is(pg_temp.pharmacist(5), null, 'a real pharmacist is never the pharmacist of the demo patient');

insert into reflow_private.app_devices (address, account_id, language) values
  ('phone-a', '45000000-0000-4000-8000-000000000001', 'en'), ('phone-b', '45000000-0000-4000-8000-000000000002', 'ar');
select reflow_private.notify_chat('45000000-0000-4000-8000-000000000001');
select reflow_private.notify_chat('45000000-0000-4000-8000-000000000001');
select is((select count(*) from reflow_private.notices where address = 'phone-a'), 1::bigint, 'two messages in a row make one notice');
select is((select count(*) from reflow_private.notices where address = 'phone-b'), 0::bigint, 'nobody else gets a notice');
update reflow_private.notices set attempt_id = gen_random_uuid() where address = 'phone-a';
select reflow_private.notify_chat('45000000-0000-4000-8000-000000000001');
select is((select count(*) from reflow_private.notices where address = 'phone-a'), 2::bigint, 'a message during sending makes a new notice');
delete from reflow_private.app_devices where address = 'phone-a';
select is((select count(*) from reflow_private.notices), 0::bigint, 'notices go with their phone');

set local role authenticated;
select throws_ok($$ select * from reflow_private.app_devices $$, '42501', null, 'nobody reads the phones of others');
select throws_ok($$ select reflow_private.notify_chat('45000000-0000-4000-8000-000000000001') $$, '42501', null, 'nobody sends a notice by hand');
select * from finish();
rollback;
