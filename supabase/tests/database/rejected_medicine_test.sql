-- A medicine that the patient answered "no" to, followed from the scan to the accepted plan.
begin;
select plan(33);

-- 01 pharmacist, 02 patient, 11 pharmacy, 21 confirmed medicine, 22 rejected medicine, 23 medicine of the earlier plan.
insert into auth.users (id) values
  ('a9000000-0000-4000-8000-000000000001'), ('a9000000-0000-4000-8000-000000000002');
insert into public.pharmacies (id, name, fake) values ('a9000000-0000-4000-8000-000000000011', 'Test pharmacy', true);
insert into public.app_users (id, role, display_name, pharmacy_id, licence_number, fake) values
  ('a9000000-0000-4000-8000-000000000001', 'pharmacist', 'Test pharmacist', 'a9000000-0000-4000-8000-000000000011', 'test-licence', true),
  ('a9000000-0000-4000-8000-000000000002', 'patient', 'Test patient', null, null, true);
insert into public.patients (id, pharmacy_id, language, city, age_years, weight_kg, fake)
values ('a9000000-0000-4000-8000-000000000002', 'a9000000-0000-4000-8000-000000000011', 'en', 'Doha', 62, 70, true);
insert into public.patient_consents (patient_id, kind, granted) values
  ('a9000000-0000-4000-8000-000000000002', 'onboarding-data', true),
  ('a9000000-0000-4000-8000-000000000002', 'box-photo-retention', false);
insert into public.rules (id, version, drug_class, logic, source, status, reason) values
  ('rejected-test-move', '1', 'test', '{"labels":["move"]}', 'Synthetic test rule', 'clinical-draft', 'Test fixture'),
  ('rejected-test-ask', '1', 'test', '{"labels":["prescriber"]}', 'Synthetic test rule', 'clinical-draft', 'Test fixture');

-- The plan that is active before the new request.
insert into public.medicines (id, patient_id, product_id, active_ingredient, strength, form, times_per_day, frequency_source, missing_reasons)
values ('a9000000-0000-4000-8000-000000000023', 'a9000000-0000-4000-8000-000000000002', 'levodopa', 'Levodopa', '100 mg',
  'tablet', 1, 'pharmacist-confirmed', '{"photo":"Test","match_confidence":"Test"}');
insert into public.plans (id, patient_id)
values ('a9000000-0000-4000-8000-000000000031', 'a9000000-0000-4000-8000-000000000002');
insert into public.plan_versions (id, plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name,
  licence_number, approved_at, accepted_at)
values ('a9000000-0000-4000-8000-000000000041', 'a9000000-0000-4000-8000-000000000031', 1, 'active', '{"kind":"advised"}',
  'a9000000-0000-4000-8000-000000000001', 'a9000000-0000-4000-8000-000000000011', 'Test pharmacist', 'test-licence',
  clock_timestamp() - interval '1 day', clock_timestamp() - interval '1 day');
insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit, frequency_source, rule_id, rule_version, labels)
values ('a9000000-0000-4000-8000-000000000002', 'a9000000-0000-4000-8000-000000000041',
  'a9000000-0000-4000-8000-000000000023', 'scheduled', 'iftar', 1, 'prescribed-dose', 'pharmacist-confirmed',
  'rejected-test-move', '1', '{move}');

-- The patient's scan: one medicine answered "yes", one box photo answered "no".
select set_config('reflow.scan', '[
  {"id":"a9000000-0000-4000-8000-000000000021","productId":"bisoprolol","source":"manual","answer":"yes","strength":null,
   "frequency":"once daily","result":"confirmed","timesPerDay":1,"catalogStrength":"5 mg","ingredient":"Bisoprolol","form":"tablet",
   "confidence":null,"photoPath":null},
  {"id":"a9000000-0000-4000-8000-000000000022","productId":"metformin","source":"camera","answer":"no","strength":null,
   "frequency":"twice daily","result":"patient-rejected","timesPerDay":2,"catalogStrength":null,"ingredient":null,"form":null,
   "confidence":0.9,"photoPath":"a9000000-0000-4000-8000-000000000002/a9000000-0000-4000-8000-000000000052.jpg"}
]', true);
set local role service_role;
select public.reserve_scan_photos('a9000000-0000-4000-8000-000000000002',
  array['a9000000-0000-4000-8000-000000000002/a9000000-0000-4000-8000-000000000052.jpg']);
