begin;
select plan(27);

-- A table that blocks a delete must be in demo_rows(), or the nightly reset fails.
select is_empty($$
  select link.conrelid::regclass from pg_constraint as link
  where link.contype = 'f' and link.confdeltype in ('a', 'r')
    and link.confrelid in (select target from reflow_private.demo_rows())
    and link.conrelid not in (select target from reflow_private.demo_rows())
$$, 'the reset knows every table that holds patient rows');

insert into auth.users (id) values
  ('47000000-0000-4000-8000-000000000001'), ('47000000-0000-4000-8000-000000000002'),
  ('47000000-0000-4000-8000-000000000003'), ('47000000-0000-4000-8000-000000000004');
insert into public.pharmacies (id, name, fake) values ('47100000-0000-4000-8000-000000000001', 'Test demo pharmacy', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('47000000-0000-4000-8000-000000000001', 'pharmacist', '47100000-0000-4000-8000-000000000001', 'Test pharmacist', 'test-licence', true),
  ('47000000-0000-4000-8000-000000000002', 'caregiver', null, 'Test caregiver', null, true),
  ('47000000-0000-4000-8000-000000000003', 'patient', null, 'Test demo patient', null, true),
  ('47000000-0000-4000-8000-000000000004', 'patient', null, 'Test sign-up', null, true);
insert into public.rules (id, version, drug_class, logic, source, status, reason)
values ('demo-reset-test', '1', 'test', '{"labels":["move"]}', 'Synthetic test rule', 'clinical-draft', 'Test fixture');

-- Both patients get the same rows. Only the first one belongs to the demo.
create function pg_temp.add_story(owner uuid, tag text) returns void language plpgsql as $$
declare
  medicine uuid := gen_random_uuid(); version uuid := gen_random_uuid(); line uuid := gen_random_uuid();
  plan uuid := gen_random_uuid(); assessment uuid := gen_random_uuid(); alert uuid := gen_random_uuid();
  pharmacist uuid := '47000000-0000-4000-8000-000000000001';
begin
  insert into public.patients (id, pharmacy_id, language, city, sex, age_years, weight_kg, fake)
  values (owner, '47100000-0000-4000-8000-000000000001', 'ar', 'Doha', 'male', 62, 82, true);
  insert into public.patient_consents (patient_id, kind, granted) values (owner, 'onboarding-data', true), (owner, 'box-photo-retention', false);
  insert into public.caregiver_links (caregiver_id, patient_id, fake) values ('47000000-0000-4000-8000-000000000002', owner, true);
  insert into public.medicines (id, patient_id, product_id, active_ingredient, strength, form, times_per_day, frequency_source, photo_path, match_confidence, missing_reasons)
  values (medicine, owner, 'metformin', 'Metformin', '500 mg', 'tablet', 1, 'patient-entered', owner || '/' || tag || '.jpg', 1, '{}');
  insert into public.medicine_confirmations (patient_id, medicine_id, product_id, confirmed_at) values (owner, medicine, 'metformin', now());
  insert into public.plans (id, patient_id) values (plan, owner);
  insert into public.plan_versions (id, plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name, licence_number, approved_at, accepted_at)
  values (version, plan, 1, 'active', '{}', pharmacist, '47100000-0000-4000-8000-000000000001', 'Test pharmacist', 'test-licence', now(), now());
  insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit, labels, rule_id, rule_version, frequency_source)
  values (line, owner, version, medicine, 'scheduled', 'iftar', 1, 'prescribed-dose', '{move}', 'demo-reset-test', '1', 'patient-entered');
  insert into public.plan_edits (plan_version_id, plan_line_id, pharmacist_id, previous_value, new_value) values (version, line, pharmacist, '{}', '{}');
  insert into public.risk_assessments (id, patient_id, category, score, case_intake, plan_version_id)
  values (assessment, owner, 'high', 7, '{"redFlags":[]}', version);
  insert into public.risk_factors (assessment_id, factor_id, points) values (assessment, 'duration', 1);
  insert into reflow_private.patient_case_medicine_details (assessment_id, selections) values (assessment, '[]');
  insert into reflow_private.red_flag_reviews (assessment_id, pharmacist_id, pharmacist_name, licence_number, reviewed_at, red_flags)
  values (assessment, pharmacist, 'Test pharmacist', 'test-licence', now(), '["uncontrolled-epilepsy"]');
  insert into reflow_private.patient_scan_intakes (patient_id, id, selections) values (owner, assessment, '[{}]');
  insert into public.alerts (id, plan_version_id, patient_id, occurred_at, type, level, monitor_slot) values (alert, version, owner, now(), 'missedDose', 'amber', 'iftar');
  insert into public.daily_check_ins (id, patient_id, plan_version_id, occurred_at, symptoms, broke_fast, alert_id) values (gen_random_uuid(), owner, version, now(), '{}', true, alert);
  insert into public.dose_logs (plan_version_id, dose_id, occurred_at, status, source, taken_at, medicine_id)
  values (version, 'dose', now(), 'taken', 'patient', now(), medicine);
  insert into reflow_private.chat_messages (id, patient_id, pharmacist_id, from_patient, body, sent_at)
  values (gen_random_uuid(), owner, pharmacist, true, 'Hello', now());
  insert into reflow_private.chat_reads (patient_id, pharmacist_id, reader_id, read_at) values (owner, pharmacist, owner, now());
  insert into reflow_private.medicine_stock (patient_id, product, strength, units, per_dose, counted_at)
  values (owner, 'metformin', '500 mg', 10, 1, now());
  insert into reflow_private.patient_phones (patient_id, phone) values (owner, '+97450000000');
  insert into public.band_events (plan_version_id, occurred_at, type, confidence, features, simulated) values (version, now(), 'fall', 1, '{}', true);
