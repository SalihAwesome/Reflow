begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(13);

insert into auth.users (id) values
  ('28000000-0000-4000-8000-000000000001'), ('28000000-0000-4000-8000-000000000002'), ('28000000-0000-4000-8000-000000000003');
insert into public.pharmacies (id, name, fake) values ('28000000-0000-4000-8000-000000000004', 'U28 fixture', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('28000000-0000-4000-8000-000000000001', 'patient', null, 'First fixture', null, true),
  ('28000000-0000-4000-8000-000000000002', 'patient', null, 'Second fixture', null, true),
  ('28000000-0000-4000-8000-000000000003', 'pharmacist', '28000000-0000-4000-8000-000000000004', 'Test pharmacist', 'fixture', true);
insert into public.patients (id, pharmacy_id, language, city, fake) values
  ('28000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000004', 'en', 'Doha', true),
  ('28000000-0000-4000-8000-000000000002', '28000000-0000-4000-8000-000000000004', 'ar', 'Doha', true);
insert into public.medicines (id, patient_id, product_id, active_ingredient, strength, form, times_per_day, frequency_source, missing_reasons) values
  ('28000000-0000-4000-8000-000000000005', '28000000-0000-4000-8000-000000000001', 'box-a', 'Fixture A', 'fixture', 'fixture', 1, 'pharmacist-confirmed', '{"photo":"fixture","match_confidence":"fixture"}'),
  ('28000000-0000-4000-8000-000000000006', '28000000-0000-4000-8000-000000000002', 'box-b', 'Fixture B', 'fixture', 'fixture', 1, 'pharmacist-confirmed', '{"photo":"fixture","match_confidence":"fixture"}');
insert into public.medicine_confirmations (medicine_id, patient_id, product_id, confirmed_at) values
  ('28000000-0000-4000-8000-000000000005', '28000000-0000-4000-8000-000000000001', 'box-a', now()),
  ('28000000-0000-4000-8000-000000000006', '28000000-0000-4000-8000-000000000002', 'box-b', now());
insert into public.plans (id, patient_id) values ('28000000-0000-4000-8000-000000000007', '28000000-0000-4000-8000-000000000001');
insert into public.plan_versions (id, plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name, licence_number, approved_at, accepted_at) values
  ('28000000-0000-4000-8000-000000000008', '28000000-0000-4000-8000-000000000007', 1, 'active', '{}',
    '28000000-0000-4000-8000-000000000003', '28000000-0000-4000-8000-000000000004', 'Test pharmacist', 'fixture', now(), now()),
  ('28000000-0000-4000-8000-000000000009', '28000000-0000-4000-8000-000000000007', 2, 'approved', '{}',
    '28000000-0000-4000-8000-000000000003', '28000000-0000-4000-8000-000000000004', 'Test pharmacist', 'fixture', now(), null);
insert into public.rules (id, version, drug_class, logic, source, status, reason)
values ('u28-fixture', '1', 'fixture', '{}', 'Test fixture', 'clinical-draft', 'Test fixture');
insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit, labels, rule_id, rule_version, frequency_source)
values ('28000000-0000-4000-8000-000000000010', '28000000-0000-4000-8000-000000000001', '28000000-0000-4000-8000-000000000008',
  '28000000-0000-4000-8000-000000000005', 'scheduled', 'iftar', 1, 'prescribed-dose', '{move}', 'u28-fixture', '1', 'pharmacist-confirmed');

set local role service_role;
select public.provision_tag('28000000-0000-4000-8000-000000000004', 'Fixture tag', repeat('a',64), repeat('b',64), true) as tag_id \gset
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '28000000-0000-4000-8000-000000000001';
select is(public.bind_patient_tag(repeat('b',64), '28000000-0000-4000-8000-000000000006'), false, 'cannot attach own tag to another patient''s medicine');
select is(public.bind_patient_tag(repeat('b',64), '28000000-0000-4000-8000-000000000005'), true, 'patient can claim the tag for their confirmed box');
set local request.jwt.claim.sub = '28000000-0000-4000-8000-000000000002';
select is(public.bind_patient_tag(repeat('b',64), '28000000-0000-4000-8000-000000000006'), false, 'another patient cannot take the bound tag');
reset role;

set local role service_role;
select public.tag_device_snapshot(:'tag_id', repeat('a',64)) ->> 'binding' as binding_id \gset
select is(public.tag_device_snapshot(:'tag_id', repeat('c',64)), null::jsonb, 'wrong token cannot see the device');
select is(public.tag_device_snapshot(:'tag_id', repeat('a',64)) ->> 'version', '28000000-0000-4000-8000-000000000008', 'approval does not change the tag');
select is(public.record_tag_pickup(:'tag_id', repeat('a',64), :'binding_id', '28000000-0000-4000-8000-000000000008',
  '28000000-0000-4000-8000-000000000011', now(), '28000000-0000-4000-8000-000000000010', '28000000-0000-8000-8000-000000000012'), 'stored', 'first pickup is saved');
select is(public.record_tag_pickup(:'tag_id', repeat('a',64), :'binding_id', '28000000-0000-4000-8000-000000000008',
  '28000000-0000-4000-8000-000000000011', now(), '28000000-0000-4000-8000-000000000010', '28000000-0000-8000-8000-000000000012'), 'duplicate', 'an exact retry has no effect');
select is(public.record_tag_pickup(:'tag_id', repeat('a',64), :'binding_id', '28000000-0000-4000-8000-000000000008',
  '28000000-0000-4000-8000-000000000013', now() + interval '1 minute', '28000000-0000-4000-8000-000000000010', '28000000-0000-8000-8000-000000000012'), 'stored', 'another pickup for the same occurrence is recorded');
select is((select count(*) from public.dose_logs where plan_version_id = '28000000-0000-4000-8000-000000000008'), 1::bigint, 'there is one dose log');
select is((select inferred_at from public.dose_logs where dose_id = '28000000-0000-8000-8000-000000000012'), now(), 'the first pickup time survives');
select is(public.record_tag_pickup(:'tag_id', repeat('a',64), :'binding_id', '28000000-0000-4000-8000-000000000008',
  '28000000-0000-4000-8000-000000000014', now(), null, null), 'stored', 'outside the window stores an event');
select is((select type from public.tag_events where id = '28000000-0000-4000-8000-000000000014'), 'wrongBoxPickup', 'outside pickup is a wrong-box event');
reset role;

set local role authenticated;
set local request.jwt.claim.sub = '28000000-0000-4000-8000-000000000001';
select public.accept_plan_version('28000000-0000-4000-8000-000000000009');
reset role;
set local role service_role;
select is(public.tag_device_snapshot(:'tag_id', repeat('a',64)) ->> 'version', '28000000-0000-4000-8000-000000000009', 'acceptance changes the tag');
reset role;
select * from finish();
rollback;
