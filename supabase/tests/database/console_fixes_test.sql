begin;
select plan(55);

insert into auth.users (id) values ('43100000-0000-4000-8000-000000000001'), ('43100000-0000-4000-8000-000000000003');
insert into public.pharmacies (id, name, fake) values ('43200000-0000-4000-8000-000000000001', 'Test pharmacy', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('43100000-0000-4000-8000-000000000001', 'pharmacist', '43200000-0000-4000-8000-000000000001', 'Test pharmacist', 'test-licence', true),
  ('43100000-0000-4000-8000-000000000003', 'patient', null, 'Test patient', null, true);
insert into public.patients (id, pharmacy_id, language, city, fake)
values ('43100000-0000-4000-8000-000000000003', '43200000-0000-4000-8000-000000000001', 'en', 'Doha', true);
insert into public.plans (id, patient_id) values ('43300000-0000-4000-8000-000000000001', '43100000-0000-4000-8000-000000000003');
insert into public.plan_versions (id, plan_id, version, fasting) values
  ('43400000-0000-4000-8000-000000000001', '43300000-0000-4000-8000-000000000001', 1,
    '{"kind":"not-advised","risk":"high","label":"not-advised","fastAnyway":{"bandModes":["dehydrationWarning"]},
      "signOff":{"pharmacistId":"43100000-0000-4000-8000-000000000001","pharmacistName":"Test pharmacist","signedAt":"2026-02-01T00:00:00Z"}}');
insert into public.rules (id, version, drug_class, logic, source, status, reason)
values ('u43-metformin', '1', 'test', '{"id":"u43-metformin","labels":["move"]}', 'Synthetic test rule', 'clinical-draft', 'Test fixture');
insert into public.medicines (id, patient_id, product_id, strength, times_per_day, frequency_source, missing_reasons) values
  ('43500000-0000-4000-8000-000000000001', '43100000-0000-4000-8000-000000000003', 'metformin', null, 3, 'patient-entered',
    '{"active_ingredient":"-","strength":"-","form":"-","photo":"-","match_confidence":"-"}'),
  ('43500000-0000-4000-8000-000000000002', '43100000-0000-4000-8000-000000000003', null, null, null, null,
    '{"product_id":"-","active_ingredient":"-","strength":"-","form":"-","photo":"-","match_confidence":"-","frequency":"-"}');
insert into public.medicine_confirmations (patient_id, medicine_id, product_id, confirmed_at, reason) values
  ('43100000-0000-4000-8000-000000000003', '43500000-0000-4000-8000-000000000001', 'metformin', clock_timestamp(), null),
  ('43100000-0000-4000-8000-000000000003', '43500000-0000-4000-8000-000000000002', null, null, 'rejected');
insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit, labels,
  rule_id, rule_version, reason, frequency_source) values
  ('43600000-0000-4000-8000-000000000001', '43100000-0000-4000-8000-000000000003', '43400000-0000-4000-8000-000000000001',
    '43500000-0000-4000-8000-000000000001', 'scheduled', 'iftar', 2, 'prescribed-dose', '{move}', 'u43-metformin', '1', null, 'patient-entered'),
  ('43600000-0000-4000-8000-000000000002', '43100000-0000-4000-8000-000000000003', '43400000-0000-4000-8000-000000000001',
    '43500000-0000-4000-8000-000000000001', 'scheduled', 'suhoor', 1, 'prescribed-dose', '{move}', 'u43-metformin', '1', null, 'patient-entered'),
  ('43600000-0000-4000-8000-000000000003', '43100000-0000-4000-8000-000000000003', '43400000-0000-4000-8000-000000000001',
    '43500000-0000-4000-8000-000000000002', 'unscheduled', null, null, null, null, null, null, 'no-product', null);
insert into public.risk_assessments (id, patient_id, assessed_at, category, score, case_intake, plan_version_id) values
  ('43700000-0000-4000-8000-000000000001', '43100000-0000-4000-8000-000000000003', now() - interval '1 hour', 'high', 7,
    '{"redFlags":[],"fastAnyway":true}', '43400000-0000-4000-8000-000000000001');