end;
$$;
select pg_temp.add_story('47000000-0000-4000-8000-000000000003', 'seeded');
select pg_temp.add_story('47000000-0000-4000-8000-000000000004', 'signup');

create function pg_temp.rows_of(owner uuid) returns jsonb language sql as $$
  select reflow_private.save_demo(array[owner]) -> 'tables'
$$;
create temporary table before as select pg_temp.rows_of('47000000-0000-4000-8000-000000000004') as signup,
  reflow_private.save_demo(array['47000000-0000-4000-8000-000000000003']::uuid[]) as demo;
select is((select count(*) from jsonb_object_keys((select demo -> 'tables' from before))), 18::bigint, 'the copy holds every kind of saved row');
select is((select jsonb_path_query_array(demo, '$.rules[*].id') from before), '["demo-reset-test"]'::jsonb, 'the copy holds the rules its plans use');

grant select on before to service_role;
delete from reflow_private.demo_seed;
set local role authenticated;
select throws_ok($$select public.load_demo('{}', '[]', '{}')$$, '42501', null, 'a signed-in user cannot load a demo');
set local role service_role;
select throws_ok($$select public.load_demo('{"fake":true}', '[]', '{"fake":false}')$$, '22023', null, 'the copy must be marked fake');
select lives_ok($$select public.load_demo(
  '{"id":"47100000-0000-4000-8000-000000000001","name":"Test demo pharmacy","fake":true}',
  '[{"id":"47000000-0000-4000-8000-000000000001","role":"pharmacist","pharmacy_id":"47100000-0000-4000-8000-000000000001","display_name":"Test pharmacist","licence_number":"test-licence"},
    {"id":"47000000-0000-4000-8000-000000000002","role":"caregiver","display_name":"Test caregiver"},
    {"id":"47000000-0000-4000-8000-000000000003","role":"patient","display_name":"Test demo patient"}]',
  (select demo from before))$$, 'the server loads the demo over an older one');
reset role;
create temporary table loaded as select pg_temp.rows_of('47000000-0000-4000-8000-000000000003') as demo;

-- Visitors use the demo.
update public.app_users set display_name = 'Changed name' where id = '47000000-0000-4000-8000-000000000003';
update public.patients set age_years = 20, sex = 'female', conditions = '{uncontrolled-epilepsy}' where id = '47000000-0000-4000-8000-000000000003';
update public.demo_state set clock_offset_ms = 42 where pharmacy_id = '47100000-0000-4000-8000-000000000001';
update public.plan_versions set status = 'ended', ended_at = now() from public.plans as plan
where plan.id = plan_versions.plan_id and plan.patient_id = '47000000-0000-4000-8000-000000000003';
insert into public.medicines (id, patient_id, photo_path, missing_reasons) values ('47200000-0000-4000-8000-000000000001',
  '47000000-0000-4000-8000-000000000003', 'visitor/medicine.jpg',
  '{"product_id":"test","active_ingredient":"test","strength":"test","form":"test","frequency":"test","match_confidence":"test"}');
