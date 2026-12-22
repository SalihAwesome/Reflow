begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(37);

-- 01 patient, 02 pharmacist, 03 caregiver, 04 other patient, 05 admin, 06 demo patient, 07 and 08 ask to be pharmacists
insert into auth.users (id, email) select ('44000000-0000-4000-8000-00000000000' || n)::uuid, 'account-' || n || '@reflow.test'
from generate_series(1, 8) as n;
insert into public.pharmacies (id, name, fake) values ('44000000-0000-4000-8000-000000000010', 'Account fixture', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('44000000-0000-4000-8000-000000000001', 'patient', null, 'Patient fixture', null, true),
  ('44000000-0000-4000-8000-000000000002', 'pharmacist', '44000000-0000-4000-8000-000000000010', 'Pharmacist fixture', 'fixture', true),
  ('44000000-0000-4000-8000-000000000003', 'caregiver', null, 'Caregiver fixture', null, true),
  ('44000000-0000-4000-8000-000000000004', 'patient', null, 'Other fixture', null, true),
  ('44000000-0000-4000-8000-000000000005', 'admin', null, 'Admin fixture', null, true),
  ('44000000-0000-4000-8000-000000000006', 'patient', null, 'Demo fixture', null, true);
insert into public.patients (id, pharmacy_id, language, city, fake)
select ('44000000-0000-4000-8000-00000000000' || n)::uuid, '44000000-0000-4000-8000-000000000010', 'en', 'Doha', true
from unnest(array[1, 4, 6]) as n;
insert into reflow_private.demo_seed (pharmacy_id, snapshot, status, fake) values ('44000000-0000-4000-8000-000000000010',
  '{"accounts": [{"id": "44000000-0000-4000-8000-000000000006"}]}', 'default', true);

-- Everything a patient can own, for patients 01 and 04
insert into public.rules (id, version, drug_class, logic, source, status, reason)
values ('account-test-rule', '1', 'fixture', '{}', 'SQL test fixture', 'clinical-draft', 'Fixture has no clinical reviewer');
create temporary table owner_fixture as
select ('44000000-0000-4000-8000-00000000000' || n)::uuid as patient, md5('plan' || n)::uuid as plan, md5('version' || n)::uuid as version,
  md5('medicine' || n)::uuid as medicine, md5('line' || n)::uuid as line, md5('case' || n)::uuid as assessment, md5('alert' || n)::uuid as alert, n
from unnest(array[1, 4]) as n;
insert into public.patient_consents (patient_id, kind, granted) select patient, 'photo-retention', true from owner_fixture;
insert into public.caregiver_links (caregiver_id, patient_id, fake) select '44000000-0000-4000-8000-000000000003', patient, true from owner_fixture;
insert into reflow_private.caregiver_invites (patient_id, token_hash, expires_at, accepted_by, accepted_at)
select patient, extensions.digest('invite' || n, 'sha256'), now() + interval '1 hour', '44000000-0000-4000-8000-000000000003', now() from owner_fixture;
insert into public.medicines (id, patient_id, product_id, active_ingredient, strength, form, times_per_day, frequency_source, missing_reasons)
select medicine, patient, 'product', 'Ingredient', '500 mg', 'tablet', 1, 'pharmacist-confirmed',
  '{"photo":"fixture","match_confidence":"fixture"}' from owner_fixture;
insert into public.medicine_confirmations (patient_id, medicine_id, product_id, confirmed_at, confirmed_by, evidence)
select patient, medicine, 'product', now(), '44000000-0000-4000-8000-000000000002', 'box-seen' from owner_fixture;
insert into public.plans (id, patient_id) select plan, patient from owner_fixture;
insert into public.plan_versions (id, plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name,
  licence_number, approved_at, accepted_at)
select version, plan, 1, 'active', '{}', '44000000-0000-4000-8000-000000000002', '44000000-0000-4000-8000-000000000010',
  'Pharmacist fixture', 'fixture', now(), now() from owner_fixture;
insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit, labels, rule_id, rule_version, frequency_source)
select line, patient, version, medicine, 'scheduled', 'iftar', 1, 'prescribed-dose', '{move}', 'account-test-rule', '1', 'pharmacist-confirmed' from owner_fixture;
insert into public.risk_assessments (id, patient_id, assessed_at, category, score, case_intake)
select assessment, patient, now(), 'low', 1, '{"redFlags":[],"fastAnyway":false}' from owner_fixture;
insert into public.alerts (id, patient_id, plan_version_id, occurred_at, type, level, status)
select alert, patient, version, now(), 'glucoseOutOfRange', 'red', 'open' from owner_fixture;
insert into public.daily_check_ins (id, patient_id, plan_version_id, occurred_at, glucose_value, glucose_unit, symptoms, broke_fast, alert_id)
select md5('check' || n)::uuid, patient, version, now(), 60, 'mg/dL', '{}', false, alert from owner_fixture;
insert into reflow_private.box_photo_deletions (plan_version_id, photo_path) select version, patient || '/old.jpg' from owner_fixture;
set local role service_role;
select public.record_daily_dose(patient, version, line, md5('dose' || n)::uuid, now(), 'taken')
from (values ('44000000-0000-4000-8000-000000000001'::uuid, 1), ('44000000-0000-4000-8000-000000000004', 4)) as entry(patient, n)
cross join lateral (select md5('version' || n)::uuid as version, md5('line' || n)::uuid as line) as ids;

