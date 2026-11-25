begin;
select plan(10);

insert into auth.users (id) values
  ('35000000-0000-4000-8000-000000000001'),
  ('35000000-0000-4000-8000-000000000002'),
  ('35000000-0000-4000-8000-000000000003');

insert into public.pharmacies (id, name, fake)
values ('35000000-0000-4000-8000-000000000004', 'Band test pharmacy', true);

insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('35000000-0000-4000-8000-000000000001', 'patient', null, 'Band demo patient', null, true),
  ('35000000-0000-4000-8000-000000000002', 'patient', null, 'Band isolation fixture', null, true),
  ('35000000-0000-4000-8000-000000000003', 'pharmacist', '35000000-0000-4000-8000-000000000004', 'Band test pharmacist', 'fixture', true);

insert into public.patients (id, pharmacy_id, language, city, fake) values
  ('35000000-0000-4000-8000-000000000001', '35000000-0000-4000-8000-000000000004', 'en', 'Doha', true),
  ('35000000-0000-4000-8000-000000000002', '35000000-0000-4000-8000-000000000004', 'en', 'Doha', false);

insert into public.plans (id, patient_id) values
  ('35000000-0000-4000-8000-000000000005', '35000000-0000-4000-8000-000000000001'),
  ('35000000-0000-4000-8000-000000000008', '35000000-0000-4000-8000-000000000002');

insert into public.plan_versions (
  id, plan_id, version, status, fasting, approved_by, approving_pharmacy_id,
  pharmacist_name, licence_number, approved_at, accepted_at
)
select version.id, version.plan_id, 1, 'active', '{}',
  '35000000-0000-4000-8000-000000000003', '35000000-0000-4000-8000-000000000004',
  'Band test pharmacist', 'fixture', now(), now()
from (values
  ('35000000-0000-4000-8000-000000000006'::uuid, '35000000-0000-4000-8000-000000000005'::uuid),
  ('35000000-0000-4000-8000-000000000009'::uuid, '35000000-0000-4000-8000-000000000008'::uuid)
) as version(id, plan_id);

create function pg_temp.band_test_summary(i integer) returns jsonb language sql as $$
  select jsonb_build_object(
    'wire', '0101' || lpad(to_hex(i), 34, '0'),
    'kind', 'summary', 'simulated', true,
    'timeMs', extract(epoch from '2030-01-01 00:00:00Z'::timestamptz) * 1000 + i * 60000,
    'tremorShareBps', 250, 'tremorMinutes', 0, 'heartRateBpm', 72,
    'skinConductanceResponses', 1, 'activity', 2, 'batteryPercent', 95
  );
$$;

set local role authenticated;
set local request.jwt.claim.sub = '35000000-0000-4000-8000-000000000001';

select is((select count(distinct public.relay_band_packet(
  '35000000-0000-4000-8000-000000000006', 'sim:rest', pg_temp.band_test_summary(i)
)) from generate_series(1,5) as i), 5::bigint, 'five simulated minutes receive five distinct IDs');

select is((select count(*) from public.band_summaries), 5::bigint, 'five summaries are stored in Supabase');

select is((select count(distinct public.relay_band_packet(
  '35000000-0000-4000-8000-000000000006', 'sim:rest', pg_temp.band_test_summary(i)
)) from generate_series(1,5) as i), 5::bigint, 'reconnect resends return the same five IDs');
select is((select count(*) from public.band_summaries), 5::bigint, 'resends do not insert duplicates');

select is(jsonb_array_length(public.band_screen_state('2030-01-01') -> 'summaries'), 5,
  'the daily read returns the five stored summaries');

select lives_ok($query$
  select public.relay_band_packet('35000000-0000-4000-8000-000000000006', 'sim:rest',
    pg_temp.band_test_summary(5) || '{"wire":"02010000000000000000000000000000000001","kind":"event",
      "type":"lowSugarWarning","confidenceBps":9000}'::jsonb)
$query$, 'a warning can be relayed');

select lives_ok($query$
  select public.acknowledge_band_event((select id from public.band_events where type = 'lowSugarWarning'))
$query$, 'the patient can acknowledge the warning');

select is(jsonb_array_length(public.band_screen_state('2030-01-01') -> 'events'), 0,
  'acknowledging the warning removes it from the patient alert list');

set local request.jwt.claim.sub = '35000000-0000-4000-8000-000000000002';

select throws_ok($query$
  select public.relay_band_packet('35000000-0000-4000-8000-000000000006', 'sim:rest', pg_temp.band_test_summary(6))
$query$, '42501', 'Band packet is unavailable to this account', 'a second patient cannot relay to another patient’s plan');
select throws_ok($query$
  select public.relay_band_packet('35000000-0000-4000-8000-000000000009', 'sim:rest', pg_temp.band_test_summary(6))
$query$, '42501', 'Band packet is unavailable to this account', 'a non-demo patient cannot send simulated data');

select * from finish();
rollback;
