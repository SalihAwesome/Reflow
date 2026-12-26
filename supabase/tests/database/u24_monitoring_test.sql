begin;
select plan(34);

insert into auth.users (id) values ('d0000000-0000-4000-8000-000000000002'), ('d0000000-0000-4000-8000-000000000003'), ('d0000000-0000-4000-8000-000000000004'), ('d0000000-0000-4000-8000-000000000005');
insert into public.pharmacies (id, name, fake) values ('d0000000-0000-4000-8000-000000000001', 'Monitoring fixture', true);
insert into public.app_users (id, role, display_name, pharmacy_id, licence_number, fake) values
  ('d0000000-0000-4000-8000-000000000002', 'pharmacist', 'Fixture pharmacist', 'd0000000-0000-4000-8000-000000000001', 'fixture', true),
  ('d0000000-0000-4000-8000-000000000003', 'caregiver', 'Fixture caregiver', null, null, true),
  ('d0000000-0000-4000-8000-000000000004', 'patient', 'Abu Khalid', null, null, true),
  ('d0000000-0000-4000-8000-000000000005', 'patient', 'Other patient', null, null, true);
insert into public.patients (id, language, city, pharmacy_id, fake) values
  ('d0000000-0000-4000-8000-000000000004', 'ar', 'Doha', 'd0000000-0000-4000-8000-000000000001', true),
  ('d0000000-0000-4000-8000-000000000005', 'en', 'Doha', null, true);
insert into public.caregiver_links (patient_id, caregiver_id, fake) values ('d0000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000003', true);
insert into public.plans (id, patient_id) values ('d0000000-0000-4000-8000-000000000006', 'd0000000-0000-4000-8000-000000000004');
insert into public.plan_versions
  (id, plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name, licence_number, approved_at, accepted_at)
values ('d0000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000006', 1, 'active', '{}', 'd0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001',
  'Fixture pharmacist', 'fixture', now(), now());
insert into public.risk_assessments (id, patient_id, category, reason, case_intake, plan_version_id)
values ('d0000000-0000-4000-8000-000000000009', 'd0000000-0000-4000-8000-000000000004', 'incomplete', 'Fixture', '{"redFlags":[]}', 'd0000000-0000-4000-8000-000000000007');

insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_secret, language)
select id, 'https://fcm.googleapis.com/fcm/send/u24-' || id, repeat('a', 87), repeat('b', 22), 'ar'
from public.app_users where id in ('d0000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000002');
create temporary table monitor_examples (type text, level public.alert_level);
insert into monitor_examples values
  ('sos','red'),
  ('fall','red'),
  ('seizure','red'),
  ('glucoseOutOfRange','red'),
  ('breakFastOutOfRange','red'),
  ('lowSugarWarning','amber'),
  ('heartRateTooLow','amber'),
  ('wearingOff','amber'),
  ('missedDose','amber'),
  ('breakFastNoReading','amber'),
  ('lateDose','green');
insert into public.alerts (plan_version_id, patient_id, occurred_at, type, level)
select 'd0000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000004', now(), type, reflow_private.monitor_level(type) from monitor_examples;

select is((select count(*) from monitor_examples as example join public.alerts as alert using (type, level)
  where alert.patient_id = 'd0000000-0000-4000-8000-000000000004'), 11::bigint, 'each shared event is assigned its D10 level');
select is((select count(*) from reflow_private.monitor_outbox where recipient_id = 'd0000000-0000-4000-8000-000000000004' and priority = 1),
  11::bigint, 'the patient receives each event immediately');
select is((select count(*) from reflow_private.monitor_outbox where recipient_id = 'd0000000-0000-4000-8000-000000000003' and priority = 1),
  11::bigint, 'the seeded caregiver receives every event immediately');
select is((select count(*) from reflow_private.monitor_outbox as work join public.alerts as alert on alert.id = work.alert_id
  where work.recipient_id = 'd0000000-0000-4000-8000-000000000002' and alert.level <> 'red'),
  0::bigint, 'the pharmacist receives no immediate amber or green alert');
select is((select count(*) from reflow_private.monitor_outbox as work join public.alerts as alert on alert.id = work.alert_id
  where work.recipient_id = 'd0000000-0000-4000-8000-000000000002' and alert.level = 'red'),
  5::bigint, 'all red events reach the pharmacist immediately');
