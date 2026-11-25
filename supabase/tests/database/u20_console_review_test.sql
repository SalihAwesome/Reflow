begin;
select plan(26);

insert into auth.users (id) values
  ('20100000-0000-4000-8000-000000000001'), ('20100000-0000-4000-8000-000000000002'),
  ('20100000-0000-4000-8000-000000000003');
insert into public.pharmacies (id, name, fake) values
  ('20200000-0000-4000-8000-000000000001', 'Test pharmacy', true),
  ('20200000-0000-4000-8000-000000000002', 'Other pharmacy', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('20100000-0000-4000-8000-000000000001', 'pharmacist', '20200000-0000-4000-8000-000000000001', 'Test pharmacist', 'test-licence', true),
  ('20100000-0000-4000-8000-000000000002', 'pharmacist', '20200000-0000-4000-8000-000000000002', 'Other pharmacist', 'other-licence', true),
  ('20100000-0000-4000-8000-000000000003', 'patient', null, 'Abu Khalid', null, true);
insert into public.patients (id, pharmacy_id, language, city, fake)
values ('20100000-0000-4000-8000-000000000003', '20200000-0000-4000-8000-000000000001', 'ar', 'Doha', true);
insert into public.plans (id, patient_id)
values ('20300000-0000-4000-8000-000000000001', '20100000-0000-4000-8000-000000000003');
insert into public.plan_versions (id, plan_id, version, fasting)
values ('20400000-0000-4000-8000-000000000001', '20300000-0000-4000-8000-000000000001', 1,
  '{"kind":"not-advised","risk":"high","label":"not-advised","signOff":null}');
insert into public.rules (id, version, drug_class, logic, source, status, reason) values
  ('u20-test-insulin', '1', 'test-insulin', '{"labels":["adjust","prescriber"]}', 'Synthetic test rule', 'clinical-draft', 'Test fixture'),
  ('u20-test-levodopa', '1', 'test-levodopa', '{"labels":["prescriber"]}', 'Synthetic test rule', 'clinical-draft', 'Test fixture');
insert into public.medicines (id, patient_id, product_id, active_ingredient, strength, form, times_per_day,
  frequency_source, photo_path, keep_photo, match_confidence, missing_reasons) values
  ('20500000-0000-4000-8000-000000000001', '20100000-0000-4000-8000-000000000003', 'insulin-glargine',
    'Fixture ingredient', 'Fixture strength', 'Fixture form', 1, 'patient-entered', 'u20/insulin.jpg', false, 1, '{}'),
  ('20500000-0000-4000-8000-000000000002', '20100000-0000-4000-8000-000000000003', 'levodopa',
    'Fixture ingredient', 'Fixture strength', 'Fixture form', 4, 'patient-entered', 'u20/levodopa.jpg', true, 1, '{}');
insert into public.medicine_confirmations (patient_id, medicine_id, product_id, confirmed_at)
select patient_id, id, product_id, clock_timestamp() from public.medicines where id in (
  '20500000-0000-4000-8000-000000000001', '20500000-0000-4000-8000-000000000002'
);
insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, labels, rule_id, rule_version, reason) values
  ('20600000-0000-4000-8000-000000000001', '20100000-0000-4000-8000-000000000003', '20400000-0000-4000-8000-000000000001',
    '20500000-0000-4000-8000-000000000001', 'waiting-for-prescriber', '{prescriber,adjust}', 'u20-test-insulin', '1', 'rule-escalates-to-prescriber'),
  ('20600000-0000-4000-8000-000000000002', '20100000-0000-4000-8000-000000000003', '20400000-0000-4000-8000-000000000001',
    '20500000-0000-4000-8000-000000000002', 'waiting-for-prescriber', '{prescriber}', 'u20-test-levodopa', '1', 'rule-escalates-to-prescriber');
insert into public.risk_assessments (id, patient_id, category, score, case_intake, plan_version_id)
-- D23: Abu Khalid's score for this fictional test case.
values ('20700000-0000-4000-8000-000000000001', '20100000-0000-4000-8000-000000000003', 'high', 7,
  '{"redFlags":[],"fastAnyway":true}', '20400000-0000-4000-8000-000000000001');
insert into storage.objects (bucket_id, name) values ('box-photos', 'u20/insulin.jpg');

set local role authenticated;
set local request.jwt.claim.sub = '20100000-0000-4000-8000-000000000002';
select is(public.console_review_queue()->'queue', '[]'::jsonb, 'another pharmacy sees no case');
select is(public.console_review_case('20700000-0000-4000-8000-000000000001'), null::jsonb, 'another pharmacy cannot read the case');
select is((select count(*) from storage.objects where bucket_id = 'box-photos' and name = 'u20/insulin.jpg'), 0::bigint,
  'another pharmacy cannot read the photo');