insert into public.patient_consents (patient_id, kind, granted) values
  ('43100000-0000-4000-8000-000000000003', 'onboarding-data', true), ('43100000-0000-4000-8000-000000000003', 'box-photo-retention', true);
insert into reflow_private.patient_case_medicine_details (assessment_id, selections) values ('43700000-0000-4000-8000-000000000001',
  '[{"id":"43500000-0000-4000-8000-000000000001","answer":"yes"},{"id":"43500000-0000-4000-8000-000000000002","answer":"no"}]');

set local request.jwt.claim.sub = '43100000-0000-4000-8000-000000000001';
create function pg_temp.live() returns jsonb language sql as
  $$ select public.console_review_case('43700000-0000-4000-8000-000000000001') $$;
create function pg_temp.sign(lines uuid[], strength text, checked jsonb) returns uuid language sql as $$
  select public.sign_console_plan_lines('43400000-0000-4000-8000-000000000001', lines, '43100000-0000-4000-8000-000000000001',
    '43700000-0000-4000-8000-000000000001', checked, strength, null) $$;
create function pg_temp.identify(note text, drafted jsonb) returns uuid language sql as $$
  select public.resolve_console_medicine('43400000-0000-4000-8000-000000000001', '43500000-0000-4000-8000-000000000002',
    '43100000-0000-4000-8000-000000000001', '43700000-0000-4000-8000-000000000001', pg_temp.live(),
    '{"id":"gliclazide-mr","ingredient":"gliclazide","strength":"30 mg","form":null,"frequency":1}', 'box-seen', note, drafted,
    '[{"id":"u43-sulfonylurea","version":"1","drugClass":"test","source":"Synthetic test rule","reviewer":null,"reason":"Test fixture","labels":["adjust"]}]',
    '{"bandModes":["dehydrationWarning","lowSugarWarning"]}') $$;

set local role authenticated;
select throws_ok($$select public.sign_console_plan_lines('43400000-0000-4000-8000-000000000001', '{}', null, null, '{}', null, null)$$,
  '42501', null, 'a browser cannot sign doses directly');
select throws_ok($$select public.resolve_console_medicine('43400000-0000-4000-8000-000000000001', null, null, null, '{}', '{}', null, null, '[]', '[]', null)$$,
  '42501', null, 'a browser cannot identify a medicine directly');
reset role;

select throws_ok($$select pg_temp.sign('{43600000-0000-4000-8000-000000000001}', null, '{}')$$, '40001', null,
  'signing needs the case the pharmacist saw');
select throws_ok($$select pg_temp.sign('{43600000-0000-4000-8000-000000000001,43600000-0000-4000-8000-000000000003}', null, pg_temp.live())$$,
  '55000', null, 'one signature cannot cover two medicines');
select is((select count(signed_by) from public.plan_lines where plan_version_id = '43400000-0000-4000-8000-000000000001'), 0::bigint,
  'a refused signature signs nothing');
select pg_temp.sign('{43600000-0000-4000-8000-000000000001,43600000-0000-4000-8000-000000000002}', ' 500 mg ', pg_temp.live());
select is((select count(signed_by) from public.plan_lines where medicine_id = '43500000-0000-4000-8000-000000000001'), 2::bigint,
  'one action signs both doses of the medicine');
select is((select count(*) from public.plan_edits where plan_version_id = '43400000-0000-4000-8000-000000000001'), 2::bigint,
  'each signed dose keeps its own history entry');