select is((select count(*) from reflow_private.monitor_outbox where recipient_id = 'd0000000-0000-4000-8000-000000000002' and priority = 3
    and available_at = (((now() at time zone 'Asia/Qatar')::date + 1) + time '10:00') at time zone 'Asia/Qatar'),
  1::bigint, 'amber and green aggregate into a single Qatar-day summary due at 10:00 the next day');

create temporary table first_monitor_claim as
select public.monitor_claim('d0000000-0000-4000-8000-000000000010') as jobs;
select ok((select jobs -> 0 ->> 'role' from first_monitor_claim) in ('patient','caregiver'),
  'claim starts with a patient-circle recipient before any pharmacist');
select is((select count(*) from reflow_private.monitor_outbox where attempt_id = 'd0000000-0000-4000-8000-000000000010' and priority > 1), 0::bigint,
  'claims for immediate patient and caregiver delivery take priority');
select is((select jobs -> 0 ->> 'patientName' from first_monitor_claim),
  'Abu Khalid', 'push jobs carry the subject patient name');

select public.monitor_claim('d0000000-0000-4000-8000-000000000010') is not null as remaining_first_attempts_claimed;
select is(jsonb_array_length(public.monitor_claim(gen_random_uuid())), 0,
  'a parallel dispatch cannot notify staff before the initial patient and caregiver attempts');
select public.monitor_finish(work.id, 'd0000000-0000-4000-8000-000000000010', false)
from reflow_private.monitor_outbox as work join public.alerts as alert on alert.id = work.alert_id
where alert.type = 'sos' and work.priority = 1;
select is(public.monitor_claim(gen_random_uuid()) -> 0 ->> 'role', 'pharmacist',
  'failed patient-circle attempts do not block urgent pharmacist delivery');

insert into public.band_events (plan_version_id, occurred_at, type, confidence, features, simulated)
values ('d0000000-0000-4000-8000-000000000007', now(), 'fall', 1, '{}', true);
select ok(exists (select from public.alerts as alert join public.band_events as event using (id)
  where alert.patient_id = 'd0000000-0000-4000-8000-000000000004' and alert.type = 'fall' and alert.monitor_simulated),
  'a synthetic band event appears once with its time and simulation state');
insert into public.dose_logs (plan_version_id, dose_id, occurred_at, status, source, taken_at)
values ('d0000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000011', now() - interval '1 minute', 'taken', 'patient', now() - interval '1 minute');
set local role service_role;
select is(public.monitor_closed_dose('d0000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000012', 'iftar', now()), true,
  'a closed due window with no log creates an event');
select is(public.monitor_closed_dose('d0000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000012', 'iftar', now()), false, 'the next job deduplicates that dose');
select is(public.monitor_closed_dose('d0000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000011', 'iftar', now()), false, 'a dose already logged on time is skipped');
reset role;
select is((select count(*) from public.alerts where monitor_dose_id = 'd0000000-0000-4000-8000-000000000012' and type = 'missedDose' and level = 'amber'),
  1::bigint, 'the due window has exactly one amber missed-dose event');

insert into public.dose_logs (plan_version_id, dose_id, occurred_at, status, source)
values ('d0000000-0000-4000-8000-000000000007', 'd0000000-0000-4000-8000-000000000014',
  now(), 'not-taken', 'patient');
select is(public.monitor_closed_dose('d0000000-0000-4000-8000-000000000007',
  'd0000000-0000-4000-8000-000000000014', 'iftar', now()), true,
  'a not-taken log raises missedDose when the window closes');
select is(public.monitor_closed_dose('d0000000-0000-4000-8000-000000000007',
  'd0000000-0000-4000-8000-000000000014', 'iftar', now()), false,
  'a not-taken missed-dose event is idempotent');