insert into reflow_private.scan_photo_uploads (patient_id, path) values ('47000000-0000-4000-8000-000000000003', 'visitor/upload.jpg');
insert into reflow_private.box_photo_deletions (plan_version_id, photo_path)
select version.id, 'visitor/approved.jpg' from public.plan_versions as version join public.plans as plan on plan.id = version.plan_id
where plan.patient_id = '47000000-0000-4000-8000-000000000003';
insert into reflow_private.caregiver_invites (patient_id, token_hash, created_at, expires_at)
values ('47000000-0000-4000-8000-000000000003', sha256('visitor'), now(), now() + interval '1 day');
insert into public.push_subscriptions (id, user_id, endpoint, p256dh, auth_secret) values
  ('47300000-0000-4000-8000-000000000001', '47000000-0000-4000-8000-000000000003', 'https://push.invalid/demo', 'key', 'secret'),
  ('47300000-0000-4000-8000-000000000002', '47000000-0000-4000-8000-000000000004', 'https://push.invalid/signup', 'key', 'secret');

select is((select count(*) from cron.job where jobname = 'reflow-demo-reset' and schedule = '0 0 * * *'), 1::bigint, 'the reset runs every night');
do $$ begin execute (select command from cron.job where jobname = 'reflow-demo-reset'); end $$;

select is(pg_temp.rows_of('47000000-0000-4000-8000-000000000003') - 'public.medicines', (select demo - 'public.medicines' from loaded),
  'the reset removes what visitors added and restores what they changed');
select is(pg_temp.rows_of('47000000-0000-4000-8000-000000000003') -> 'public.medicines', (select demo -> 'public.medicines' from loaded),
  'the reset restores the medicines');
select is((select display_name from public.app_users where id = '47000000-0000-4000-8000-000000000003'), 'Test demo patient', 'the reset restores the account name');
select is((select clock_offset_ms from public.demo_state where pharmacy_id = '47100000-0000-4000-8000-000000000001'), 0::bigint, 'the reset stops the demo clock');
select is((select count(*) from reflow_private.caregiver_invites where patient_id = '47000000-0000-4000-8000-000000000003'), 0::bigint, 'open invitations are gone');
select is((select array_agg(user_id) from public.push_subscriptions where endpoint like 'https://push.invalid/%'),
  array['47000000-0000-4000-8000-000000000004'::uuid], 'visitors of the demo account stop getting its notifications');
select ok((select public.scan_photos_to_clean('47000000-0000-4000-8000-000000000003', '{}'))
  @> array['visitor/medicine.jpg', 'visitor/upload.jpg', 'visitor/approved.jpg'], 'visitors'' box photos wait for deletion');
select is((select count(*) from reflow_private.box_photo_deletions where photo_path = 'visitor/approved.jpg'), 0::bigint, 'each photo waits in one list');
select is(pg_temp.rows_of('47000000-0000-4000-8000-000000000004'), (select signup - 'public.caregiver_links' from before),
  'a person who signed up at the demo pharmacy keeps their data');
select is((select count(*) from public.caregiver_links where patient_id = '47000000-0000-4000-8000-000000000004'), 0::bigint,
  'the shared caregiver account no longer follows that person');

create function pg_temp.added_rows(owner uuid) returns bigint language sql as $$
  select (select count(*) from reflow_private.chat_messages where patient_id = owner)
    + (select count(*) from reflow_private.chat_reads where patient_id = owner)
    + (select count(*) from reflow_private.medicine_stock where patient_id = owner)
    + (select count(*) from reflow_private.patient_phones where patient_id = owner);
$$;
select is(pg_temp.added_rows('47000000-0000-4000-8000-000000000003'), 0::bigint, 'the reset removes chat, counts and phone of the demo');
select is(pg_temp.added_rows('47000000-0000-4000-8000-000000000004'), 4::bigint, 'and keeps those of a person who signed up');