set local request.jwt.claim.sub = '20100000-0000-4000-8000-000000000003';
select is(public.console_review_queue(), null::jsonb, 'a patient cannot open the queue');

set local request.jwt.claim.sub = '20100000-0000-4000-8000-000000000001';
select is(public.console_review_queue() #>> '{queue,0,name}', 'Abu Khalid', 'the pharmacist sees the submitted case');
select is((select count(*) from storage.objects where bucket_id = 'box-photos' and name = 'u20/insulin.jpg'), 1::bigint,
  'the case pharmacist can read the box photo');
select throws_ok($$select public.approve_plan_version('20400000-0000-4000-8000-000000000001', 'Test pharmacist', 'test-licence')$$,
  '42501', null, 'the direct pharmacist RPC cannot bypass the whole-plan check for a submitted case');
select throws_ok($$select public.approve_plan_version('20400000-0000-4000-8000-000000000001', 'Test pharmacist', 'test-licence',
  '20100000-0000-4000-8000-000000000001','20700000-0000-4000-8000-000000000001','{}')$$,
  '42501', null, 'pharmacists cannot call the server approval overload directly');

select public.sign_fasting_advice('20400000-0000-4000-8000-000000000001');
select public.edit_plan_line('20400000-0000-4000-8000-000000000001','20600000-0000-4000-8000-000000000001',
  '{"kind":"scheduled","slot":"iftar","dose_quantity":0.5,"dose_unit":"prescribed-dose","frequency_source":"pharmacist-confirmed","prescriber_name":"Demo Prescriber"}');
select public.edit_plan_line('20400000-0000-4000-8000-000000000001','20600000-0000-4000-8000-000000000002','{"note":"Sent to prescriber"}');

set local role service_role;
select throws_ok($$select public.edit_console_plan_line('20400000-0000-4000-8000-000000000001',
  '20600000-0000-4000-8000-000000000002','{"note":"Stale edit"}',
  '20100000-0000-4000-8000-000000000001','20700000-0000-4000-8000-000000000001','{}',null,null,false)$$,
  '40001', null, 'an edit cannot reuse a stale review snapshot');
select throws_ok($$select public.approve_plan_version('20400000-0000-4000-8000-000000000001','Test pharmacist','test-licence',
  '20100000-0000-4000-8000-000000000001','20700000-0000-4000-8000-000000000001','{}')$$,
  '40001', null, 'an approval cannot reuse a stale review snapshot');
reset role;
select throws_ok($$select public.approve_plan_version('20400000-0000-4000-8000-000000000001','Test pharmacist','test-licence',
  '20100000-0000-4000-8000-000000000001','20700000-0000-4000-8000-000000000001',
  public.console_review_case('20700000-0000-4000-8000-000000000001'))$$,
  '55000', null, 'sending a levodopa line does not make it approvable');

select public.edit_console_plan_line('20400000-0000-4000-8000-000000000001','20600000-0000-4000-8000-000000000002',
  '{"kind":"scheduled","slot":"iftar","dose_quantity":1,"dose_unit":"prescribed-dose","frequency_source":"pharmacist-confirmed","prescriber_name":"Demo Prescriber"}',
  '20100000-0000-4000-8000-000000000001','20700000-0000-4000-8000-000000000001',
  public.console_review_case('20700000-0000-4000-8000-000000000001'), null, null, false, '{"bandModes":["lowSugarWarning"]}');
select is((select fasting #> '{fastAnyway,bandModes}' from public.plan_versions
  where id = '20400000-0000-4000-8000-000000000001'), '["lowSugarWarning"]'::jsonb, 'a resolution saves the engine monitoring settings with the line');

insert into public.risk_assessments (id, patient_id, assessed_at, category, score, case_intake)
select '20700000-0000-4000-8000-000000000002', patient_id, assessed_at + interval '1 second', 'low', 0,
  '{"redFlags":["hypoglycemia"],"fastAnyway":false}' from public.risk_assessments
where id = '20700000-0000-4000-8000-000000000001';
insert into reflow_private.patient_case_medicine_details (assessment_id, selections)
values ('20700000-0000-4000-8000-000000000002', '[{"id":"20500000-0000-4000-8000-000000000001"}]');
select is(public.console_review_case('20700000-0000-4000-8000-000000000002') -> 'version', 'null'::jsonb,
  'a red-flag case has no draft before a pharmacist reviews the flags');
select is(public.console_review_case('20700000-0000-4000-8000-000000000001') ->> 'newerRedFlagCase',
  '20700000-0000-4000-8000-000000000002', 'the older case identifies the latest unreviewed red-flag case');
select throws_ok($$select public.approve_plan_version('20400000-0000-4000-8000-000000000001','Test pharmacist','test-licence',
  '20100000-0000-4000-8000-000000000001','20700000-0000-4000-8000-000000000001',
  public.console_review_case('20700000-0000-4000-8000-000000000001'))$$,
  '55000', 'Review the patient''s red flags before approving this plan', 'newer unreviewed red flags block an otherwise approvable version');
set local role authenticated;
select throws_ok($$select public.start_red_flag_draft('20700000-0000-4000-8000-000000000002',
  '20100000-0000-4000-8000-000000000001', '{}', '{}', '[]')$$, '42501', null,
  'a browser cannot create its own red-flag draft');
reset role;
select public.start_red_flag_draft('20700000-0000-4000-8000-000000000002','20100000-0000-4000-8000-000000000001',
  public.console_review_case('20700000-0000-4000-8000-000000000002'),
  '{"status":"draft","fake":true,"fasting":{"kind":"not-advised","risk":"low","score":0,"fastAnyway":null,"signOff":null},
    "lines":[{"medicineId":"20500000-0000-4000-8000-000000000001","kind":"waiting-for-prescriber",
      "labels":["prescriber","adjust"],"rule":{"ruleId":"u20-test-insulin","ruleVersion":"1"},"reason":"rule-escalates-to-prescriber"}]}', '[]');
select is((select array[pharmacist_name, licence_number] from reflow_private.red_flag_reviews
  where assessment_id = '20700000-0000-4000-8000-000000000002' and reviewed_at is not null and red_flags = '["hypoglycemia"]'),
  array['Test pharmacist','test-licence'], 'the review stores the pharmacist, licence, time and flags');
select is((select array[version.status::text, version.fasting ->> 'kind', line.kind::text]
  from public.risk_assessments as assessment join public.plan_versions as version on version.id = assessment.plan_version_id
  join public.plan_lines as line on line.plan_version_id = version.id
  where assessment.id = '20700000-0000-4000-8000-000000000002' and version.fasting -> 'fastAnyway' = 'null'::jsonb),
  array['draft','not-advised','waiting-for-prescriber'], 'the recorded review saves the engine draft and lines without a fast-anyway choice');

select is(public.console_review_case('20700000-0000-4000-8000-000000000001') ->> 'newerRedFlagCase',
  '20700000-0000-4000-8000-000000000002', 'reviewing newer red flags does not clear the older draft blocker');
select throws_ok($$select public.approve_plan_version('20400000-0000-4000-8000-000000000001','Test pharmacist','test-licence',
  '20100000-0000-4000-8000-000000000001','20700000-0000-4000-8000-000000000001',
  public.console_review_case('20700000-0000-4000-8000-000000000001'))$$,
  '55000', null, 'newer reviewed red flags still block the older draft');
-- The approval fixture below has no newer red-flag assessment.
delete from public.risk_assessments where id = '20700000-0000-4000-8000-000000000002';
select public.approve_plan_version('20400000-0000-4000-8000-000000000001','Test pharmacist','test-licence',
  '20100000-0000-4000-8000-000000000001','20700000-0000-4000-8000-000000000001',
  public.console_review_case('20700000-0000-4000-8000-000000000001'));
select is((select array[status::text, pharmacist_name, licence_number] from public.plan_versions
  where id = '20400000-0000-4000-8000-000000000001'), array['approved','Test pharmacist','test-licence'], 'approval records pharmacist identity');
select is((select count(*) from public.plan_edits where plan_version_id = '20400000-0000-4000-8000-000000000001'
  and previous_value is not null and new_value is not null), 3::bigint, 'each line edit keeps its before and after values');
select is(public.pending_box_photo_deletions('20400000-0000-4000-8000-000000000001'), array['u20/insulin.jpg'],
  'approval queues the unkept photo and preserves the kept photo');
set local role authenticated;
select is((select item ->> 'status' from jsonb_array_elements(public.console_review_queue() -> 'queue') as entry(item)
  where item ->> 'id' = '20700000-0000-4000-8000-000000000001'), 'approved', 'pending photo cleanup stays in the review queue');
reset role;

delete from public.risk_assessments where id = '20700000-0000-4000-8000-000000000002';
select is((select count(*) from reflow_private.red_flag_reviews), 0::bigint,
  'removing a demo assessment also clears its red-flag review');
select ok((select relrowsecurity from pg_class where oid = 'reflow_private.red_flag_reviews'::regclass),
  'red-flag review records have row-level security');

select * from finish();
rollback;
