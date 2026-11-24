begin;
select plan(19);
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
create temporary table invite_token (token text);
grant all on invite_token to authenticated;
set local role authenticated;
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000004';
insert into invite_token select public.create_caregiver_invite();
select matches((select token from invite_token), '^[a-f0-9]{64}$', 'patient receives an opaque invitation');
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000005';
select is(public.accept_caregiver_invite((select token from invite_token)), false, 'another patient cannot redeem a caregiver invitation');
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000003';
select is(public.caregiver_context()->'patients', '[]'::jsonb, 'unlinked caregiver cannot see the plan');
select is(public.accept_caregiver_invite((select token from invite_token)), true, 'caregiver redeems the invitation');
select is(public.accept_caregiver_invite((select token from invite_token)), true, 'same-account retry is idempotent');
select is(public.preview_caregiver_invite((select token from invite_token))->>'patientName', 'Abu Khalid',
  'recipient can verify the inviter before acceptance');
select is(public.caregiver_context() #>> '{patients,0,active,id}', 'd0000000-0000-4000-8000-000000000007', 'invited caregiver sees the accepted plan');
select throws_ok($$select public.accept_plan_version('d0000000-0000-4000-8000-000000000007')$$, '42501', null, 'caregiver cannot accept or change the plan');
select throws_ok($$select public.edit_plan_line('d0000000-0000-4000-8000-000000000007', gen_random_uuid(), '{}')$$, '42501', null, 'caregiver cannot edit plan lines');
reset role;
insert into public.plan_versions (id,plan_id,version,status,fasting,approved_by,approving_pharmacy_id,pharmacist_name,licence_number,approved_at)
values ('25000000-0000-4000-8000-000000000009','d0000000-0000-4000-8000-000000000006',2,'approved','{}',
  'd0000000-0000-4000-8000-000000000002','d0000000-0000-4000-8000-000000000001','Fixture pharmacist','fixture',now());
set local role authenticated;
select is((select count(*) from public.plan_versions where id='25000000-0000-4000-8000-000000000009'),0::bigint,
  'caregiver cannot bypass the accepted-only view through direct table reads');
reset role;
insert into public.alerts (plan_version_id,patient_id,occurred_at,type,level)
values ('d0000000-0000-4000-8000-000000000007','d0000000-0000-4000-8000-000000000004',now(),'sos','red');
select is((select count(*) from reflow_private.monitor_outbox where recipient_id='d0000000-0000-4000-8000-000000000003' and priority=1),1::bigint,'U24 routes SOS immediately to the invited caregiver');
set local role authenticated;
select is(public.monitor_viewer() #>> '{alerts,0,type}','sos','caregiver receives SOS in the app');
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000004';
select is(public.revoke_caregiver('d0000000-0000-4000-8000-000000000003'),true,'patient revokes caregiver access');
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000003';
select is(public.caregiver_context()->'patients','[]'::jsonb,'revocation removes plan access');
select is(public.accept_caregiver_invite((select token from invite_token)),false,'revoked invitation cannot relink the caregiver');
reset role;
update reflow_private.caregiver_invites set created_at = now() - interval '2 days', expires_at = now() - interval '1 day';
set local role authenticated;
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000004';
update invite_token set token = public.create_caregiver_invite();
reset role;
select is((select expires_at - created_at from reflow_private.caregiver_invites), interval '24 hours',
  'invitation lifetime follows the 24-hour default');
reset role;
update reflow_private.caregiver_invites set created_at = now() - interval '2 days', expires_at = now() - interval '1 day';
set local role authenticated;
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000003';
select is(public.accept_caregiver_invite((select token from invite_token)), false, 'expired invitation is rejected');
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000004';
select public.create_caregiver_invite() is not null as replacement_created;
set local request.jwt.claim.sub = 'd0000000-0000-4000-8000-000000000003';
select is(public.accept_caregiver_invite((select token from invite_token)), false, 'replaced invitation is rejected');
select is(public.create_caregiver_invite(), null::text, 'caregivers cannot issue patient invitations');
reset role;
select * from finish();
rollback;