-- Another pharmacist of the demo pharmacy, with notifications on.
insert into auth.users (id, email) values ('47000000-0000-4000-8000-000000000009', 'other-pharmacist@example.invalid');
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('47000000-0000-4000-8000-000000000009', 'pharmacist', '47100000-0000-4000-8000-000000000001', 'Other pharmacist', 'TEST-9', true);
insert into public.push_subscriptions (id, user_id, endpoint, p256dh, auth_secret) values
  ('47900000-0000-4000-8000-000000000009', '47000000-0000-4000-8000-000000000009', 'https://push.invalid/other', repeat('a', 87), repeat('a', 22));
select reflow_private.restore_demo();
select is((select count(*) from reflow_private.monitor_outbox where recipient_id = '47000000-0000-4000-8000-000000000009'), 0::bigint,
  'the restored alert notifies nobody');
insert into public.alerts select (jsonb_populate_record(alert, jsonb_build_object('id', gen_random_uuid(), 'occurred_at', alert.occurred_at + interval '1 minute'))).*
  from public.alerts as alert where patient_id = '47000000-0000-4000-8000-000000000003' and type = 'missedDose' limit 1;
select is((select count(*) from reflow_private.monitor_outbox where recipient_id = '47000000-0000-4000-8000-000000000009'), 1::bigint,
  'a new alert after the reset still notifies the pharmacist');
select reflow_private.restore_demo();

-- Ten days later the copy looks as recent as on the first night.
create temporary table first_alert as select occurred_at from public.alerts where patient_id = '47000000-0000-4000-8000-000000000003' and type = 'missedDose';
update reflow_private.demo_seed set snapshot = jsonb_set(snapshot, '{savedAt}', to_jsonb((snapshot ->> 'savedAt')::timestamptz - interval '10 days'));
select reflow_private.restore_demo();
select is((select occurred_at from public.alerts where patient_id = '47000000-0000-4000-8000-000000000003' and type = 'missedDose'),
  (select occurred_at + interval '10 days' from first_alert), 'saved times move by whole days');
update reflow_private.demo_seed set snapshot = jsonb_set(snapshot, '{savedAt}', to_jsonb((snapshot ->> 'savedAt')::timestamptz + interval '10 days'));
select reflow_private.restore_demo();

-- The reset stops before it can touch another patient's rows.
savepoint linked;
update public.risk_assessments set plan_version_id = (select version.id from public.plan_versions as version
    join public.plans as plan on plan.id = version.plan_id where plan.patient_id = '47000000-0000-4000-8000-000000000003' limit 1)
  where patient_id = '47000000-0000-4000-8000-000000000004';
select throws_ok($$select reflow_private.restore_demo()$$, '55000', 'Another patient has records that point at demo rows', 'an assessment of another patient stops the reset');
rollback to linked;
update public.daily_check_ins set alert_id = (select id from public.alerts where patient_id = '47000000-0000-4000-8000-000000000003'
    and id not in (select alert_id from public.daily_check_ins where alert_id is not null) limit 1)
  where patient_id = '47000000-0000-4000-8000-000000000004';
select throws_ok($$select reflow_private.restore_demo()$$, '55000', 'Another patient has records that point at demo rows', 'a check-in of another patient stops the reset');
rollback to linked;
update reflow_private.demo_seed set snapshot = jsonb_set(snapshot, '{tables,public.patient_consents}', (snapshot #> '{tables,public.patient_consents}')
  || jsonb_build_array((snapshot #> '{tables,public.patient_consents,0}')
    || jsonb_build_object('id', gen_random_uuid(), 'patient_id', '47000000-0000-4000-8000-000000000004')));
select throws_ok($$select reflow_private.restore_demo()$$, '55000', 'The demo holds rows of another account', 'a saved copy cannot add rows to another account');
rollback to linked;

delete from reflow_private.demo_seed;
select lives_ok($$do 'begin execute (select command from cron.job where jobname = ''reflow-demo-reset''); end'$$, 'a database without the demo skips the nightly reset');
select throws_ok($$select reflow_private.restore_demo()$$, '55000', null, 'a manual reset without a demo says so');

select * from finish();
rollback;
