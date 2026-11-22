begin;

select no_plan();

select is(
  (select public from storage.buckets where id = 'box-photos'),
  false,
  'box-photo bucket is private'
);

insert into auth.users (id) values
  ('41000000-0000-4000-8000-000000000001'),
  ('41000000-0000-4000-8000-000000000002'),
  ('41000000-0000-4000-8000-000000000003'),
  ('41000000-0000-4000-8000-000000000004'),
  ('41000000-0000-4000-8000-000000000005');
insert into public.pharmacies (id, name, fake)
values ('45000000-0000-4000-8000-000000000001', 'Test demo pharmacy', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('41000000-0000-4000-8000-000000000001', 'admin', null, 'Test admin', null, false),
  ('41000000-0000-4000-8000-000000000002', 'pharmacist', '45000000-0000-4000-8000-000000000001', 'Test pharmacist', 'test-licence', true),
  ('41000000-0000-4000-8000-000000000003', 'patient', null, 'Test non-demo patient', null, false),
  ('41000000-0000-4000-8000-000000000004', 'patient', null, 'Test demo patient', null, true),
  ('41000000-0000-4000-8000-000000000005', 'caregiver', null, 'Test demo caregiver', null, true);
insert into public.patients (id, pharmacy_id, language, city, fake) values
  ('41000000-0000-4000-8000-000000000003', '45000000-0000-4000-8000-000000000001', 'ar', 'Test city', false),
  ('41000000-0000-4000-8000-000000000004', '45000000-0000-4000-8000-000000000001', 'ar', 'Doha', true);
insert into public.caregiver_links (patient_id, caregiver_id, fake) values
  ('41000000-0000-4000-8000-000000000004', '41000000-0000-4000-8000-000000000005', true);
insert into public.demo_state (pharmacy_id, fake) values ('45000000-0000-4000-8000-000000000001', true);
delete from reflow_private.demo_seed;
insert into reflow_private.demo_seed (pharmacy_id, snapshot, status, fake)
select pharmacy.id, jsonb_build_object(
  'pharmacy', to_jsonb(pharmacy),
  'users', (select jsonb_agg(to_jsonb(account)) from public.app_users as account
    where account.id in (patient.id, link.caregiver_id, '41000000-0000-4000-8000-000000000002')),
  'patient', to_jsonb(patient),
  'caregiverLink', to_jsonb(link),
  'state', to_jsonb(state)
), 'default', true
from public.pharmacies as pharmacy
join public.patients as patient on patient.pharmacy_id = pharmacy.id
join public.caregiver_links as link on link.patient_id = patient.id
join public.demo_state as state on state.pharmacy_id = pharmacy.id
where pharmacy.id = '45000000-0000-4000-8000-000000000001';
insert into public.medicines (id, patient_id, photo_path, keep_photo, missing_reasons)
select id, '41000000-0000-4000-8000-000000000003', path, keep,
  '{"product_id":"test","active_ingredient":"test","strength":"test","form":"test","frequency":"test","match_confidence":"test"}'
from (values
  ('42000000-0000-4000-8000-000000000001'::uuid, 'fixture/delete.jpg', false),
  ('42000000-0000-4000-8000-000000000002'::uuid, 'fixture/keep.jpg', true),
  ('42000000-0000-4000-8000-000000000003'::uuid, 'fixture/outside-plan.jpg', false),
  ('42000000-0000-4000-8000-000000000004'::uuid, 'fixture/shared.jpg', false),
  ('42000000-0000-4000-8000-000000000005'::uuid, 'fixture/shared.jpg', false),
  ('42000000-0000-4000-8000-000000000006'::uuid, '', false),
  ('42000000-0000-4000-8000-000000000007'::uuid, 'fixture/keep.jpg', false)
) as photos(id, path, keep);
insert into public.plans (id, patient_id) values
  ('43000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000003');
insert into public.plan_versions (id, plan_id, version, fasting) values
  ('44000000-0000-4000-8000-000000000001', '43000000-0000-4000-8000-000000000001', 1, '{}');
insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, reason)
select patient_id, '44000000-0000-4000-8000-000000000001', id, 'unscheduled', 'not-confirmed'
from public.medicines
where patient_id = '41000000-0000-4000-8000-000000000003'
  and id <> '42000000-0000-4000-8000-000000000003';

select results_eq(
  $$select public.pending_box_photo_deletions('44000000-0000-4000-8000-000000000001')$$,
  $$values ('{}'::text[])$$,
  'draft has no pending photo deletions'
);

