begin;
select plan(24);

insert into auth.users (id) values
  ('19000000-0000-4000-8000-000000000001'),
  ('19000000-0000-4000-8000-000000000002'),
  ('19000000-0000-4000-8000-000000000003'),
  ('19000000-0000-4000-8000-000000000004');
insert into public.pharmacies (id, name, fake) values
  ('19000000-0000-4000-8000-000000000011', 'Test chosen pharmacy', true),
  ('19000000-0000-4000-8000-000000000012', 'Test other pharmacy', true);
insert into public.app_users (id, role, display_name, pharmacy_id, licence_number, fake) values
  ('19000000-0000-4000-8000-000000000001', 'patient', 'Test patient', null, null, true),
  ('19000000-0000-4000-8000-000000000002', 'patient', 'Test other patient', null, null, true),
  ('19000000-0000-4000-8000-000000000003', 'pharmacist', 'Test chosen pharmacist', '19000000-0000-4000-8000-000000000011', 'test', true),
  ('19000000-0000-4000-8000-000000000004', 'pharmacist', 'Test other pharmacist', '19000000-0000-4000-8000-000000000012', 'test', true);
insert into public.patients (id, pharmacy_id, language, city, age_years, weight_kg, fake) values
  ('19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000011', 'en', 'Doha', 62, 70, true),
  ('19000000-0000-4000-8000-000000000002', '19000000-0000-4000-8000-000000000012', 'en', 'Doha', 62, 70, true);
insert into public.patient_consents (patient_id, kind, granted) values
  ('19000000-0000-4000-8000-000000000001', 'onboarding-data', true),
  ('19000000-0000-4000-8000-000000000001', 'box-photo-retention', false);

set local role authenticated;
set local request.jwt.claim.sub = '19000000-0000-4000-8000-000000000001';
select throws_ok($$select public.stage_patient_scan('19000000-0000-4000-8000-000000000002', '[]')$$,
  '42501', null, 'a patient cannot stage another patient’s scan');