select public.stage_confirmed_patient_scan('a9000000-0000-4000-8000-000000000002',
  'a9000000-0000-4000-8000-000000000061', current_setting('reflow.scan')::jsonb);
reset role;
select is((select array[product_id, active_ingredient, strength, form, missing_reasons ->> 'product_id'] from public.medicines
  where id = 'a9000000-0000-4000-8000-000000000022'), array[null, null, null, null, 'patient-rejected'],
  'the rejected medicine is stored without the suggested product');
select is((select jsonb_agg(jsonb_build_array(product_id, confirmed_at, confirmed_by, reason)) from public.medicine_confirmations
  where medicine_id = 'a9000000-0000-4000-8000-000000000022'), '[[null, null, null, "patient-rejected"]]'::jsonb,
  'the only confirmation record says that the patient rejected it');

set local role service_role;
select public.submit_patient_case('a9000000-0000-4000-8000-000000000002', 'a9000000-0000-4000-8000-000000000011',
  'a9000000-0000-4000-8000-000000000061',
  '{"category":"low","score":0,"redFlags":[],"fastAnyway":false,"answers":{},"factors":[],"conditions":[]}',
  '{"status":"draft","fake":true,"fasting":{"kind":"advised"},"lines":[
    {"medicineId":"a9000000-0000-4000-8000-000000000021","kind":"scheduled","slot":"iftar","dose":{"quantity":1,"unit":"prescribed-dose"},
     "labels":["move"],"rule":{"ruleId":"rejected-test-move","ruleVersion":"1"},"frequencySource":"patient-entered"},
    {"medicineId":"a9000000-0000-4000-8000-000000000022","reason":"not-confirmed"}]}');
reset role;
select is((select selections from reflow_private.patient_case_medicine_details
  where assessment_id = 'a9000000-0000-4000-8000-000000000061'), current_setting('reflow.scan')::jsonb,
  'the case keeps the answers as the patient gave them, with the suggestion');
select is((select case_intake -> 'medicineProductIds' from public.risk_assessments
  where id = 'a9000000-0000-4000-8000-000000000061'), '["bisoprolol"]'::jsonb,
  'the suggestion is not listed as a medicine of the case');
select is((select array[line.kind::text, line.reason, line.slot::text, line.dose_quantity::text] from public.plan_lines as line
  join public.risk_assessments as assessment on assessment.plan_version_id = line.plan_version_id
  where assessment.id = 'a9000000-0000-4000-8000-000000000061' and line.medicine_id = 'a9000000-0000-4000-8000-000000000022'),
  array['unscheduled', 'not-confirmed', null, null], 'the draft has no dose for the rejected medicine');

set local role authenticated;
set local request.jwt.claim.sub = 'a9000000-0000-4000-8000-000000000002';
select is(public.patient_waiting_case() -> 'medicines', '["bisoprolol", null]'::jsonb,
  'the waiting patient does not see the rejected suggestion as a medicine');

set local request.jwt.claim.sub = 'a9000000-0000-4000-8000-000000000001';
select set_config('reflow.case', public.console_review_case('a9000000-0000-4000-8000-000000000061')::text, true);
select is((select array[entry ->> 'productId', entry ->> 'answer', entry ->> 'result']
  from jsonb_array_elements(current_setting('reflow.case')::jsonb -> 'selections') as entry
  where entry ->> 'id' = 'a9000000-0000-4000-8000-000000000022'), array['metformin', 'no', 'patient-rejected'],
  'the console reads the suggestion and the answer "no"');