select is((select strength from public.medicines where id = '43500000-0000-4000-8000-000000000001'), '500 mg', 'the missing strength is recorded');
select is((select count(*) from public.plan_edits where new_value #>> '{medicine_fields,strength}' = '500 mg'), 1::bigint,
  'the history shows the recorded strength');

select throws_ok($$select public.edit_console_plan_line('43400000-0000-4000-8000-000000000001', '43600000-0000-4000-8000-000000000001',
  '{"kind":"scheduled","slot":"night","dose_quantity":1}', '43100000-0000-4000-8000-000000000001',
  '43700000-0000-4000-8000-000000000001', pg_temp.live(), null, null, true)$$,
  '55000', 'The prescribed doses are already scheduled', 'an added dose cannot exceed the prescribed doses');

select throws_ok($$select pg_temp.identify(' ', '[{"kind":"scheduled","slot":"iftar","dose_quantity":1}]')$$, '22023', null,
  'a medicine the patient rejected needs an explanation');
select pg_temp.identify('Saw the box at the counter', '[{"kind":"scheduled","slot":"iftar","timing":null,"dose_quantity":1,
  "dose_unit":"prescribed-dose","labels":["adjust"],"rule_id":"u43-sulfonylurea","rule_version":"1","frequency_source":"pharmacist-confirmed"}]');
select is((select array[product_id, strength, times_per_day::text, frequency_source::text] from public.medicines
  where id = '43500000-0000-4000-8000-000000000002'), array['gliclazide-mr', '30 mg', '1', 'pharmacist-confirmed'],
  'the pharmacist records the product, strength and frequency');
select is((select array[product_id, confirmed_by::text, evidence, evidence_note] from public.medicine_confirmations
  where medicine_id = '43500000-0000-4000-8000-000000000002' order by recorded_at desc limit 1),
  array['gliclazide-mr', '43100000-0000-4000-8000-000000000001', 'box-seen', 'Saw the box at the counter'],
  'the confirmation names the pharmacist and the evidence');
select is((select array[kind::text, slot::text, (signed_by is null)::text] from public.plan_lines
  where medicine_id = '43500000-0000-4000-8000-000000000002'), array['scheduled', 'iftar', 'true'],
  'the new dose still needs a signature');
select is((select previous_value ->> 'reason' from public.plan_edits as edit join public.plan_lines as line on line.id = edit.plan_line_id
  where line.medicine_id = '43500000-0000-4000-8000-000000000002'), 'no-product', 'the history keeps the replaced line');
select is((select fasting -> 'signOff' from public.plan_versions where id = '43400000-0000-4000-8000-000000000001'), 'null'::jsonb,
  'new monitoring settings need a new fasting signature');
create function pg_temp.correct(frequency integer, drafted jsonb) returns uuid language sql as $$
  select public.resolve_console_medicine('43400000-0000-4000-8000-000000000001', '43500000-0000-4000-8000-000000000001',
    '43100000-0000-4000-8000-000000000001', '43700000-0000-4000-8000-000000000001', pg_temp.live(),
    jsonb_build_object('id', 'metformin', 'ingredient', 'metformin', 'strength', '850 mg', 'form', null, 'frequency', frequency),
    'box-seen', null, drafted, '[]', '{"bandModes":["dehydrationWarning","lowSugarWarning"]}') $$;
savepoint corrected;
select pg_temp.correct(1, '[{"kind":"scheduled","slot":"iftar","timing":null,"dose_quantity":1,"dose_unit":"prescribed-dose",
  "labels":["move"],"rule_id":"u43-metformin","rule_version":"1","frequency_source":"pharmacist-confirmed"}]');
select is((select array[count(*), count(signed_by)] from public.plan_lines where medicine_id = '43500000-0000-4000-8000-000000000001'),
  array[1, 0]::bigint[], 'a correction to fewer doses replaces doses that were already signed');
select is((select count(*) from public.plan_edits where previous_value ->> 'medicine_id' = '43500000-0000-4000-8000-000000000001'), 3::bigint,
  'the history of a removed dose stays');
rollback to savepoint corrected;

-- The doctor was contacted about the old product, whose line always needs a prescriber.
update public.plan_lines set kind = 'waiting-for-prescriber', slot = null, dose_quantity = null, dose_unit = null, labels = '{prescriber}',
  reason = 'rule-escalates-to-prescriber', frequency_source = null, signed_by = null, signed_by_name = null, signed_at = null
