begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(16);

insert into auth.users (id) select ('34000000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1, 2) as n;
insert into public.pharmacies (id, name, fake) values ('34000000-0000-4000-8000-000000000010', 'Offline fixture', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('34000000-0000-4000-8000-000000000001', 'patient', null, 'Patient fixture', null, true),
  ('34000000-0000-4000-8000-000000000002', 'pharmacist', '34000000-0000-4000-8000-000000000010', 'Pharmacist fixture', 'fixture', true);
insert into public.patients (id, pharmacy_id, language, city, fake)
values ('34000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000010', 'en', 'Doha', true);
insert into public.plans (id, patient_id) values ('34000000-0000-4000-8000-000000000020', '34000000-0000-4000-8000-000000000001');
insert into public.plan_versions (id, plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name,
  licence_number, approved_at, accepted_at)
values ('34000000-0000-4000-8000-000000000021', '34000000-0000-4000-8000-000000000020', 1, 'active', '{}',
  '34000000-0000-4000-8000-000000000002', '34000000-0000-4000-8000-000000000010', 'Pharmacist fixture', 'fixture',
  now() - interval '5 days', now() - interval '5 days');
insert into public.rules (id, version, drug_class, logic, source, status, reason)
values ('offline-test-rule', '1', 'fixture', '{}', 'SQL test fixture', 'clinical-draft', 'Fixture has no clinical reviewer');
insert into public.medicines (id, patient_id, product_id, active_ingredient, strength, form, times_per_day, frequency_source, missing_reasons)
values ('34000000-0000-4000-8000-000000000030', '34000000-0000-4000-8000-000000000001', 'product', 'Ingredient', '500 mg', 'tablet',
  1, 'pharmacist-confirmed', '{"photo":"fixture","match_confidence":"fixture"}');
insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit, labels, rule_id, rule_version, frequency_source)
values ('34000000-0000-4000-8000-000000000031', '34000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000021',
  '34000000-0000-4000-8000-000000000030', 'scheduled', 'iftar', 1, 'prescribed-dose', '{move}', 'offline-test-rule', '1', 'pharmacist-confirmed');

-- The minute job reported these doses as missed three hours ago. Doses 1 to 4 end in 41 to 44.
set local role service_role;
select is(public.monitor_closed_dose('34000000-0000-4000-8000-000000000021', ('34000000-0000-8000-8000-00000000004' || n)::uuid,
  'iftar', now() - interval '3 hours'), true, 'the job reports missed dose ' || n) from generate_series(1, 4) as n;

select is(public.record_daily_dose('34000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000021',
  '34000000-0000-4000-8000-000000000031', '34000000-0000-8000-8000-000000000041', now() - interval '4 hours', 'taken'),
  true, 'a dose taken in time can arrive after its window');
select public.record_daily_dose('34000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000021',
  '34000000-0000-4000-8000-000000000031', '34000000-0000-8000-8000-000000000042', now() - interval '1 hour', 'taken');
select public.record_daily_dose('34000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000021',
  '34000000-0000-4000-8000-000000000031', '34000000-0000-8000-8000-000000000043', now() - interval '4 hours', 'not-taken');
reset role;

select results_eq($$ select status::text, closed_by from public.alerts where monitor_dose_id = '34000000-0000-8000-8000-000000000041' $$,
  $$ values ('closed', '34000000-0000-4000-8000-000000000001'::uuid) $$, 'the false alert is closed for the patient');
select is((select note from reflow_private.monitor_close_notes as note join public.alerts as alert on alert.id = note.alert_id
  where alert.monitor_dose_id = '34000000-0000-8000-8000-000000000041'), 'sent-late', 'the pharmacist sees why it closed');
select results_eq($$ select right(monitor_dose_id::text, 1) from public.alerts where status = 'open' and type = 'missedDose'
  and plan_version_id = '34000000-0000-4000-8000-000000000021' order by 1 $$,
  $$ values ('2'), ('3'), ('4') $$, 'a late dose, a dose not taken and an unrecorded dose stay reported');
select is((select taken_at from public.dose_logs where dose_id = '34000000-0000-8000-8000-000000000041'),
  now() - interval '4 hours', 'the record keeps the time of the tap');

select set_config('request.jwt.claims', '{"sub":"34000000-0000-4000-8000-000000000001","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*) from jsonb_array_elements(public.monitor_viewer() -> 'alerts')), 3::bigint,
  'the patient no longer sees the closed alert');
reset role;

set local role service_role;
select is(public.record_daily_dose('34000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000021',
  '34000000-0000-4000-8000-000000000031', '34000000-0000-8000-8000-000000000041', now() - interval '4 hours', 'taken'),
  true, 'the same record can arrive twice');
select is(public.monitor_closed_dose('34000000-0000-4000-8000-000000000021', '34000000-0000-8000-8000-000000000041',
  'iftar', now() - interval '3 hours'), false, 'the job does not report the dose again');

select public.record_daily_dose('34000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000021',
  '34000000-0000-4000-8000-000000000031', '34000000-0000-8000-8000-000000000041', now(), 'not-taken');
reset role;
select is((select status::text from public.alerts where monitor_dose_id = '34000000-0000-8000-8000-000000000041'), 'open',
  'the alert opens again when the patient says the dose was not taken');
select is((select count(*) from public.alerts as alert where alert.monitor_dose_id = '34000000-0000-8000-8000-000000000041'
  and (exists (select from reflow_private.monitor_close_notes as note where note.alert_id = alert.id)
    or exists (select from reflow_private.monitor_acknowledgements as seen where seen.alert_id = alert.id))), 0::bigint,
  'and the patient and the pharmacist see it as new');
set local role service_role;
select public.record_daily_dose('34000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000021',
  '34000000-0000-4000-8000-000000000031', '34000000-0000-8000-8000-000000000041', now() - interval '4 hours', 'taken');
reset role;
select is((select status::text from public.alerts where monitor_dose_id = '34000000-0000-8000-8000-000000000041'), 'closed',
  'a corrected record closes it again');
set local role service_role;
select public.clear_daily_dose('34000000-0000-4000-8000-000000000001', '34000000-0000-4000-8000-000000000021',
  '34000000-0000-8000-8000-000000000041');
reset role;
select is((select status::text from public.alerts where monitor_dose_id = '34000000-0000-8000-8000-000000000041'), 'open',
  'an undone record opens it again');

select * from finish();
rollback;