-- Simulate acceptance with one offset and two subsequent forward jumps.
delete from reflow_private.demo_seed;
insert into reflow_private.demo_seed (pharmacy_id, snapshot, status, fake)
values ('d0000000-0000-4000-8000-000000000001', '{}', 'default', true);
insert into public.demo_state (pharmacy_id, clock_offset_ms, fake)
values ('d0000000-0000-4000-8000-000000000001', 60000, true);
update public.plan_versions set approved_at = now() - interval '3 minutes', accepted_at = now() - interval '2 minutes'
where id = 'd0000000-0000-4000-8000-000000000007';
update public.demo_state set clock_offset_ms = 3600000
where pharmacy_id = 'd0000000-0000-4000-8000-000000000001';
update public.demo_state set clock_offset_ms = 7200000
where pharmacy_id = 'd0000000-0000-4000-8000-000000000001';
select is((select monitor_accepted_at from public.plan_versions
  where id = 'd0000000-0000-4000-8000-000000000007'), now() - interval '1 minute',
  'two demo jumps preserve the acceptance moment');
select is(public.monitor_closed_dose('d0000000-0000-4000-8000-000000000007',
  'd0000000-0000-4000-8000-000000000015', 'iftar', now()), true,
  'two forward jumps do not hide a missed dose after acceptance');
update public.demo_state set clock_offset_ms = 0
where pharmacy_id = 'd0000000-0000-4000-8000-000000000001';

set local role authenticated;
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000003';
select ok(jsonb_array_length(public.monitor_viewer()->'alerts') > 0, 'the linked caregiver can open the alert inbox');
select is(public.ack_monitor_alert((select id from public.alerts where type = 'sos' and patient_id = 'd0000000-0000-4000-8000-000000000004')),
  false, 'only the patient acknowledges');
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000004';
select is(public.ack_monitor_alert((select id from public.alerts where type = 'sos' and patient_id = 'd0000000-0000-4000-8000-000000000004')),
  true, 'the patient acknowledges SOS');
select is((select status from public.alerts where type = 'sos' and patient_id = 'd0000000-0000-4000-8000-000000000004'), 'open',
  'acknowledged red stays open');
select is(public.close_monitor_alert((select id from public.alerts where type = 'sos' and patient_id = 'd0000000-0000-4000-8000-000000000004'), 'Fixture'),
  false, 'a patient cannot close the red alert');
select is(public.open_monitor_revision('d0000000-0000-4000-8000-000000000004'), null::uuid, 'a patient cannot create a pharmacist revision');
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000003';
select is((select item->>'patientName' from jsonb_array_elements(public.monitor_viewer()->'alerts') as item where item->>'type' = 'sos'),
  'Abu Khalid', 'the caregiver can identify the linked patient');
select is((select item->>'acknowledged' from jsonb_array_elements(public.monitor_viewer()->'alerts') as item where item->>'type' = 'sos'),
  'true', 'patient acknowledgement leaves the open alert visible to the caregiver');
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000002';
select is(public.close_monitor_alert((select id from public.alerts where type = 'sos' and patient_id = 'd0000000-0000-4000-8000-000000000004'), 'Fixture follow-up'),
  true, 'the pharmacist closes a red alert with a note');
select is((select status from public.alerts where type = 'sos' and patient_id = 'd0000000-0000-4000-8000-000000000004'), 'closed',
  'pharmacist closure is reflected on the board');
select is((public.console_review_case(public.open_monitor_revision('d0000000-0000-4000-8000-000000000004')) #>> '{version,status}'), 'draft',
  'Open plan enters the review flow on a new draft while the accepted version stays active');
select is(public.close_monitor_alert((select id from public.alerts where type = 'seizure' and patient_id = 'd0000000-0000-4000-8000-000000000004'), 'Fixture follow-up'),
  true, 'the pharmacist can close a notice before the patient acknowledges');
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000004';
select is((select item->>'status' from jsonb_array_elements(public.monitor_viewer()->'alerts') as item where item->>'type' = 'seizure'),
  'closed', 'a closed red notice remains visible until the patient acknowledges it');
reset role;
update public.plan_versions set status = 'ended', ended_at = now() + interval '1 second'
where id = 'd0000000-0000-4000-8000-000000000007';
select is(public.monitor_closed_dose('d0000000-0000-4000-8000-000000000007',
  'd0000000-0000-4000-8000-000000000013', 'iftar', now()), true,
  'cron can record a window that closed just before the plan was replaced');

select * from finish();
rollback;