where id = '43600000-0000-4000-8000-000000000001';
select lives_ok($$select public.resolve_console_medicine('43400000-0000-4000-8000-000000000001', '43500000-0000-4000-8000-000000000001',
  '43100000-0000-4000-8000-000000000001', '43700000-0000-4000-8000-000000000001', pg_temp.live(),
  '{"id":"gliclazide-mr","ingredient":"gliclazide","strength":"30 mg","form":null,"frequency":1}', 'box-seen', null,
  '[{"kind":"scheduled","slot":"iftar","timing":null,"dose_quantity":1,"dose_unit":"prescribed-dose","labels":["adjust"],
    "rule_id":"u43-sulfonylurea","rule_version":"1","frequency_source":"pharmacist-confirmed"}]', '[]', null)$$,
  'another product does not keep the prescriber requirement');
select is((select array[count(*), count(*) filter (where line.requires_prescriber), (select count(*) from public.plan_edits
    where plan_version_id = '43400000-0000-4000-8000-000000000001' and previous_value ->> 'medicine_id' = '43500000-0000-4000-8000-000000000001')]
  from public.plan_lines as line where line.medicine_id = '43500000-0000-4000-8000-000000000001'), array[1, 0, 3]::bigint[],
  'the new line takes over the history of the old product');
rollback to savepoint corrected;

update public.plan_edits set plan_line_id = '43600000-0000-4000-8000-000000000002'
where plan_line_id = '43600000-0000-4000-8000-000000000001';
select pg_temp.correct(1, '[{"kind":"scheduled","slot":"iftar","timing":null,"dose_quantity":1,"dose_unit":"prescribed-dose",
  "labels":["move"],"rule_id":"u43-metformin","rule_version":"1","frequency_source":"pharmacist-confirmed"}]');
