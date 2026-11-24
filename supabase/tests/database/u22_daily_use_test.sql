begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(13);

insert into auth.users (id) values
  ('22000000-0000-4000-8000-000000000001'), ('22000000-0000-4000-8000-000000000002');
insert into public.pharmacies (id, name, fake) values ('22000000-0000-4000-8000-000000000003', 'U22 fixture', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('22000000-0000-4000-8000-000000000001', 'patient', null, 'U22 patient fixture', null, true),
  ('22000000-0000-4000-8000-000000000002', 'pharmacist', '22000000-0000-4000-8000-000000000003', 'U22 pharmacist fixture', 'u22-fixture', true);
insert into public.patients (id, pharmacy_id, language, city, fake) values
  ('22000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000003', 'en', 'Doha', true);
insert into public.plans (id, patient_id) values
  ('22000000-0000-4000-8000-000000000004', '22000000-0000-4000-8000-000000000001');
insert into public.plan_versions (
  id, plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name, licence_number, approved_at, accepted_at
) values (
  '22000000-0000-4000-8000-000000000005', '22000000-0000-4000-8000-000000000004', 1, 'active', '{}',
  '22000000-0000-4000-8000-000000000002', '22000000-0000-4000-8000-000000000003', 'U22 pharmacist fixture', 'u22-fixture', now(), now()
);
insert into public.rules (id, version, drug_class, logic, source, status, reason)
values ('u22-test-rule', '1', 'fixture', '{}', 'SQL test fixture', 'clinical-draft', 'Fixture has no clinical reviewer');
insert into public.medicines (id, patient_id, product_id, active_ingredient, strength, form, times_per_day, frequency_source, missing_reasons)
values ('22000000-0000-4000-8000-000000000006', '22000000-0000-4000-8000-000000000001',
  'test-product', 'test-ingredient', 'test-strength', 'test-form', 1, 'pharmacist-confirmed', '{"photo":"fixture","match_confidence":"fixture"}');
insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit, labels, rule_id, rule_version, frequency_source)
values ('22000000-0000-4000-8000-000000000007', '22000000-0000-4000-8000-000000000001',
  '22000000-0000-4000-8000-000000000005', '22000000-0000-4000-8000-000000000006', 'scheduled', 'iftar',
  1, 'prescribed-dose', '{move}', 'u22-test-rule', '1', 'pharmacist-confirmed');
insert into public.dose_logs (plan_version_id, dose_id, occurred_at, status, source, taken_at, inferred_at)
values ('22000000-0000-4000-8000-000000000005', '22000000-0000-8000-8000-000000000008', now(), 'taken', 'tag', now(), now());

set local role service_role;
select is(public.record_daily_dose('22000000-0000-4000-8000-000000000001', '22000000-0000-4000-8000-000000000005',
  '22000000-0000-4000-8000-000000000007', '22000000-0000-8000-8000-000000000008', now(), 'not-taken'), true, 'patient can correct an inferred pickup');
select is(public.record_daily_dose('22000000-0000-4000-8000-000000000002', '22000000-0000-4000-8000-000000000005',
  '22000000-0000-4000-8000-000000000007', '22000000-0000-8000-8000-000000000008', now(), 'taken'), false, 'another account cannot change the dose');
select is(public.record_daily_check_in('22000000-0000-4000-8000-000000000009', '22000000-0000-4000-8000-000000000001',
  '22000000-0000-4000-8000-000000000005', now(), null, null, '{shaking}', false, 'alarmingSymptom'), true, 'reported symptoms and red alert are stored');
select is(public.record_daily_check_in('22000000-0000-4000-8000-000000000009', '22000000-0000-4000-8000-000000000001',
  '22000000-0000-4000-8000-000000000005', now(), null, null, '{shaking}', false, 'alarmingSymptom'), true, 'retry succeeds with the same entry id');
reset role;

select is((select count(*) from public.alerts where type = 'alarmingSymptom' and level = 'red'), 1::bigint, 'retry leaves exactly one red alert');
select is((select status || '/' || source from public.dose_logs where dose_id = '22000000-0000-8000-8000-000000000008'), 'not-taken/patient', 'patient decision overrides the tag');
select is((select inferred_at from public.dose_logs where dose_id = '22000000-0000-8000-8000-000000000008'), now(), 'tag pickup time survives the correction');

set local role authenticated;
set local request.jwt.claim.sub = '22000000-0000-4000-8000-000000000002';
select is(public.patient_daily_details('22000000-0000-4000-8000-000000000005', '{}'), null::jsonb, 'daily details are private to the patient');
select is(public.acknowledge_daily_check_in('22000000-0000-4000-8000-000000000009'), false, 'another account cannot acknowledge the alert');
set local request.jwt.claim.sub = '22000000-0000-4000-8000-000000000001';
select is(public.patient_daily_details('22000000-0000-4000-8000-000000000005', '{}') ->> 'openAlert',
  '22000000-0000-4000-8000-000000000009', 'patient sees the red alert after reload');
select is(public.acknowledge_daily_check_in('22000000-0000-4000-8000-000000000009'), true, 'patient can acknowledge their alert');
select is(public.patient_daily_details('22000000-0000-4000-8000-000000000005', '{}') ->> 'openAlert', null, 'acknowledgement dismisses the patient banner');
reset role;
select is((select status from public.alerts where type = 'alarmingSymptom'), 'open', 'patient acknowledgement leaves the alert open for the pharmacist');

select * from finish();
rollback;