select is((select array[entry ->> 'product_id', entry #>> '{confirmation,product_id}', entry #>> '{confirmation,reason}']
  from jsonb_array_elements(current_setting('reflow.case')::jsonb -> 'medicines') as entry
  where entry ->> 'id' = 'a9000000-0000-4000-8000-000000000022'), array[null, null, 'patient-rejected'],
  'the console reads a medicine that nobody identified');

reset role;
select set_config('reflow.version', current_setting('reflow.case')::jsonb #>> '{version,id}', true);
select set_config('reflow.line', (select id::text from public.plan_lines
  where plan_version_id = current_setting('reflow.version')::uuid and medicine_id = 'a9000000-0000-4000-8000-000000000022'), true);
select set_config('reflow.confirmed_line', (select id::text from public.plan_lines
  where plan_version_id = current_setting('reflow.version')::uuid and medicine_id = 'a9000000-0000-4000-8000-000000000021'), true);

-- The three console steps below run as the server does: a fresh read of the case, then the write.
create function pg_temp.fresh() returns jsonb language sql as $$
  select public.console_review_case('a9000000-0000-4000-8000-000000000061')
$$;
create function pg_temp.sign_confirmed() returns uuid language sql as $$
  select public.sign_console_plan_lines(current_setting('reflow.version')::uuid,
    array[current_setting('reflow.confirmed_line')::uuid], 'a9000000-0000-4000-8000-000000000001',
    'a9000000-0000-4000-8000-000000000061', pg_temp.fresh(), null, null)
$$;
create function pg_temp.approve() returns uuid language sql as $$
  select public.approve_plan_version(current_setting('reflow.version')::uuid, 'Test pharmacist', 'test-licence',
    'a9000000-0000-4000-8000-000000000001', 'a9000000-0000-4000-8000-000000000061', pg_temp.fresh())
$$;
create function pg_temp.resolve(product jsonb, note text, lines jsonb) returns uuid language sql as $$
  select public.resolve_console_medicine(current_setting('reflow.version')::uuid, 'a9000000-0000-4000-8000-000000000022',
    'a9000000-0000-4000-8000-000000000001', 'a9000000-0000-4000-8000-000000000061', pg_temp.fresh(),
    product, 'prescriber', note, lines, '[]', null)
$$;

-- The pharmacist leaves the rejected medicine as it is.
savepoint left_out;
select pg_temp.sign_confirmed();
select throws_ok('select pg_temp.approve()', '55000', 'Plan version has unresolved lines',
  'a plan cannot be approved while the rejected medicine is unidentified');
select is((select array_agg(id::text || ' ' || status::text order by version) from public.plan_versions
  where plan_id = 'a9000000-0000-4000-8000-000000000031'),
  array['a9000000-0000-4000-8000-000000000041 active', current_setting('reflow.version') || ' draft'],
  'the earlier plan stays active');
create function pg_temp.schedule_unidentified(extra jsonb) returns uuid language sql as $$
  select public.edit_console_plan_line(current_setting('reflow.version')::uuid, current_setting('reflow.line')::uuid,
    '{"kind":"scheduled","slot":"iftar","dose_quantity":1,"dose_unit":"prescribed-dose","frequency_source":"pharmacist-confirmed","sign_off":true}'::jsonb
      || extra, 'a9000000-0000-4000-8000-000000000001', 'a9000000-0000-4000-8000-000000000061', pg_temp.fresh(), null, null, false)
$$;
select throws_ok($$select pg_temp.schedule_unidentified('{}')$$, '23514', null,
  'a medicine without a rule cannot be given a dose');
select pg_temp.schedule_unidentified('{"labels":["move"],"rule_id":"rejected-test-move","rule_version":"1"}');
select throws_ok('select pg_temp.approve()', '55000', 'Plan version has unresolved lines',
  'even a signed dose cannot be approved for a product that nobody confirmed');
rollback to savepoint left_out;

-- The pharmacist identifies the medicine and sends it to the prescriber.
savepoint sent;
select pg_temp.resolve('{"id":"insulin-glargine","ingredient":"Insulin glargine","strength":"100 units/mL","form":"pen","frequency":1}',
  'The prescriber says it is insulin, not metformin.',
  '[{"kind":"waiting-for-prescriber","rule_id":"rejected-test-ask","rule_version":"1","labels":["prescriber"],"reason":"rule-escalates-to-prescriber"}]');
select set_config('reflow.sent_line', (select id::text from public.plan_lines
  where plan_version_id = current_setting('reflow.version')::uuid and medicine_id = 'a9000000-0000-4000-8000-000000000022'), true);
select public.edit_console_plan_line(current_setting('reflow.version')::uuid, current_setting('reflow.sent_line')::uuid,
  '{"note":"Sent to prescriber"}', 'a9000000-0000-4000-8000-000000000001', 'a9000000-0000-4000-8000-000000000061',
  pg_temp.fresh(), null, null, false);
select is((select array[kind::text, slot::text, dose_quantity::text, prescriber_name] from public.plan_lines
  where id = current_setting('reflow.sent_line')::uuid), array['waiting-for-prescriber', null, null, null],
  'the sent medicine waits without a dose');
select is((select array[actor.display_name, edit.note] from public.plan_edits as edit
  join public.app_users as actor on actor.id = edit.pharmacist_id
  where edit.plan_line_id = current_setting('reflow.sent_line')::uuid and edit.note = 'Sent to prescriber'),
  array['Test pharmacist', 'Sent to prescriber'], 'the history names who sent it');
select pg_temp.sign_confirmed();
select throws_ok('select pg_temp.approve()', '55000', 'Plan version has unresolved lines',
  'a plan with a medicine at the prescriber cannot be approved');
set local role authenticated;
set local request.jwt.claim.sub = 'a9000000-0000-4000-8000-000000000002';
select is(public.patient_plan() -> 'approved', 'null'::jsonb, 'the patient is offered no new plan');
select is(public.patient_plan() #>> '{active,id}', 'a9000000-0000-4000-8000-000000000041', 'the patient keeps the earlier plan');
reset role;
rollback to savepoint sent;

-- The pharmacist identifies the medicine as a different product.
set local request.jwt.claim.sub = 'a9000000-0000-4000-8000-000000000001';
select set_config('reflow.product',
  '{"id":"atorvastatin","ingredient":"Atorvastatin","strength":"20 mg","form":"tablet","frequency":1}', true);
select set_config('reflow.lines', '[{"kind":"scheduled","slot":"iftar","dose_quantity":1,"dose_unit":"prescribed-dose",
  "labels":["move"],"rule_id":"rejected-test-move","rule_version":"1","reason":null,"frequency_source":"pharmacist-confirmed"}]', true);
select throws_ok($$select pg_temp.resolve(current_setting('reflow.product')::jsonb, null, current_setting('reflow.lines')::jsonb)$$,
  '22023', 'Explain why this differs from the patient''s answer', 'a rejected medicine needs an explanation');
select throws_ok($$select pg_temp.resolve(current_setting('reflow.product')::jsonb, '   ', current_setting('reflow.lines')::jsonb)$$,
  '22023', 'Explain why this differs from the patient''s answer', 'spaces are not an explanation');
select pg_temp.resolve(current_setting('reflow.product')::jsonb, 'The prescriber says it is atorvastatin.',
  current_setting('reflow.lines')::jsonb);
select is((select array[product_id, strength, times_per_day::text, frequency_source::text, missing_reasons ->> 'product_id']
  from public.medicines where id = 'a9000000-0000-4000-8000-000000000022'),
  array['atorvastatin', '20 mg', '1', 'pharmacist-confirmed', 'patient-rejected'],
  'the medicine holds the pharmacist''s product and still says that the patient rejected the suggestion');
select is((select selections from reflow_private.patient_case_medicine_details
  where assessment_id = 'a9000000-0000-4000-8000-000000000061'), current_setting('reflow.scan')::jsonb,
  'the rejected suggestion stays as evidence');
select is((select jsonb_agg(jsonb_build_array(product_id, confirmed_by, evidence, evidence_note, reason) order by recorded_at, id)
  from public.medicine_confirmations where medicine_id = 'a9000000-0000-4000-8000-000000000022'),
  '[[null, null, null, null, "patient-rejected"],
    ["atorvastatin", "a9000000-0000-4000-8000-000000000001", "prescriber", "The prescriber says it is atorvastatin.", null]]'::jsonb,
  'only the pharmacist confirmed the product, and the patient''s "no" is kept');
select is((select array[actor.display_name, edit.note, edit.previous_value #>> '{medicine_fields,product}',
    edit.new_value #>> '{medicine_fields,product}']
  from public.plan_edits as edit join public.app_users as actor on actor.id = edit.pharmacist_id
  where edit.plan_version_id = current_setting('reflow.version')::uuid and edit.new_value ? 'medicine_fields'),
  array['Test pharmacist', 'The prescriber says it is atorvastatin.', null, 'atorvastatin'],
  'the edit history names the pharmacist and the change from no product');

select pg_temp.sign_confirmed();
select pg_temp.approve();
select is((select array[status::text, pharmacist_name, licence_number] from public.plan_versions
  where id = current_setting('reflow.version')::uuid), array['approved', 'Test pharmacist', 'test-licence'],
  'the pharmacist approves the plan');
select is((select count(*) from public.plan_lines as line join public.medicines as medicine on medicine.id = line.medicine_id
  where line.plan_version_id = current_setting('reflow.version')::uuid and line.kind = 'scheduled'
    and medicine.product_id is distinct from (select confirmation.product_id from public.medicine_confirmations as confirmation
      where confirmation.medicine_id = medicine.id order by confirmation.recorded_at desc, confirmation.id desc limit 1)),
  0::bigint, 'every approved dose is for a confirmed product');
select is((select count(*) from public.plan_lines as line join public.medicines as medicine on medicine.id = line.medicine_id
  where line.plan_version_id = current_setting('reflow.version')::uuid and medicine.product_id = 'metformin'),
  0::bigint, 'no dose is for the rejected suggestion');

set local role authenticated;
set local request.jwt.claim.sub = 'a9000000-0000-4000-8000-000000000002';
select is(public.patient_plan() #>> '{active,id}', 'a9000000-0000-4000-8000-000000000041',
  'the earlier plan stays active before the patient accepts');
select is((select array_agg(line ->> 'productId' order by line ->> 'productId')
  from jsonb_array_elements(public.patient_plan() #> '{approved,lines}') as line), array['atorvastatin', 'bisoprolol'],
  'the patient sees the pharmacist''s products in the approved plan');
select is((select array_agg(medicine ->> 'productId') from jsonb_array_elements(public.patient_current_medicines()) as medicine),
  array['levodopa'], 'the current medicines are still those of the earlier plan');
select is(public.patient_waiting_case(), null::jsonb, 'the request no longer waits');
select public.accept_plan_version(current_setting('reflow.version')::uuid);
select is(public.patient_plan() #>> '{active,id}', current_setting('reflow.version'), 'the accepted plan is active');
select is(public.patient_plan() -> 'approved', 'null'::jsonb, 'no offer remains');
reset role;
select is((select status::text from public.plan_versions where id = 'a9000000-0000-4000-8000-000000000041'), 'ended',
  'the earlier plan ends only at acceptance');

select * from finish();
rollback;