select is((select array[plan_line_id::text, previous_value ->> 'id', previous_value ->> 'slot'] from public.plan_edits
  where new_value ? 'medicine_fields' and new_value #>> '{medicine_fields,strength}' = '850 mg'),
  array['43600000-0000-4000-8000-000000000002', '43600000-0000-4000-8000-000000000002', 'suhoor'],
  'the history shows what the reused dose was before');
select is((select jsonb_array_length(previous_value -> 'replaced_lines') from public.plan_edits
  where new_value #>> '{medicine_fields,strength}' = '850 mg'), 2, 'the history keeps every dose that the correction replaced');
rollback to savepoint corrected;

update public.medicines set photo_path = 'box/one.jpg', keep_photo = true, strength = '850MG' where id = '43500000-0000-4000-8000-000000000001';
select pg_temp.correct(1, '[{"kind":"unscheduled","reason":"no-rule","slot":null,"timing":null,"dose_quantity":null,
  "dose_unit":null,"labels":null,"rule_id":null,"rule_version":null,"frequency_source":null}]');
select ok((select not photo_mismatch from public.medicines where id = '43500000-0000-4000-8000-000000000001'),
  'the patient keeps the photo when the medicine stays the same');
update public.medicines set strength = '500 mg' where id = '43500000-0000-4000-8000-000000000001';
select pg_temp.correct(1, '[{"kind":"unscheduled","reason":"no-rule","slot":null,"timing":null,"dose_quantity":null,
  "dose_unit":null,"labels":null,"rule_id":null,"rule_version":null,"frequency_source":null}]');
select ok((select photo_mismatch from public.medicines where id = '43500000-0000-4000-8000-000000000001'),
  'the photo of another strength is marked');
update public.plan_versions set status = 'approved', approved_by = '43100000-0000-4000-8000-000000000001',
  approving_pharmacy_id = '43200000-0000-4000-8000-000000000001', pharmacist_name = 'Test pharmacist', licence_number = 'test-licence',
  approved_at = clock_timestamp() where id = '43400000-0000-4000-8000-000000000001';
update public.medicines set photo_path = 'box/one.jpg', keep_photo = true where id = '43500000-0000-4000-8000-000000000001';
set local request.jwt.claim.sub = '43100000-0000-4000-8000-000000000003';
select is((select jsonb_agg(distinct line -> 'photo') from jsonb_array_elements(public.patient_plan() #> '{approved,lines}') as entry(line)
  where line ->> 'medicineId' = '43500000-0000-4000-8000-000000000001'), '[false]'::jsonb, 'the patient does not see that photo, even with consent');
select is(public.patient_plan_photo('43500000-0000-4000-8000-000000000001'), null, 'the patient cannot open that photo');
rollback to savepoint corrected;

-- An older request with red flags that nobody reviewed holds this later request too.
insert into public.risk_assessments (id, patient_id, assessed_at, category, score, case_intake) values
  ('43700000-0000-4000-8000-000000000004', '43100000-0000-4000-8000-000000000003', now() - interval '2 hours', 'high', 7,
    '{"redFlags":["hypoglycemia"],"fastAnyway":false}');
create function pg_temp.approve() returns uuid language sql as $$
  select public.approve_plan_version('43400000-0000-4000-8000-000000000001', 'Test pharmacist', 'test-licence',
    '43100000-0000-4000-8000-000000000001', '43700000-0000-4000-8000-000000000001', pg_temp.live()) $$;
select pg_temp.sign(array(select id from public.plan_lines where medicine_id = '43500000-0000-4000-8000-000000000002'), null, pg_temp.live());
select public.sign_fasting_advice('43400000-0000-4000-8000-000000000001');
select is(pg_temp.live() ->> 'newerRedFlagCase', '43700000-0000-4000-8000-000000000004', 'the console names the request to review first');
select throws_ok('select pg_temp.approve()', '55000', 'Review the patient''s red flags before approving this plan',
  'an older unreviewed red flag stops approval');
savepoint unreviewed;
update public.patients set age_years = 60, weight_kg = 70 where id = '43100000-0000-4000-8000-000000000003';
insert into reflow_private.patient_scan_intakes (patient_id, selections, verified) values ('43100000-0000-4000-8000-000000000003',
  '[{"id":"43500000-0000-4000-8000-000000000001","answer":"yes","productId":"metformin"},
    {"id":"43500000-0000-4000-8000-000000000002","answer":"no","productId":"metformin"}]', true);
set local request.jwt.claim.sub = '43100000-0000-4000-8000-000000000003';
select is(public.patient_scan_intake() #> '{selections,0,medicine}', 'null'::jsonb, 'a strength the pharmacist typed stays out of the scan');
select is((public.patient_scan_intake() #> '{selections,1}') - '{id,strengthEntered}'::text[],
  '{"productId":null,"medicine":null,"confirmation":null}', 'a correction stays out of the scan before approval');
set local role authenticated;
select is((select count(*) from public.medicines), 0::bigint, 'the patient cannot read a corrected medicine before approval');
select is((select count(*) from public.medicine_confirmations where confirmed_by is not null), 0::bigint,
  'the patient cannot read the confirmation by the pharmacist before approval');
reset role;
rollback to savepoint unreviewed;
insert into public.plan_versions (id, plan_id, version, fasting) values ('43400000-0000-4000-8000-000000000009',
  '43300000-0000-4000-8000-000000000001', 9, '{"kind":"assessed","risk":"low","score":0}');
select throws_ok($$select public.approve_plan_version('43400000-0000-4000-8000-000000000009', 'Test pharmacist', 'test-licence')$$,
  '55000', 'Review the patient''s red flags before approving this plan', 'a plan without a submitted case waits for the same review');
update public.risk_assessments set plan_version_id = '43400000-0000-4000-8000-000000000009' where id = '43700000-0000-4000-8000-000000000004';
select is(public.console_review_case('43700000-0000-4000-8000-000000000004') -> 'superseded', 'true'::jsonb,
  'a draft from older answers cannot replace the plan of a later request');
rollback to savepoint unreviewed;
update public.risk_assessments set assessed_at = clock_timestamp() where id = '43700000-0000-4000-8000-000000000004';
select is(public.start_red_flag_draft('43700000-0000-4000-8000-000000000004', '43100000-0000-4000-8000-000000000001',
  public.console_review_case('43700000-0000-4000-8000-000000000004'), null, null), '43700000-0000-4000-8000-000000000004',
  'the latest red flag can be reviewed without prayer times for a plan');
rollback to savepoint unreviewed;
update public.plan_versions set status = 'approved', approved_by = '43100000-0000-4000-8000-000000000001',
  approving_pharmacy_id = '43200000-0000-4000-8000-000000000001', pharmacist_name = 'Test pharmacist', licence_number = 'test-licence',
  approved_at = clock_timestamp() where id = '43400000-0000-4000-8000-000000000001';
set local request.jwt.claim.sub = '43100000-0000-4000-8000-000000000003';
select is(public.patient_plan() -> 'reviewHold', 'true'::jsonb, 'a plan approved over an unreviewed red flag is on hold');
select throws_ok($$select public.accept_plan_version('43400000-0000-4000-8000-000000000001')$$, '55000', null,
  'the patient cannot accept that plan');
set local role authenticated;
select is((select count(*) from public.plan_versions) + (select count(*) from public.plan_lines) + (select count(*) from public.medicines), 0::bigint,
  'the patient cannot read the plan on hold or its medicines from the tables');
reset role;
delete from public.risk_assessments where id = '43700000-0000-4000-8000-000000000004';
set local role authenticated;
select is(array[(select count(*) from public.plan_versions), (select count(*) from public.medicines),
  (select count(*) from public.medicine_confirmations where confirmed_by is not null)], array[1, 2, 0]::bigint[],
  'the patient can read both once the hold ends, but not the notes of the pharmacist');
reset role;
rollback to savepoint unreviewed;
select is(public.start_red_flag_draft('43700000-0000-4000-8000-000000000004', '43100000-0000-4000-8000-000000000001',
  public.console_review_case('43700000-0000-4000-8000-000000000004'), null, null), '43700000-0000-4000-8000-000000000004',
  'the pharmacist records the review of the older request');
select is((select count(*) from public.plan_versions where plan_id = '43300000-0000-4000-8000-000000000001'), 1::bigint,
  'the older request starts no plan');
select is((select count(*) from jsonb_array_elements(public.console_review_queue() -> 'queue')), 1::bigint,
  'the reviewed older request leaves the queue');
select lives_ok('select pg_temp.approve()', 'the later request can then be approved');
set local request.jwt.claim.sub = '43100000-0000-4000-8000-000000000003';
select is((select line ->> 'name' from jsonb_array_elements(public.patient_plan() #> '{approved,lines}') as entry(line)
  where line ->> 'medicineId' = '43500000-0000-4000-8000-000000000001' limit 1), 'metformin 500 mg', 'the patient sees the approved strength');
rollback to savepoint corrected;
select is(public.console_review_queue() #>> '{queue,0,medicineCount}', '2', 'the queue shows how many medicines the patient sent');

-- The patient holds version 1, which a later red-flag submission puts on hold.
update public.plan_versions set status = 'approved', approved_by = '43100000-0000-4000-8000-000000000001',
  approving_pharmacy_id = '43200000-0000-4000-8000-000000000001', pharmacist_name = 'Test pharmacist', licence_number = 'test-licence',
  approved_at = clock_timestamp() where id = '43400000-0000-4000-8000-000000000001';
insert into public.risk_assessments (id, patient_id, assessed_at, category, score, case_intake) values
  ('43700000-0000-4000-8000-000000000002', '43100000-0000-4000-8000-000000000003', clock_timestamp(), 'low', 0,
    '{"redFlags":["hypoglycemia"],"fastAnyway":false}');
set local request.jwt.claim.sub = '43100000-0000-4000-8000-000000000003';
select is(public.patient_plan() -> 'approved', 'null'::jsonb, 'the patient cannot review a plan that a red flag put on hold');
select is(public.patient_plan() -> 'reviewHold', 'true'::jsonb, 'the patient learns that the pharmacy is checking');
select throws_ok($$select public.accept_plan_version('43400000-0000-4000-8000-000000000001')$$, '55000',
  'The pharmacy must review a newer red flag first', 'a newer red flag stops acceptance');
delete from public.risk_assessments where id = '43700000-0000-4000-8000-000000000002';
select is(public.patient_plan() -> 'reviewHold', 'false'::jsonb, 'no hold remains without a newer red flag');
select is((public.accept_plan_version('43400000-0000-4000-8000-000000000001')).status::text, 'active', 'the patient can then accept the plan');

-- A revision shares the medicines of the active version and copies the red flags of its case.
set local request.jwt.claim.sub = '43100000-0000-4000-8000-000000000001';
insert into public.plan_versions (id, plan_id, version, fasting) values
  ('43400000-0000-4000-8000-000000000002', '43300000-0000-4000-8000-000000000001', 2,
    '{"kind":"not-advised","risk":"high","label":"not-advised","fastAnyway":null,"signOff":null}');
insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, reason) values
  ('43100000-0000-4000-8000-000000000003', '43400000-0000-4000-8000-000000000002', '43500000-0000-4000-8000-000000000002', 'unscheduled', 'no-rule');
insert into public.risk_assessments (id, patient_id, assessed_at, category, score, case_intake, plan_version_id) values
  ('43700000-0000-4000-8000-000000000003', '43100000-0000-4000-8000-000000000003', now() - interval '1 hour', 'high', 7,
    '{"redFlags":["hypoglycemia"],"fastAnyway":false}', '43400000-0000-4000-8000-000000000002');
select throws_ok($$select public.resolve_console_medicine('43400000-0000-4000-8000-000000000002', '43500000-0000-4000-8000-000000000002',
  '43100000-0000-4000-8000-000000000001', '43700000-0000-4000-8000-000000000003',
  public.console_review_case('43700000-0000-4000-8000-000000000003'),
  '{"id":"metformin","strength":"1 g","frequency":1}', 'patient', 'Changed', '[{"kind":"unscheduled","reason":"no-rule"}]', '[]', null)$$,
  '55000', 'An approved plan uses this medicine record', 'a revision cannot rewrite the medicine of the active plan');
select public.review_draft_red_flags('43400000-0000-4000-8000-000000000002', '43100000-0000-4000-8000-000000000001',
  '43700000-0000-4000-8000-000000000003', public.console_review_case('43700000-0000-4000-8000-000000000003'));
select is(public.console_review_case('43700000-0000-4000-8000-000000000003') #>> '{redFlagReview,pharmacistName}', 'Test pharmacist',
  'a named pharmacist can review the red flags of a revision');
select throws_ok($$select public.review_draft_red_flags('43400000-0000-4000-8000-000000000002', '43100000-0000-4000-8000-000000000001',
  '43700000-0000-4000-8000-000000000003', public.console_review_case('43700000-0000-4000-8000-000000000003'))$$, '55000', null,
  'the review is recorded once');

-- A newer approved version replaces the open draft.
insert into public.plan_versions (id, plan_id, version, fasting, status, approved_by, approving_pharmacy_id, pharmacist_name,
  licence_number, approved_at) values ('43400000-0000-4000-8000-000000000003', '43300000-0000-4000-8000-000000000001', 3,
  '{"kind":"assessed","risk":"low","score":0}', 'approved', '43100000-0000-4000-8000-000000000001',
  '43200000-0000-4000-8000-000000000001', 'Test pharmacist', 'test-licence', clock_timestamp());
select throws_ok($$select public.approve_plan_version('43400000-0000-4000-8000-000000000002', 'Test pharmacist', 'test-licence',
  '43100000-0000-4000-8000-000000000001', '43700000-0000-4000-8000-000000000003',
  public.console_review_case('43700000-0000-4000-8000-000000000003'))$$, '55000', 'A newer plan replaced this draft',
  'an older draft cannot be approved after a newer plan');
select is((select count(*) from jsonb_array_elements(public.console_review_queue() -> 'queue') as entry(item)
  where item ->> 'id' = '43700000-0000-4000-8000-000000000003'), 0::bigint, 'the replaced draft leaves the queue');

select * from finish();
rollback;