-- Requests
select lives_ok($$ select public.request_pharmacist_access('44000000-0000-4000-8000-000000000007', ' Sara ', 'Clinic', 'QA-1') $$, 'the server records a request');
select lives_ok($$ select public.request_pharmacist_access('44000000-0000-4000-8000-000000000008', 'Omar', 'Clinic', 'QA-2') $$, 'the server records a second request');
select throws_ok($$ select public.request_pharmacist_access('44000000-0000-4000-8000-000000000007', 'Sara', 'Clinic', 'QA-1') $$, '23505', null, 'one request per login');
reset role;
set local role authenticated;
select throws_ok($$ select public.request_pharmacist_access('44000000-0000-4000-8000-000000000001', 'A', 'B', 'C') $$, '42501', null, 'a browser session cannot file a request');
select throws_ok($$ select public.delete_account('44000000-0000-4000-8000-000000000001') $$, '42501', null, 'a browser session cannot delete an account');
select set_config('request.jwt.claims', '{"sub":"44000000-0000-4000-8000-000000000007"}', true);
select is(public.pharmacist_request_waiting(), true, 'a new request waits');
select is(public.my_account(), null, 'a waiting login has no account');
select is(public.admin_pharmacist_requests(), null, 'a waiting login sees no requests');
select set_config('request.jwt.claims', '{"sub":"44000000-0000-4000-8000-000000000002"}', true);
select is(public.pharmacist_request_waiting(), false, 'a pharmacist does not wait');
select is(public.admin_pharmacist_requests(), null, 'a pharmacist sees no requests');
select throws_ok($$ select public.approve_pharmacist('44000000-0000-4000-8000-000000000007', '44000000-0000-4000-8000-000000000010') $$,
  '42501', 'Only an admin can approve a pharmacist', 'a pharmacist cannot approve another');
