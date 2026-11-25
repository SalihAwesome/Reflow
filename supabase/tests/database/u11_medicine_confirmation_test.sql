begin;
select plan(16);

insert into auth.users (id) values
  ('11000000-0000-4000-8000-000000000001'),
  ('11000000-0000-4000-8000-000000000002'),
  ('11000000-0000-4000-8000-000000000003');
insert into public.pharmacies (id, name, fake) values
  ('11000000-0000-4000-8000-000000000011', 'Test pharmacy', true);
insert into public.app_users (id, role, display_name, pharmacy_id, licence_number, fake) values
  ('11000000-0000-4000-8000-000000000001', 'patient', 'Test patient', null, null, true),
  ('11000000-0000-4000-8000-000000000002', 'pharmacist', 'Test pharmacist', '11000000-0000-4000-8000-000000000011', 'test', true),
  ('11000000-0000-4000-8000-000000000003', 'patient', 'Other patient', null, null, true);
insert into public.patients (id, pharmacy_id, language, city, age_years, weight_kg, fake) values
  ('11000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000011', 'en', 'Doha', 62, 70, true);
insert into public.patient_consents (patient_id, kind, granted) values
  ('11000000-0000-4000-8000-000000000001', 'onboarding-data', true),
  ('11000000-0000-4000-8000-000000000001', 'box-photo-retention', false);

set local role authenticated;
set local request.jwt.claim.sub = '11000000-0000-4000-8000-000000000001';
select throws_ok($$select public.stage_confirmed_patient_scan(auth.uid(), auth.uid(), '[]')$$,
  '42501', null, 'patient sessions cannot mint confirmations');

reset role;
set local role service_role;
select set_config('reflow.u11_selections', '[
  {"id":"11000000-0000-4000-8000-000000000021","productId":"test-product","source":"manual",
    "answer":"yes","result":"confirmed","catalogStrength":"test strength","timesPerDay":1,"frequency":"1"},
  {"id":"11000000-0000-4000-8000-000000000022","productId":"test-suggestion","source":"camera","answer":"yes",
    "result":"readings-disagree","photoPath":"11000000-0000-4000-8000-000000000001/test.jpg","readings":{"codeConflict":true}}
]', true);
select throws_ok($$select public.stage_confirmed_patient_scan(
  '11000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000031',
  current_setting('reflow.u11_selections')::jsonb
)$$, '55000', null, 'the stage cannot attach an unreserved photo');
select public.reserve_scan_photos('11000000-0000-4000-8000-000000000001',
  array['11000000-0000-4000-8000-000000000001/test.jpg']);
select is(public.stage_confirmed_patient_scan(
  '11000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000031',
  current_setting('reflow.u11_selections')::jsonb
)::text, '11000000-0000-4000-8000-000000000031', 'the server records the scan');
select is(public.scan_photos_to_clean('11000000-0000-4000-8000-000000000001',
  array['11000000-0000-4000-8000-000000000001/test.jpg']), '{}'::text[],
  'an attached photo passes to the existing approval-time retention workflow');
select ok(public.confirmed_scan_exists(
  '11000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000031',
  current_setting('reflow.u11_selections')::jsonb
), 'an unchanged retry can skip existing uploads');

reset role;
set local role authenticated;
select is(public.patient_scan_intake() #>> '{selections,0,confirmation,productId}',
  'test-product', 'the case intake reads the exact product from the confirmation row');
select is(public.patient_scan_intake() #>> '{selections,0,medicine,frequency_source}',
  'patient-entered', 'the frequency carries its source into the draft');
select is(public.patient_scan_intake() #>> '{selections,1,confirmation,productId}',
  null::text, 'disagreement cannot produce a positive confirmation');
select is(public.patient_scan_intake() #>> '{selections,1,productId}',
  'test-suggestion', 'the fake intake keeps the picked identity for demo scoring');
select is(public.patient_scan_intake() #> '{selections,1,readings}',
  null::jsonb, 'the patient intake does not expose the extraction');

reset role;
set local role service_role;
select is(public.submit_patient_case(
  '11000000-0000-4000-8000-000000000001', '11000000-0000-4000-8000-000000000011',
  '11000000-0000-4000-8000-000000000031',
  '{"redFlags":[],"fastAnyway":false,"category":"incomplete","reason":"test","answers":{},"factors":[],"conditions":[]}',
  '{"status":"draft","fake":true,"fasting":{},
    "rules":[{"id":"test-rule","version":"1","drugClass":"test","source":"test","status":"clinical-draft","reason":"test"}],
    "lines":[
      {"medicineId":"11000000-0000-4000-8000-000000000021","kind":"scheduled","slot":"iftar",
        "dose":{"quantity":1,"unit":"prescribed-dose"},"labels":["move"],"rule":{"ruleId":"test-rule","ruleVersion":"1"},
        "frequencySource":"patient-entered"},
      {"medicineId":"11000000-0000-4000-8000-000000000022","kind":"unscheduled","reason":"no-product"}
    ]}'
)::text, '11000000-0000-4000-8000-000000000031', 'the server saves both provisional and unscheduled lines');

reset role;
insert into storage.objects (bucket_id, name)
values ('box-photos', '11000000-0000-4000-8000-000000000001/test.jpg');
set local role authenticated;
set local request.jwt.claim.sub = '11000000-0000-4000-8000-000000000002';
select set_config('reflow.u11_version', (select plan_version_id::text from public.risk_assessments
  where id = '11000000-0000-4000-8000-000000000031'), true);
select is((select line ->> 'frequency_source' from jsonb_array_elements(
  public.view_plan(current_setting('reflow.u11_version')::uuid) -> 'lines'
) as lines(line) where line ->> 'medicine_id' = '11000000-0000-4000-8000-000000000021'),
  'patient-entered', 'the pharmacist sees the provisional line source');
select set_config('reflow.u11_case',
  public.console_review_case('11000000-0000-4000-8000-000000000031')::text, true);
reset role;
set local role service_role;
select throws_ok($$select public.approve_plan_version(
  current_setting('reflow.u11_version')::uuid, 'Test pharmacist', 'test',
  '11000000-0000-4000-8000-000000000002', '11000000-0000-4000-8000-000000000031',
  current_setting('reflow.u11_case')::jsonb
)$$, '55000', 'Plan version has unresolved lines', 'a draft with unresolved evidence cannot be approved');
reset role;
set local role authenticated;
select is(public.view_patient_case_medicine_details('11000000-0000-4000-8000-000000000031') #>> '{1,readings,codeConflict}',
  'true', 'the assigned pharmacist sees the saved reading');
select is((select count(*) from storage.objects where bucket_id = 'box-photos'),
  1::bigint, 'the assigned pharmacist can retrieve the box photo');
set local request.jwt.claim.sub = '11000000-0000-4000-8000-000000000003';
select is((select count(*) from storage.objects where bucket_id = 'box-photos'),
  0::bigint, 'a patient outside the case cannot retrieve the box photo');

select * from finish();
rollback;
