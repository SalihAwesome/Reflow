begin;
select plan(15);

insert into auth.users (id) values
  ('26100000-0000-4000-8000-000000000002'),
  ('26100000-0000-4000-8000-000000000004');
insert into public.pharmacies (id, name, fake)
values ('26100000-0000-4000-8000-000000000001', 'U26 test pharmacy', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('26100000-0000-4000-8000-000000000002', 'pharmacist', '26100000-0000-4000-8000-000000000001', 'Demo Pharmacist', 'demo-licence', true),
  ('26100000-0000-4000-8000-000000000004', 'patient', null, 'U26 test patient', null, true);
insert into public.patients (id, pharmacy_id, language, city, fake)
values ('26100000-0000-4000-8000-000000000004', '26100000-0000-4000-8000-000000000001', 'en', 'Doha', true);
insert into public.demo_state (pharmacy_id, fake, clock_offset_ms)
values ('26100000-0000-4000-8000-000000000001', true,
  (extract(epoch from ('2027-03-08 08:00Z'::timestamptz - clock_timestamp())) * 1000)::bigint);
delete from reflow_private.demo_seed;
insert into reflow_private.demo_seed (pharmacy_id, snapshot, status, fake)
values ('26100000-0000-4000-8000-000000000001', '{}', 'default', true);
insert into reflow_private.ramadan_periods (fake, first_day, last_day)
values (true, '2027-02-08', '2027-03-08')
on conflict (fake) do update set first_day = excluded.first_day, last_day = excluded.last_day;

insert into public.plans (id, patient_id) values
  ('26000000-0000-4000-8000-000000000001', '26100000-0000-4000-8000-000000000004');
insert into public.plan_versions (
  id, plan_id, version, status, fasting, created_at, approved_at, approved_by,
  approving_pharmacy_id, pharmacist_name, licence_number, accepted_at
) values (
  '26000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000001', 1,
  'active', '{"kind":"proceed"}', statement_timestamp() - interval '20 minutes', statement_timestamp() - interval '10 minutes',
  '26100000-0000-4000-8000-000000000002', '26100000-0000-4000-8000-000000000001',
  'Demo Pharmacist', 'demo-licence', statement_timestamp() - interval '9 minutes'
);
insert into public.rules (id, version, drug_class, logic, source, status, reason)
values ('u26-test-rule', '1', 'test', '{}', 'Synthetic test rule', 'clinical-draft', 'Test fixture');
insert into public.medicines (
  id, patient_id, product_id, active_ingredient, strength, form, times_per_day,
  frequency_source, match_confidence, missing_reasons
) values (
  '26000000-0000-4000-8000-000000000003', '26100000-0000-4000-8000-000000000004',
  'test-product', 'Test ingredient', 'Test strength', 'Test form', 1,
  'pharmacist-confirmed', 1, '{"photo":"Test fixture"}'
);
insert into public.medicine_confirmations (patient_id, medicine_id, product_id, confirmed_at)
values ('26100000-0000-4000-8000-000000000004', '26000000-0000-4000-8000-000000000003', 'test-product', now());
insert into public.plan_lines (
  id, patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit,
  labels, rule_id, rule_version, frequency_source
) values (
  '26000000-0000-4000-8000-000000000004', '26100000-0000-4000-8000-000000000004',
  '26000000-0000-4000-8000-000000000002', '26000000-0000-4000-8000-000000000003',
  'scheduled', 'iftar', 1, 'tablet', '{move}', 'u26-test-rule', '1', 'pharmacist-confirmed'
);

set local role authenticated;
set local request.jwt.claim.sub = '26100000-0000-4000-8000-000000000002';
select is(public.ramadan_reports() #>> '{metrics,approvedPlans}', '1',
  'the pharmacy report counts the seeded active plan');
select is(public.ramadan_reports() #>> '{metrics,averageReviewMinutes}', '10.0',
  'the report measures minutes from plan submission to approval');
select throws_ok($$select public.approve_normal_schedule('26000000-0000-4000-8000-000000000002',
  '[{"medicineId":"26000000-0000-4000-8000-000000000003","localTime":"12:15","quantity":1,"prescriber":null}]')$$,
  '55000', null, 'the switch-back cannot be approved before the demo season ends');

reset role;
update public.demo_state set clock_offset_ms =
  (extract(epoch from ('2027-03-21 08:00Z'::timestamptz - clock_timestamp())) * 1000)::bigint
where pharmacy_id = '26100000-0000-4000-8000-000000000001';
set local role authenticated;
select throws_ok($$select public.approve_normal_schedule('26000000-0000-4000-8000-000000000002', '[]')$$,
  '22023', null, 'an empty switch-back cannot replace the active schedule');
reset role;
insert into public.risk_assessments (id, patient_id, assessed_at, category, score, case_intake) values
  ('26000000-0000-4000-8000-000000000009', '26100000-0000-4000-8000-000000000004', clock_timestamp(), 'low', 0,
    '{"redFlags":["hypoglycemia"],"fastAnyway":false}');
set local role authenticated;
select throws_ok($$select public.approve_normal_schedule('26000000-0000-4000-8000-000000000002',
  '[{"medicineId":"26000000-0000-4000-8000-000000000003","localTime":"12:15","quantity":1,"prescriber":null}]')$$,
  '55000', 'Review the patient''s red flags first', 'a red flag nobody reviewed stops the switch-back');
reset role;
insert into reflow_private.red_flag_reviews (assessment_id, pharmacist_id, pharmacist_name, licence_number, red_flags) values
  ('26000000-0000-4000-8000-000000000009', '26100000-0000-4000-8000-000000000002', 'Demo Pharmacist', 'demo-licence', '["hypoglycemia"]');
update public.medicines set frequency_source = 'patient-entered' where id = '26000000-0000-4000-8000-000000000003';
set local role authenticated;
select throws_ok($$select public.approve_normal_schedule('26000000-0000-4000-8000-000000000002',
  '[{"medicineId":"26000000-0000-4000-8000-000000000003","localTime":"12:15","quantity":1,"prescriber":null}]')$$,
  '22023', null, 'a frequency that only the patient entered stops the switch-back');
reset role;
update public.plan_lines set signed_by = '26100000-0000-4000-8000-000000000002', signed_by_name = 'Demo Pharmacist', signed_at = now()
where id = '26000000-0000-4000-8000-000000000004';
savepoint whole_doses;
update public.medicines set product_id = 'gliclazide-mr' where id = '26000000-0000-4000-8000-000000000003';
update public.medicine_confirmations set product_id = 'gliclazide-mr' where medicine_id = '26000000-0000-4000-8000-000000000003';
set local role authenticated;
select throws_ok($$select public.approve_normal_schedule('26000000-0000-4000-8000-000000000002',
  '[{"medicineId":"26000000-0000-4000-8000-000000000003","localTime":"12:15","quantity":0.5,"prescriber":null}]')$$,
  '22023', null, 'half a dose of a medicine that must not be split stops the switch-back');
select lives_ok($$select public.approve_normal_schedule('26000000-0000-4000-8000-000000000002',
  '[{"medicineId":"26000000-0000-4000-8000-000000000003","localTime":"12:15","quantity":1,"prescriber":null}]')$$,
  'a whole dose of the same medicine is accepted');
rollback to savepoint whole_doses;
set local role authenticated;
select lives_ok($$select public.approve_normal_schedule('26000000-0000-4000-8000-000000000002',
  '[{"medicineId":"26000000-0000-4000-8000-000000000003","localTime":"12:15","quantity":1,"prescriber":null}]')$$,
  'after the review, the pharmacist can approve normal times for a dose they signed');
set local request.jwt.claim.sub = '26100000-0000-4000-8000-000000000004';
select is(public.patient_plan() #>> '{active,scheduleKind}', 'ramadan',
  'approval keeps the Ramadan version active');
reset role;
insert into public.risk_assessments (id, patient_id, assessed_at, category, score, case_intake) values
  ('26000000-0000-4000-8000-000000000010', '26100000-0000-4000-8000-000000000004', clock_timestamp(), 'low', 0,
    '{"redFlags":["pregnancy"],"fastAnyway":false}');
set local role authenticated;
select is(public.patient_plan() -> 'reviewHold', 'true'::jsonb, 'a new red flag holds the normal times');
reset role;
insert into reflow_private.red_flag_reviews (assessment_id, pharmacist_id, pharmacist_name, licence_number, red_flags) values
  ('26000000-0000-4000-8000-000000000010', '26100000-0000-4000-8000-000000000002', 'Demo Pharmacist', 'demo-licence', '["pregnancy"]');
set local role authenticated;
select is(public.patient_plan() -> 'reviewHold', 'false'::jsonb, 'the review releases the normal times');
select (public.accept_plan_version((public.patient_plan() #>> '{approved,id}')::uuid)).id;
select is(public.patient_plan() #>> '{active,lines,0,timing,localTime}', '12:15',
  'acceptance activates the entered normal time');
select is(public.ramadan_reports(), null::jsonb, 'the patient cannot read pharmacy figures');
select throws_ok($$select public.approve_normal_schedule('26000000-0000-4000-8000-000000000002', '[]')$$,
  '42501', null, 'the patient cannot approve a switch-back');
select * from finish();
rollback;