select set_config('request.jwt.claims', '{"sub":"44000000-0000-4000-8000-000000000005"}', true);
select is(jsonb_array_length(public.admin_pharmacist_requests()), 2, 'an admin sees the waiting requests');
select is(public.admin_pharmacist_requests() -> 0 ->> 'name', 'Sara', 'the request keeps the trimmed name');
select is(public.approve_pharmacist('44000000-0000-4000-8000-000000000007', gen_random_uuid()), false, 'an unknown pharmacy approves nothing');
select is(public.approve_pharmacist('44000000-0000-4000-8000-000000000007', '44000000-0000-4000-8000-000000000010'), true, 'an admin approves a request');
select is(public.approve_pharmacist('44000000-0000-4000-8000-000000000007', '44000000-0000-4000-8000-000000000010'), false, 'a request is approved once');
select is(jsonb_array_length(public.admin_pharmacist_requests()), 1, 'an approved request leaves the list');
select set_config('request.jwt.claims', '{"sub":"44000000-0000-4000-8000-000000000007"}', true);
select is(public.my_account() ->> 'role', 'pharmacist', 'the approved login is a pharmacist');
select is(public.pharmacist_request_waiting(), false, 'the approved login no longer waits');
reset role;
select is((select approved_by from reflow_private.pharmacist_requests where id = '44000000-0000-4000-8000-000000000007'),
  '44000000-0000-4000-8000-000000000005'::uuid, 'the request records who approved it');
delete from auth.users where id = '44000000-0000-4000-8000-000000000008';
select is((select count(*) from reflow_private.pharmacist_requests), 1::bigint, 'removing the login removes a rejected request');

-- Name
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"44000000-0000-4000-8000-000000000001"}', true);
select is(public.rename_account('  New name '), true, 'a patient can change the name');
select is(public.my_account() ->> 'name', 'New name', 'the new name is stored trimmed');
select is(public.rename_account(' '), false, 'an empty name is refused');
select is(public.my_account() ->> 'demo', 'false', 'a sign-up is not a demo account');
select set_config('request.jwt.claims', '{"sub":"44000000-0000-4000-8000-000000000006"}', true);
select is(public.rename_account('Changed'), false, 'a demo account keeps its name');
select is(public.my_account() ->> 'demo', 'true', 'a demo account says so');
reset role;

-- Deletion
insert into storage.objects (bucket_id, name) values ('box-photos', '44000000-0000-4000-8000-000000000001/scan/box.jpg'),
  ('box-photos', '44000000-0000-4000-8000-000000000004/scan/box.jpg');
set local role service_role;
select is(public.delete_account('44000000-0000-4000-8000-000000000006'), false, 'a demo account cannot be deleted');
select is(public.delete_account('44000000-0000-4000-8000-000000000002'), false, 'a pharmacist cannot be deleted');
select is(public.account_photos('44000000-0000-4000-8000-000000000001'), array['44000000-0000-4000-8000-000000000001/scan/box.jpg'],
  'the photo list holds the files of this patient only');
select throws_ok($$ select public.delete_account('44000000-0000-4000-8000-000000000001') $$, '55000', null, 'photos have to go first');
reset role;
set local storage.allow_delete_query = 'true';
delete from storage.objects where name = '44000000-0000-4000-8000-000000000001/scan/box.jpg';
set local role service_role;
select is(public.delete_account('44000000-0000-4000-8000-000000000001'), true, 'a patient account is deleted');
select is(public.delete_account('44000000-0000-4000-8000-000000000001'), false, 'a deleted account cannot be deleted again');
reset role;
select is((select count(*) from auth.users where id = '44000000-0000-4000-8000-000000000001')
  + (select count(*) from public.medicines where patient_id = '44000000-0000-4000-8000-000000000001')
  + (select count(*) from public.alerts where patient_id = '44000000-0000-4000-8000-000000000001')
  + (select count(*) from reflow_private.box_photo_deletions where photo_path like '44000000-0000-4000-8000-000000000001/%'),
  0::bigint, 'the login and the health records are gone');
select is((select count(*) from public.dose_logs) + (select count(*) from public.daily_check_ins) + (select count(*) from public.plan_lines),
  3::bigint, 'the records of the other patient stay');
set local role service_role;
select is(public.delete_account('44000000-0000-4000-8000-000000000003'), true, 'a caregiver account is deleted');
reset role;
select is((select count(*) from public.caregiver_links) + (select count(*) from reflow_private.caregiver_invites), 0::bigint,
  'the links and the used invitation of the caregiver are gone');
select * from finish();
rollback;
