begin;

select plan(14);

insert into auth.users (id) values
  ('23000000-0000-4000-8000-000000000001'), ('23000000-0000-4000-8000-000000000002'), ('23000000-0000-4000-8000-000000000003');
insert into public.pharmacies (id,name,fake) values ('23000000-0000-4000-8000-000000000004', 'Notification fixture', true);
insert into public.app_users (id,role,display_name,pharmacy_id,licence_number,fake) values
  ('23000000-0000-4000-8000-000000000001', 'patient', 'Fixture patient', null, null, true),
  ('23000000-0000-4000-8000-000000000002', 'patient', 'Other patient', null, null, true),
  ('23000000-0000-4000-8000-000000000003', 'pharmacist', 'Fixture pharmacist', '23000000-0000-4000-8000-000000000004', 'fixture', true);
insert into public.patients (id,language,city,pharmacy_id,fake) values
  ('23000000-0000-4000-8000-000000000001', 'ar', 'Doha', '23000000-0000-4000-8000-000000000004', true),
  ('23000000-0000-4000-8000-000000000002', 'en', 'Doha', '23000000-0000-4000-8000-000000000004', true);
insert into public.plans (id,patient_id) values
  ('23000000-0000-4000-8000-000000000005', '23000000-0000-4000-8000-000000000001');
insert into public.plan_versions (id,plan_id,version,status,fasting,approved_by,approving_pharmacy_id,pharmacist_name,licence_number,approved_at,accepted_at)
values
  ('23000000-0000-4000-8000-000000000006','23000000-0000-4000-8000-000000000005',1,'active','{}',
   '23000000-0000-4000-8000-000000000003','23000000-0000-4000-8000-000000000004','Fixture pharmacist','fixture',now(),now()),
  ('23000000-0000-4000-8000-000000000007','23000000-0000-4000-8000-000000000005',2,'approved','{}',
   '23000000-0000-4000-8000-000000000003','23000000-0000-4000-8000-000000000004','Fixture pharmacist','fixture',now(),null);
insert into public.push_subscriptions(id,user_id,endpoint,p256dh,auth_secret,language) values
  ('23000000-0000-4000-8000-000000000008','23000000-0000-4000-8000-000000000001','https://fcm.googleapis.com/fcm/send/fixture',
   repeat('a',87),repeat('b',22),'ar');
insert into public.dose_logs (plan_version_id,dose_id,occurred_at,status,source,taken_at) values
  ('23000000-0000-4000-8000-000000000006','23000000-0000-4000-8000-000000000010',now(),'taken','patient',now());

set local role authenticated;
set local request.jwt.claim.sub = '23000000-0000-4000-8000-000000000002';
select lives_ok($$select public.record_reflow_notification_shown('23000000-0000-4000-8000-000000000006','23000000-0000-4000-8000-000000000011')$$,
  'a different patient cannot record a notice for someone else');
select is(public.save_reflow_push_subscription('https://fcm.googleapis.com/fcm/send/fixture',repeat('c',87),repeat('d',22),'en'), false,
  'a different patient cannot take over a subscription with just its endpoint');
select ok(not has_function_privilege(current_user, 'public.reflow_push_targets(uuid)', 'execute'),
  'patients cannot request the server push target list');

set local request.jwt.claim.sub = '23000000-0000-4000-8000-000000000001';
select lives_ok($$select public.record_reflow_notification_shown('23000000-0000-4000-8000-000000000006','23000000-0000-4000-8000-000000000009')$$,
  'patient records their displayed dose');
reset role;
set local request.jwt.claim.sub = '';
set local role service_role;
select is((public.reflow_push_targets(null) #>> '{0,plan,version}'), '1', 'cron reads the accepted version only');
select is(public.claim_reflow_push('23000000-0000-4000-8000-000000000006','23000000-0000-4000-8000-000000000008',
  '23000000-0000-4000-8000-000000000009',array['23000000-0000-4000-8000-000000000009'::uuid],
  '23000000-0000-4000-8000-000000000012'), false,'server skips a dose already shown by the app');
select is(public.claim_reflow_push('23000000-0000-4000-8000-000000000006','23000000-0000-4000-8000-000000000008',
  '23000000-0000-4000-8000-000000000010',array['23000000-0000-4000-8000-000000000010'::uuid],
  '23000000-0000-4000-8000-000000000012'), false,'server skips a taken dose');
select is(public.claim_reflow_push('23000000-0000-4000-8000-000000000006','23000000-0000-4000-8000-000000000008',
  'suhoor-taken-only',array['23000000-0000-4000-8000-000000000010'::uuid],
  '23000000-0000-4000-8000-000000000012'), false,'server suppresses warnings when every listed dose is taken');
select is(public.claim_reflow_push('23000000-0000-4000-8000-000000000007','23000000-0000-4000-8000-000000000008',
  'unaccepted',array['23000000-0000-4000-8000-000000000011'::uuid],
  '23000000-0000-4000-8000-000000000012'), false,'server cannot claim a dose from the unaccepted version');
select is(public.claim_reflow_push('23000000-0000-4000-8000-000000000006','23000000-0000-4000-8000-000000000008',
  '23000000-0000-4000-8000-000000000011',array['23000000-0000-4000-8000-000000000011'::uuid],
  '23000000-0000-4000-8000-000000000012'), true,'other patient did not suppress the rightful patient notification');
select is(public.claim_reflow_push('23000000-0000-4000-8000-000000000006','23000000-0000-4000-8000-000000000008',
  '23000000-0000-4000-8000-000000000011',array['23000000-0000-4000-8000-000000000011'::uuid],
  '23000000-0000-4000-8000-000000000013'), false,'only one runner can claim a dose per subscription');
select lives_ok($$select public.finish_reflow_push('23000000-0000-4000-8000-000000000006',
  '23000000-0000-4000-8000-000000000008','23000000-0000-4000-8000-000000000011',
  '23000000-0000-4000-8000-000000000012','sent')$$, 'claim can be marked sent');
select is(public.claim_reflow_push('23000000-0000-4000-8000-000000000006','23000000-0000-4000-8000-000000000008',
  '23000000-0000-4000-8000-000000000011',array['23000000-0000-4000-8000-000000000011'::uuid],
  '23000000-0000-4000-8000-000000000013'), false,'completed push stays deduplicated');
reset role;
select is((select schedule from cron.job where jobname = 'reflow-notifications'), '* * * * *', 'Cron registers the one-minute schedule');

select * from finish();
rollback;
