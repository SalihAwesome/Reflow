begin;

select plan(7);

insert into auth.users (id) values
  ('38000000-0000-4000-8000-000000000001'), ('38000000-0000-4000-8000-000000000002'), ('38000000-0000-4000-8000-000000000003');
insert into public.pharmacies (id, name, fake) values
  ('38000000-0000-4000-8000-000000000004', 'Timing fixture', true);
insert into public.app_users (id, role, display_name, pharmacy_id, licence_number, fake) values
  ('38000000-0000-4000-8000-000000000001', 'patient', 'Fixture patient', null, null, true),
  ('38000000-0000-4000-8000-000000000002', 'patient', 'Other patient', null, null, true),
  ('38000000-0000-4000-8000-000000000003', 'pharmacist', 'Fixture pharmacist', '38000000-0000-4000-8000-000000000004', 'fixture', true);
insert into public.patients (id, language, city, pharmacy_id, fake) values
  ('38000000-0000-4000-8000-000000000001', 'en', 'Doha', '38000000-0000-4000-8000-000000000004', true),
  ('38000000-0000-4000-8000-000000000002', 'en', 'Doha', '38000000-0000-4000-8000-000000000004', true);
insert into public.plans (id, patient_id) values
  ('38000000-0000-4000-8000-000000000005', '38000000-0000-4000-8000-000000000001');
insert into public.plan_versions (id, plan_id, version, status, fasting, approved_by, approving_pharmacy_id,
  pharmacist_name, licence_number, approved_at, accepted_at) values
  ('38000000-0000-4000-8000-000000000006', '38000000-0000-4000-8000-000000000005', 1, 'active', '{}',
   '38000000-0000-4000-8000-000000000003', '38000000-0000-4000-8000-000000000004', 'Fixture pharmacist', 'fixture', now(), now()),
  ('38000000-0000-4000-8000-000000000007', '38000000-0000-4000-8000-000000000005', 2, 'approved', '{}',
   '38000000-0000-4000-8000-000000000003', '38000000-0000-4000-8000-000000000004', 'Fixture pharmacist', 'fixture', now(), null);

set local role authenticated;
set local request.jwt.claim.sub = '38000000-0000-4000-8000-000000000002';
select throws_ok($$select public.record_reflow_notification_firing(
  '38000000-0000-4000-8000-000000000006', '38000000-0000-4000-8000-000000000010',
  '38000000-0000-4000-8000-000000000011', 1795510800025)$$, '42501', 'Notification firing is unavailable for this plan',
  'another patient cannot log a notification firing');
set local request.jwt.claim.sub = '38000000-0000-4000-8000-000000000001';
select throws_ok($$select public.record_reflow_notification_firing(
  '38000000-0000-4000-8000-000000000007', '38000000-0000-4000-8000-000000000010',
  '38000000-0000-4000-8000-000000000011', 1795510800025)$$, '42501', 'Notification firing is unavailable for this plan',
  'an unaccepted version cannot log a notification firing');
select lives_ok($$select public.record_reflow_notification_firing(
  '38000000-0000-4000-8000-000000000006', '38000000-0000-4000-8000-000000000010',
  '38000000-0000-4000-8000-000000000011', 1795510800025)$$, 'the owner can log the firing');
select public.record_reflow_notification_firing(
  '38000000-0000-4000-8000-000000000006', '38000000-0000-4000-8000-000000000010',
  '38000000-0000-4000-8000-000000000011', 1795510800080);
select public.record_reflow_notification_firing(
  '38000000-0000-4000-8000-000000000006', '38000000-0000-4000-8000-000000000010',
  '38000000-0000-4000-8000-000000000012', 1795510800025);
select public.relay_band_packet('38000000-0000-4000-8000-000000000006', 'sim:rest',
  jsonb_build_object('wire', '0201b78ec80ca2010a10270000000000000000', 'kind', 'event', 'type', 'doseFired',
    'timeMs', 1795510800055, 'simulated', true, 'confidenceBps', 10000,
    'tremorShareBps', 0, 'heartRateBpm', 0, 'skinConductanceResponses', 0, 'activity', 0));
reset role;

select is((select count(*) from reflow_private.notification_firings), 2::bigint,
  'retries deduplicate while a new demo run keeps its own log');
select is((select fired_at_ms from reflow_private.notification_firings
  where id = '38000000-0000-4000-8000-000000000011'), 1795510800025::bigint,
  'the original corrected firing time survives retries');
select is((select count(*) from reflow_private.notification_shown
  where version_id = '38000000-0000-4000-8000-000000000006'), 1::bigint,
  'the local firing also keeps server push suppressed');
select is((select (extract(epoch from band.occurred_at) * 1000)::bigint - phone.fired_at_ms
  from public.band_events as band
  join reflow_private.notification_firings as phone on phone.version_id = band.plan_version_id
  where band.type = 'doseFired' and phone.id = '38000000-0000-4000-8000-000000000011'),
  30::bigint, 'Supabase preserves the corrected spread through both upload paths');

select * from finish();
rollback;