update public.plan_versions set status = 'approved',
  approved_by = '41000000-0000-4000-8000-000000000002', approving_pharmacy_id = '45000000-0000-4000-8000-000000000001',
  pharmacist_name = 'Test pharmacist', licence_number = 'test-licence', approved_at = clock_timestamp()
where id = '44000000-0000-4000-8000-000000000001';

select results_eq(
  $$select public.pending_box_photo_deletions('44000000-0000-4000-8000-000000000001')$$,
  $$values (array['fixture/delete.jpg', 'fixture/shared.jpg'])$$,
  'approval queues each deletable key once and omits blank and kept keys'
);
select is((select photo_path from public.medicines where id = '42000000-0000-4000-8000-000000000001'),
  null, 'the queued photo is detached from the medicine');
select is((select photo_path from public.medicines where id = '42000000-0000-4000-8000-000000000002'),
  'fixture/keep.jpg', 'the kept photo remains attached');
select is((select photo_path from public.medicines where id = '42000000-0000-4000-8000-000000000003'),
  'fixture/outside-plan.jpg', 'a photo outside the approved plan remains attached');
select is((select count(*) from public.medicines where id in (
  '42000000-0000-4000-8000-000000000004', '42000000-0000-4000-8000-000000000005',
  '42000000-0000-4000-8000-000000000006', '42000000-0000-4000-8000-000000000007'
) and photo_path is null), 4::bigint, 'approval detaches unkept references, including shared and blank keys');

set local role authenticated;
set local request.jwt.claim.sub = '41000000-0000-4000-8000-000000000002';
select throws_ok($$select public.reset_demo()$$, '42501', null, 'pharmacist cannot reset the demo');
select throws_ok($$select public.pending_box_photo_deletions('44000000-0000-4000-8000-000000000001')$$,
  '42501', null, 'the photo queue is inaccessible to an authenticated pharmacist');
reset role;

update public.demo_state set clock_offset_ms = 42 where pharmacy_id = '45000000-0000-4000-8000-000000000001';
update public.patients set city = 'Changed demo city' where id = '41000000-0000-4000-8000-000000000004';
delete from public.caregiver_links where patient_id = '41000000-0000-4000-8000-000000000004';
insert into public.patient_consents (patient_id, kind, granted)
select id, 'test-consent', true from public.patients where id = '41000000-0000-4000-8000-000000000004';

set local role authenticated;
set local request.jwt.claim.sub = '41000000-0000-4000-8000-000000000001';
select lives_ok($$select public.reset_demo()$$, 'admin can reset the demo');
select lives_ok($$select public.reset_demo()$$, 'admin can repeat the reset');
reset role;
select is((select city from public.patients where id = '41000000-0000-4000-8000-000000000004'),
  'Doha', 'reset restores the fake patient from the seed');
select is((select fake from public.caregiver_links where patient_id = '41000000-0000-4000-8000-000000000004'
  and caregiver_id = '41000000-0000-4000-8000-000000000005'), true, 'reset restores the fake caregiver link');
select is((select count(*) from public.patient_consents where patient_id = '41000000-0000-4000-8000-000000000004'),
  0::bigint, 'reset clears demo patient records added after seeding');
select is((select clock_offset_ms from public.demo_state where pharmacy_id = '45000000-0000-4000-8000-000000000001'),
  0::bigint, 'reset restores the default clock offset');
select is((select city from public.patients where id = '41000000-0000-4000-8000-000000000003'),
  'Test city', 'reset preserves a non-demo patient assigned to the demo pharmacy');
select is((select photo_path from public.medicines where id = '42000000-0000-4000-8000-000000000002'),
  'fixture/keep.jpg', 'reset preserves the non-demo patient medicine');
select is((select status::text from public.plan_versions where id = '44000000-0000-4000-8000-000000000001'),
  'approved', 'reset preserves the non-demo patient plan');

set local role service_role;
select lives_ok($$select public.complete_box_photo_deletions('44000000-0000-4000-8000-000000000001', array['fixture/delete.jpg', 'fixture/shared.jpg'])$$,
  'a service worker can acknowledge a successful deletion');
select results_eq(
  $$select public.pending_box_photo_deletions('44000000-0000-4000-8000-000000000001')$$,
  $$values ('{}'::text[])$$,
  'completed deletion is no longer queued'
);
reset role;

select * from finish();
rollback;
