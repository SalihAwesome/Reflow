begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(32);

-- 01 patient, 02 pharmacist, 03 caregiver, 04 stranger, 05 admin, 06 demo patient, 07 demo pharmacist
insert into auth.users (id) select ('33000000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1, 7) as n;
insert into public.pharmacies (id, name, fake) values ('33000000-0000-4000-8000-000000000010', 'Record fixture', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('33000000-0000-4000-8000-000000000001', 'patient', null, 'Patient fixture', null, true),
  ('33000000-0000-4000-8000-000000000002', 'pharmacist', '33000000-0000-4000-8000-000000000010', 'Pharmacist fixture', 'fixture', true),
  ('33000000-0000-4000-8000-000000000003', 'caregiver', null, 'Caregiver fixture', null, true),
  ('33000000-0000-4000-8000-000000000004', 'patient', null, 'Stranger fixture', null, true),
  ('33000000-0000-4000-8000-000000000005', 'admin', null, 'Admin fixture', null, true),
  ('33000000-0000-4000-8000-000000000006', 'patient', null, 'Demo patient fixture', null, true),
  ('33000000-0000-4000-8000-000000000007', 'pharmacist', '33000000-0000-4000-8000-000000000010', 'Demo pharmacist fixture', 'demo', true);
insert into public.patients (id, pharmacy_id, language, city, fake) values
  ('33000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000010', 'en', 'Doha', true),
  ('33000000-0000-4000-8000-000000000006', '33000000-0000-4000-8000-000000000010', 'en', 'Doha', true);
insert into public.caregiver_links (caregiver_id, patient_id, fake)
values ('33000000-0000-4000-8000-000000000003', '33000000-0000-4000-8000-000000000001', true);
insert into reflow_private.demo_seed (pharmacy_id, snapshot, status, fake) values ('33000000-0000-4000-8000-000000000010',
  '{"accounts": [{"id": "33000000-0000-4000-8000-000000000006"}, {"id": "33000000-0000-4000-8000-000000000007"}]}', 'default', true);

insert into public.plans (id, patient_id) values ('33000000-0000-4000-8000-000000000020', '33000000-0000-4000-8000-000000000001');
insert into public.plan_versions (id, plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name,
  licence_number, approved_at, accepted_at, ended_at)
select id, '33000000-0000-4000-8000-000000000020', version, status, '{}', '33000000-0000-4000-8000-000000000002',
  '33000000-0000-4000-8000-000000000010', 'Pharmacist fixture', 'fixture', accepted_at, accepted_at, ended_at
from (values
  ('33000000-0000-4000-8000-000000000021'::uuid, 1, 'ended'::public.plan_status, now() - interval '60 days', now() - interval '50 days'),
  ('33000000-0000-4000-8000-000000000022', 2, 'ended', now() - interval '50 days', now() - interval '5 days'),
  ('33000000-0000-4000-8000-000000000023', 3, 'active', now() - interval '5 days', null)
) as entry(id, version, status, accepted_at, ended_at);
insert into public.rules (id, version, drug_class, logic, source, status, reason)
values ('record-test-rule', '1', 'fixture', '{}', 'SQL test fixture', 'clinical-draft', 'Fixture has no clinical reviewer');
insert into public.medicines (id, patient_id, product_id, active_ingredient, strength, form, times_per_day, frequency_source, missing_reasons)
values ('33000000-0000-4000-8000-000000000030', '33000000-0000-4000-8000-000000000001', 'product-now', 'Ingredient', '500 mg', 'tablet',
  1, 'pharmacist-confirmed', '{"photo":"fixture","match_confidence":"fixture"}');
insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit, labels, rule_id, rule_version, frequency_source)
values ('33000000-0000-4000-8000-000000000031', '33000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000023',
  '33000000-0000-4000-8000-000000000030', 'scheduled', 'iftar', 1, 'prescribed-dose', '{move}', 'record-test-rule', '1', 'pharmacist-confirmed');
insert into public.risk_assessments (id, patient_id, assessed_at, category, score, case_intake) values
  ('33000000-0000-4000-8000-000000000040', '33000000-0000-4000-8000-000000000001', now(), 'low', 1, '{"redFlags":[],"fastAnyway":false}');
insert into public.daily_check_ins (id, patient_id, plan_version_id, occurred_at, glucose_value, glucose_unit, symptoms, broke_fast)
values ('33000000-0000-4000-8000-000000000050', '33000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000023', now(), 110, 'mg/dL', '{}', false);

-- Undo
set local role service_role;
select public.record_daily_dose('33000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000023',
  '33000000-0000-4000-8000-000000000031', '33000000-0000-8000-8000-000000000060', now(), 'taken');
select is(public.clear_daily_dose('33000000-0000-4000-8000-000000000004', '33000000-0000-4000-8000-000000000023',
  '33000000-0000-8000-8000-000000000060'), false, 'another account cannot undo a dose');
select is(public.clear_daily_dose('33000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000022',
  '33000000-0000-8000-8000-000000000060'), false, 'a dose of an ended plan cannot be undone');
reset role;
select is((select count(*) from public.dose_logs), 1::bigint, 'refused undo changes nothing');
set local role service_role;
select is(public.clear_daily_dose('33000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000023',
  '33000000-0000-8000-8000-000000000060'), true, 'the patient can undo a dose');
select is(public.monitor_closed_dose('33000000-0000-4000-8000-000000000023', '33000000-0000-8000-8000-000000000060', 'iftar', now()),
  true, 'an undone dose that closes is still reported as missed');
select public.record_daily_dose('33000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000023',
  '33000000-0000-4000-8000-000000000031', '33000000-0000-8000-8000-000000000061', now(), 'taken');
reset role;

-- The record
set local role authenticated;
set local request.jwt.claim.sub = '33000000-0000-4000-8000-000000000001';
create temporary table seen as select public.patient_record('33000000-0000-4000-8000-000000000001', now() - interval '30 days') as record;
select is((select jsonb_array_length(record -> 'versions') from seen), 2, 'the record has the active plan and the one that ended in the window');
select is((select record #>> '{versions,1,plan,lines,0,name}' from seen), 'Ingredient 500 mg', 'a line has its strength');
select is((select record #>> '{logs,0,status}' from seen), 'taken', 'the record has the logged dose');
select is((select record #>> '{checkIns,0,value}' from seen), '110', 'the patient sees their reading');
select is(public.patient_record('33000000-0000-4000-8000-000000000006', now()), null, 'a patient cannot read another record');
set local request.jwt.claim.sub = '33000000-0000-4000-8000-000000000003';
select is(public.patient_record('33000000-0000-4000-8000-000000000001', now() - interval '1 day') #>> '{logs,0,status}', 'taken', 'a caregiver sees the doses');
select is(public.patient_record('33000000-0000-4000-8000-000000000001', now() - interval '1 day') -> 'checkIns', 'null'::jsonb, 'a caregiver does not see readings');
set local request.jwt.claim.sub = '33000000-0000-4000-8000-000000000002';
select isnt(public.patient_record('33000000-0000-4000-8000-000000000001', now()), null, 'the pharmacy reads the record of its patient');
set local request.jwt.claim.sub = '33000000-0000-4000-8000-000000000007';
select is(public.patient_record('33000000-0000-4000-8000-000000000001', now()), null, 'the shared demo pharmacist cannot read a real record');
select isnt(public.patient_record('33000000-0000-4000-8000-000000000006', now()), null, 'the shared demo pharmacist reads a demo record');
set local request.jwt.claim.sub = '33000000-0000-4000-8000-000000000004';
select is(public.patient_record('33000000-0000-4000-8000-000000000001', now()), null, 'a stranger reads nothing');
reset role;
update public.caregiver_links set revoked_at = clock_timestamp();
set local role authenticated;
set local request.jwt.claim.sub = '33000000-0000-4000-8000-000000000003';
select is(public.patient_record('33000000-0000-4000-8000-000000000001', now()), null, 'a removed caregiver reads nothing');

-- What a new plan would replace
set local request.jwt.claim.sub = '33000000-0000-4000-8000-000000000002';
select is(public.console_current_medicines('33000000-0000-4000-8000-000000000040'),
  '[{"name": "Ingredient 500 mg", "strength": "500 mg", "productId": "product-now", "timesPerDay": 1}]'::jsonb, 'the pharmacist sees the medicines of the active plan');
set local request.jwt.claim.sub = '33000000-0000-4000-8000-000000000001';
select is(public.console_current_medicines('33000000-0000-4000-8000-000000000040'), null, 'a patient cannot use the pharmacist list');
select is(public.patient_current_medicines() #>> '{0,productId}', 'product-now', 'the patient starts a change from their own medicines');

-- Red alerts stay after "I understand"
reset role;
insert into public.alerts (id, patient_id, plan_version_id, occurred_at, type, level) values
  ('33000000-0000-4000-8000-000000000070', '33000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000023', now(), 'alarmingSymptom', 'red'),
  ('33000000-0000-4000-8000-000000000071', '33000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000023', now(), 'breakFastNoReading', 'amber');
insert into reflow_private.monitor_acknowledgements (alert_id) values
  ('33000000-0000-4000-8000-000000000070'), ('33000000-0000-4000-8000-000000000071');
set local role authenticated;
set local request.jwt.claim.sub = '33000000-0000-4000-8000-000000000001';
select results_eq($$select entry ->> 'type', (entry ->> 'acknowledged')::boolean from jsonb_array_elements(public.monitor_viewer() -> 'alerts') as entry
  where entry ->> 'type' in ('alarmingSymptom', 'breakFastNoReading')$$, $$values ('alarmingSymptom', true)$$,
  'an acknowledged red alert stays and an acknowledged amber alert goes');
reset role;
update public.alerts set status = 'closed', closed_at = clock_timestamp(), closed_by = '33000000-0000-4000-8000-000000000002'
where id = '33000000-0000-4000-8000-000000000070';
set local role authenticated;
select is((select count(*) from jsonb_array_elements(public.monitor_viewer() -> 'alerts') as entry where entry ->> 'type' = 'alarmingSymptom'),
  0::bigint, 'it goes when the pharmacy closes it');

-- The monitoring board
reset role;
insert into auth.users (id, email) values ('33000000-0000-4000-8000-000000000009', 'no-plan@reflow.test');
insert into public.app_users (id, role, display_name, fake) values ('33000000-0000-4000-8000-000000000009', 'patient', 'No plan', true);
insert into public.patients (id, pharmacy_id, language, city, fake) values
  ('33000000-0000-4000-8000-000000000009', '33000000-0000-4000-8000-000000000010', 'en', 'Doha', true);
set local role authenticated;
set local request.jwt.claim.sub = '33000000-0000-4000-8000-000000000002';
select results_eq($$select (entry ->> 'hasPlan')::boolean from jsonb_array_elements(public.monitor_board()) as entry
  where entry ->> 'id' = '33000000-0000-4000-8000-000000000001'$$, array[true], 'the board marks a patient with an active plan');
select results_eq($$select (entry ->> 'hasPlan')::boolean from jsonb_array_elements(public.monitor_board()) as entry
  where entry ->> 'id' = '33000000-0000-4000-8000-000000000009'$$, array[false], 'the board marks a patient without a plan');
set local request.jwt.claim.sub = '33000000-0000-4000-8000-000000000001';

-- Pharmacy phone
select throws_ok($$select public.set_pharmacy_phone('33000000-0000-4000-8000-000000000010', '+97440000000')$$, '42501', null, 'a patient cannot set the phone');
select is(public.admin_pharmacies(), null, 'only an admin lists the pharmacies');
select is(public.patient_pharmacy(), '{"name": "Record fixture", "phone": null}'::jsonb, 'no phone is shown before an admin adds one');
set local request.jwt.claim.sub = '33000000-0000-4000-8000-000000000005';
select is(public.set_pharmacy_phone('33000000-0000-4000-8000-000000000010', '+97440000000'), true, 'an admin sets the phone');
select throws_ok($$select public.set_pharmacy_phone('33000000-0000-4000-8000-000000000010', 'call me')$$, '23514', null, 'text that is not a number is refused');
set local request.jwt.claim.sub = '33000000-0000-4000-8000-000000000001';
select is(public.patient_pharmacy() ->> 'phone', '+97440000000', 'the patient sees the phone');
select throws_ok($$select public.clear_daily_dose('33000000-0000-4000-8000-000000000001', '33000000-0000-4000-8000-000000000023', '33000000-0000-8000-8000-000000000061')$$,
  '42501', null, 'the browser cannot call undo directly');
set local role anon;
select throws_ok($$select public.patient_record('33000000-0000-4000-8000-000000000001', now())$$, '42501', null, 'a visitor cannot call the record');
reset role;

select * from finish();
rollback;