select set_config('reflow.test_intake', public.stage_patient_scan(auth.uid(),
  '[{"id":"19000000-0000-4000-8000-000000000021","productId":"metformin-500","source":"manual","strength":null,"frequency":"test patient entry"}]'
)::text, true);
select is(public.patient_scan_intake()->>'id', current_setting('reflow.test_intake'), 'the owner reads the staged scan');
select is(public.patient_scan_intake() #> '{selections,0,frequency}', null::jsonb, 'the patient read excludes free-text medication details');
select throws_ok($$select public.submit_patient_case(auth.uid(), null, null, '{}', null)$$,
  '42501', null, 'a patient cannot write their own risk assessment or draft');
set local request.jwt.claim.sub = '19000000-0000-4000-8000-000000000002';
select is(public.patient_scan_intake(), null::jsonb, 'another patient cannot read the staged scan');

reset role;
update public.patients set sex = 'female' where id = '19000000-0000-4000-8000-000000000001';
set local role service_role;
select set_config('reflow.test_assessment', '{
  "category":"incomplete","score":null,"reason":"Missing treatment","redFlags":[],"fastAnyway":true,
  "answers":{},"factors":[],"conditions":[],"holdReason":null
}', true);
select set_config('reflow.test_draft', '{
  "status":"draft","fake":true,"fasting":{"fastAnyway":{"glucoseChecks":{"from":"2026-11-23T04:00:00Z"}}},
  "lines":[{"medicineId":"19000000-0000-4000-8000-000000000021","reason":"not-confirmed"}]
}', true);
select throws_ok($$select public.submit_patient_case(
  '19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000012',
  current_setting('reflow.test_intake')::uuid, current_setting('reflow.test_assessment')::jsonb,
  current_setting('reflow.test_draft')::jsonb)$$, '23505', null, 'the case cannot be routed to a different pharmacy');
select throws_ok($$select public.submit_patient_case(
  '19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000011',
  current_setting('reflow.test_intake')::uuid, current_setting('reflow.test_assessment')::jsonb - 'redFlags',
  current_setting('reflow.test_draft')::jsonb)$$, '22023', null, 'a draft requires an explicit red-flag array');
select throws_ok($$select public.submit_patient_case(
  '19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000011',
  current_setting('reflow.test_intake')::uuid, current_setting('reflow.test_assessment')::jsonb || '{"fastAnyway":null}',
  current_setting('reflow.test_draft')::jsonb)$$, '22023', null, 'a draft requires a Boolean fast-anyway choice');
select throws_ok($$select public.submit_patient_case(
  '19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000011',
  current_setting('reflow.test_intake')::uuid, current_setting('reflow.test_assessment')::jsonb || '{"sex":"male"}',
  current_setting('reflow.test_draft')::jsonb)$$, '23505', 'The patient profile changed', 'rejects a case assessed with sex male');
select throws_ok($$select public.submit_patient_case(
  '19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000011',
  current_setting('reflow.test_intake')::uuid, current_setting('reflow.test_assessment')::jsonb || '{"sex":null}',
  current_setting('reflow.test_draft')::jsonb)$$, '23505', 'The patient profile changed', 'rejects a case assessed with sex null');
select is(public.submit_patient_case(
  '19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000011',
  current_setting('reflow.test_intake')::uuid, current_setting('reflow.test_assessment')::jsonb,
  current_setting('reflow.test_draft')::jsonb)::text, current_setting('reflow.test_intake'), 'the server saves the case');
select is(public.submit_patient_case(
  '19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000011',
  current_setting('reflow.test_intake')::uuid, current_setting('reflow.test_assessment')::jsonb,
  current_setting('reflow.test_draft')::jsonb)::text, current_setting('reflow.test_intake'), 'retry returns the same case');
select throws_ok($$select public.submit_patient_case(
  '19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000011',
  current_setting('reflow.test_intake')::uuid, current_setting('reflow.test_assessment')::jsonb || '{"fastAnyway":false}',
  current_setting('reflow.test_draft')::jsonb)$$, '23505', null, 'a changed choice cannot overwrite a submitted case');

reset role;
set local role authenticated;
set local request.jwt.claim.sub = '19000000-0000-4000-8000-000000000001';
select is(public.patient_waiting_case(), jsonb_build_object(
  'id', current_setting('reflow.test_intake'), 'status', 'draft', 'category', 'incomplete',
  'redFlags', '[]'::jsonb, 'fastAnyway', true, 'medicineProductIds', '["metformin-500"]'::jsonb,
  'medicines', '["metformin-500"]'::jsonb
), 'the patient projection excludes times, doses and patient-entered medicine details');
reset role;
savepoint unidentified;
update reflow_private.patient_case_medicine_details
set selections = selections || '[{"id":"19000000-0000-4000-8000-000000000029","productId":"metformin-500","result":"Photo unreadable"}]'
where assessment_id = current_setting('reflow.test_intake')::uuid;
update public.medicines set product_id = 'corrected' where id = '19000000-0000-4000-8000-000000000021';
set local role authenticated;
select is(public.patient_waiting_case() -> 'medicines', '["metformin-500", null]'::jsonb,
  'the list shows what the patient sent, including an unidentified medicine, and no unapproved correction');
reset role;
rollback to savepoint unidentified;
set local role authenticated;
select is((select count(*) from public.plan_lines), 0::bigint, 'RLS hides draft lines from the patient');
select is(public.patient_scan_intake()->'submitted', 'true'::jsonb, 'the browser can recognize a submitted intake');
select is(public.view_patient_case_medicine_details(current_setting('reflow.test_intake')::uuid), null::jsonb,
  'the patient case does not expose free-text medication details');
set local request.jwt.claim.sub = '19000000-0000-4000-8000-000000000002';
select is(public.patient_waiting_case(), null::jsonb, 'the waiting case is private to its patient');
set local request.jwt.claim.sub = '19000000-0000-4000-8000-000000000003';
select is((select count(*) from public.risk_assessments where id = current_setting('reflow.test_intake')::uuid),
  1::bigint, 'the chosen pharmacy can read the submitted case');
select is(public.view_patient_case_medicine_details(current_setting('reflow.test_intake')::uuid) #>> '{0,frequency}',
  'test patient entry', 'the chosen pharmacy can review the patient’s original medication details');
set local request.jwt.claim.sub = '19000000-0000-4000-8000-000000000004';
select is((select count(*) from public.risk_assessments where id = current_setting('reflow.test_intake')::uuid),
  0::bigint, 'a different pharmacy cannot read it');

set local request.jwt.claim.sub = '19000000-0000-4000-8000-000000000001';
select set_config('reflow.test_flagged_intake', public.stage_patient_scan(auth.uid(),
  '[{"id":"19000000-0000-4000-8000-000000000022","productId":"metformin-500","source":"manual","strength":null,"frequency":null}]'
)::text, true);
reset role;
set local role service_role;
select throws_ok($$select public.submit_patient_case(
  '19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000011',
  current_setting('reflow.test_flagged_intake')::uuid,
  current_setting('reflow.test_assessment')::jsonb || '{"redFlags":["pregnancy"]}', null
)$$, '22023', null, 'a flagged case cannot record a fast-anyway choice');
select is(public.submit_patient_case(
  '19000000-0000-4000-8000-000000000001', '19000000-0000-4000-8000-000000000011',
  current_setting('reflow.test_flagged_intake')::uuid,
  current_setting('reflow.test_assessment')::jsonb
    || '{"redFlags":["pregnancy"],"fastAnyway":false,"holdReason":"red-flag","conditions":["pregnancy"]}', null
)::text, current_setting('reflow.test_flagged_intake'), 'a flagged case is saved without a draft');

select * from finish();
rollback;
