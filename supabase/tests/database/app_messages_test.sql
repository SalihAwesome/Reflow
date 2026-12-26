begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(47);

-- 01 patient, 02 caregiver, 03 removed caregiver, 04 pharmacist, 05 pharmacist of another pharmacy,
-- 06 demo patient, 07 demo pharmacist, 08 demo caregiver, 09 real patient without alerts
insert into auth.users (id, email) select ('61000000-0000-4000-8000-00000000000' || n)::uuid, 'notice-' || n || '@reflow.test'
from generate_series(1, 9) as n;
insert into public.pharmacies (id, name, fake) values
  ('61000000-0000-4000-8000-000000000010', 'Notice fixture', true), ('61000000-0000-4000-8000-000000000011', 'Other pharmacy', true);
create function pg_temp.id(n integer) returns uuid language sql as $$
  select ('61000000-0000-4000-8000-00000000000' || n)::uuid;
$$;
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake)
select pg_temp.id(n), role::public.app_role, case when role = 'pharmacist' then ('61000000-0000-4000-8000-0000000000' || pharmacy)::uuid end,
  name, case when role = 'pharmacist' then 'fixture' end, true
from (values (1, 'patient', null, 'Real patient'), (2, 'caregiver', null, 'Caregiver'), (3, 'caregiver', null, 'Removed caregiver'),
  (4, 'pharmacist', '10', 'Pharmacist'), (5, 'pharmacist', '11', 'Elsewhere'), (6, 'patient', null, 'Demo patient'),
  (7, 'pharmacist', '10', 'Demo pharmacist'), (8, 'caregiver', null, 'Demo caregiver'), (9, 'patient', null, 'Quiet patient'))
  as person (n, role, pharmacy, name);
insert into public.patients (id, pharmacy_id, language, city, fake)
select pg_temp.id(n), '61000000-0000-4000-8000-000000000010', 'en', 'Doha', true from unnest(array[1, 6, 9]) as n;
insert into reflow_private.demo_seed (pharmacy_id, snapshot, status, fake) values ('61000000-0000-4000-8000-000000000010',
  '{"accounts": [{"id": "61000000-0000-4000-8000-000000000006"}, {"id": "61000000-0000-4000-8000-000000000007"},
    {"id": "61000000-0000-4000-8000-000000000008"}]}', 'default', true)
on conflict (singleton) do update set pharmacy_id = excluded.pharmacy_id, snapshot = excluded.snapshot;
insert into public.caregiver_links (patient_id, caregiver_id, revoked_at, fake) values
  (pg_temp.id(1), pg_temp.id(2), null, true), (pg_temp.id(1), pg_temp.id(3), now(), true), (pg_temp.id(1), pg_temp.id(8), null, true);
insert into public.plans (id, patient_id) values
  ('61000000-0000-4000-8000-000000000021', pg_temp.id(1)), ('61000000-0000-4000-8000-000000000026', pg_temp.id(6));
insert into public.plan_versions (id, plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name, licence_number, approved_at, accepted_at)
select ('61000000-0000-4000-8000-0000000000' || n)::uuid, ('61000000-0000-4000-8000-0000000000' || plan)::uuid, 1, 'active', '{}',
  pg_temp.id(4), '61000000-0000-4000-8000-000000000010', 'Fixture', 'fixture', now(), now()
from (values ('31', '21'), ('36', '26')) as version (n, plan);

create function pg_temp.alert(patient integer, event text, state public.alert_level) returns void language sql as $$
  insert into public.alerts (plan_version_id, patient_id, occurred_at, type, level)
  values (('61000000-0000-4000-8000-0000000000' || case patient when 1 then '31' else '36' end)::uuid, pg_temp.id(patient), now(), event, state);
$$;
create function pg_temp.act(n integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.id(n)::text, true);
$$;
create function pg_temp.told(event text) returns text language sql as $$
  select string_agg(right(notice.account_id::text, 1), ',' order by notice.account_id)
  from reflow_private.notices as notice join public.alerts as alert on alert.id = notice.alert_id where alert.type = event;
$$;
create function pg_temp.summaries() returns text language sql as $$
  select string_agg(right(account_id::text, 1), ',' order by account_id) from reflow_private.notices where kind = 'summary';
$$;

set local role authenticated;
select pg_temp.act(1);
select is(public.register_app_device('phone-1', 'en'), true, 'a patient registers a phone');
select is(public.register_app_device('phone-x', 'fr'), false, 'an unknown language is refused');
select is(public.register_app_device('', 'en'), false, 'an empty address is refused');
select pg_temp.act(2);
select public.register_app_device('phone-2', 'ar');
select public.register_app_device('shared', 'en');
select pg_temp.act(3);
select public.register_app_device('phone-3', 'en');
select pg_temp.act(4);
select public.register_app_device('phone-4', 'en');
select public.remove_app_device('phone-2');
select pg_temp.act(5);
select public.register_app_device('phone-5', 'en');
select pg_temp.act(6);
select public.register_app_device('phone-6', 'en');
select pg_temp.act(7);
select public.register_app_device('phone-7', 'en');
select pg_temp.act(8);
select public.register_app_device('phone-8', 'en');
reset role;
select is((select count(*) from reflow_private.app_devices), 9::bigint, 'nobody removes the phone of another account');

select pg_temp.alert(1, 'sos', 'red');
select is(pg_temp.told('sos'), '1,2,2,4',
  'a red alert reaches the patient, the caregiver and the pharmacist, not a removed, demo or other account');
select pg_temp.alert(6, 'fall', 'red');
select is(pg_temp.told('fall'), '6,7', 'a demo patient is told only to demo accounts, not to the real pharmacist');
select pg_temp.alert(1, 'missedDose', 'amber');
select pg_temp.alert(1, 'lateDose', 'green');
select is(pg_temp.summaries(), '2,2,4', 'amber and green make one summary a device and day, and none for the patient');
select is((select distinct available_at from reflow_private.notices where kind = 'summary'),
  (((now() at time zone 'Asia/Qatar')::date + 1) + time '10:00') at time zone 'Asia/Qatar', 'the summary waits for 10:00 Doha');

select is(reflow_private.summary_day_at('2027-03-02 06:59:59+00'), null, 'no summary one second before 10:00 Doha');
select is(reflow_private.summary_day_at('2027-03-02 07:00:00+00'), '2027-03-01'::date, 'at 10:00 it covers the Doha day before');
select is(reflow_private.summary_day_at('2027-03-02 21:30:00+00'), null, 'after Doha midnight it waits again');

create temporary table tomorrow as
select reflow_private.summary_due((now() at time zone 'Asia/Qatar')::date) as at;
grant select on tomorrow to public;
select is(reflow_private.notices_of(pg_temp.id(4), (select at from tomorrow)) -> 'summary',
  jsonb_build_object('day', (now() at time zone 'Asia/Qatar')::date, 'amber', 1, 'green', 1), 'the pharmacist reads the counts');
insert into reflow_private.monitor_close_notes (alert_id, note) select id, 'sent-late' from public.alerts where patient_id = pg_temp.id(1) and level = 'amber';
update public.alerts set status = 'closed', closed_at = now(), closed_by = patient_id where patient_id = pg_temp.id(1) and level = 'amber';
select is(reflow_private.notices_of(pg_temp.id(4), (select at from tomorrow)) #>> '{summary,amber}', '0', 'a dose that was only sent late is not in the summary');
select is(reflow_private.notices_of(pg_temp.id(1), (select at from tomorrow)) -> 'summary', 'null'::jsonb, 'a patient has no summary');
select is(reflow_private.notices_of(pg_temp.id(7), (select at from tomorrow)) -> 'summary', 'null'::jsonb,
  'the demo pharmacist counts no real patient');
select is(reflow_private.notices_of(pg_temp.id(4), (select at + interval '1 day' from tomorrow)) -> 'summary', 'null'::jsonb,
  'an empty day has no summary');

create function pg_temp.seen() returns text language sql security definer as $$
  select string_agg(distinct entry ->> 'type', ',') from jsonb_array_elements(public.my_notices() -> 'alerts') as entry;
$$;
set local role authenticated;
select pg_temp.act(4);
select is(pg_temp.seen(), 'sos', 'the pharmacist sees the open red alerts of the pharmacy, without the demo');
select is(public.my_notices() #>> '{alerts,0,patientName}', 'Real patient', 'staff see whose alert it is');
select pg_temp.act(5);
select is(pg_temp.seen(), null, 'a pharmacist of another pharmacy sees nothing');
select pg_temp.act(7);
select is(pg_temp.seen(), 'fall', 'the demo pharmacist sees only demo patients');
select pg_temp.act(2);
select is(pg_temp.seen(), 'sos', 'the caregiver sees the alerts of the linked patient');
select pg_temp.act(3);
select is(pg_temp.seen(), null, 'a removed caregiver sees nothing');
select pg_temp.act(8);
select is(pg_temp.seen(), null, 'a demo caregiver sees nothing about a real person');
select pg_temp.act(1);
select is(public.my_notices() #>> '{alerts,0,patientName}', null, 'the patient reads no name');
select is(public.my_notices() ->> 'unreadChats', '0', 'nobody has unread messages without a chat');
select throws_ok($$ select public.claim_notices(gen_random_uuid()) $$, '42501', null, 'only the server claims notices');
reset role;

select is(jsonb_array_length(public.claim_notices(gen_random_uuid(), array['browser'])), 0,
  'phones are not claimed when only browsers can be reached');
create temporary table first_claim as select public.claim_notices('61000000-0000-4000-8000-0000000000a1') as jobs;
select is((select jsonb_array_length(jobs) from first_claim), 6, 'the red alerts are claimed and the summaries wait');
select is(jsonb_array_length(public.claim_notices(gen_random_uuid())), 0, 'a leased notice is not claimed twice');
create function pg_temp.job(device text) returns uuid language sql as $$
  select id from reflow_private.notices where address = device and attempt_id = '61000000-0000-4000-8000-0000000000a1';
$$;
select public.finish_notice(pg_temp.job('phone-4'), gen_random_uuid(), 'sent');
select is((select count(*) from reflow_private.notices where sent_at is not null), 0::bigint, 'another attempt cannot finish a notice');
select public.finish_notice(pg_temp.job('phone-4'), '61000000-0000-4000-8000-0000000000a1', 'sent');
select public.finish_notice(pg_temp.job('phone-1'), '61000000-0000-4000-8000-0000000000a1', 'retry');
select public.finish_notice(pg_temp.job('phone-7'), '61000000-0000-4000-8000-0000000000a1', 'gone');
select is((select count(*) from reflow_private.notices where address = 'phone-4' and sent_at is not null), 1::bigint, 'a sent notice is kept as sent');
select is((select lease_until from reflow_private.notices where address = 'phone-1'), now() + interval '1 minute', 'a failed notice waits a minute');
select is((select count(*) from reflow_private.app_devices where address = 'phone-7'), 0::bigint, 'an uninstalled app loses its device');

-- A message that arrives while the one before it is sent, and the send fails.
select reflow_private.notify_chat(pg_temp.id(5));
update reflow_private.notices set attempt_id = '61000000-0000-4000-8000-0000000000a2' where kind = 'chat';
select reflow_private.notify_chat(pg_temp.id(5));
select lives_ok($$ select public.finish_notice((select id from reflow_private.notices where attempt_id = '61000000-0000-4000-8000-0000000000a2'),
  '61000000-0000-4000-8000-0000000000a2', 'retry') $$, 'a retry does not collide with a newer chat notice');

-- Nothing could send this one for two hours.
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth_secret, language)
values (pg_temp.id(9), 'https://fcm.googleapis.com/fcm/send/quiet', repeat('a', 87), repeat('b', 22), 'en');
insert into reflow_private.app_devices (address, account_id, language) values ('phone-9', pg_temp.id(9), 'en');
select reflow_private.notify_chat(pg_temp.id(9));
update reflow_private.notices set available_at = now() - interval '2 hours' where account_id = pg_temp.id(9);
select reflow_private.notify_chat(pg_temp.id(9));
select is((select count(*) from reflow_private.notices where account_id = pg_temp.id(9)), 2::bigint,
  'a later message keeps one notice for the phone and one for the browser');
select is((select count(*) from jsonb_array_elements(public.claim_notices(gen_random_uuid())) as job
  where job ->> 'account' = pg_temp.id(9)::text), 2::bigint, 'and both are sent again');
delete from reflow_private.notices where account_id = pg_temp.id(9);

-- The caregiver is removed and the alert is closed while their notices wait.
update reflow_private.notices set lease_until = null where sent_at is null;
update public.caregiver_links set revoked_at = now() where caregiver_id = pg_temp.id(2);
update public.alerts set status = 'closed', closed_at = now(), closed_by = pg_temp.id(4) where type = 'fall';
create temporary table second_claim as select public.claim_notices(gen_random_uuid()) as jobs;
select is((select string_agg(right(job ->> 'account', 1) || ':' || (job ->> 'kind'), ',' order by job ->> 'account', job ->> 'kind')
  from second_claim, jsonb_array_elements(jobs) as job), '1:alert,5:chat,5:chat', 'a claim checks again who may still see what');

update reflow_private.notices set lease_until = null, available_at = now() - interval '61 minutes' where kind <> 'summary' and sent_at is null;
select is(jsonb_array_length(public.claim_notices(gen_random_uuid())), 0, 'alerts and chat stop after one hour');
update public.caregiver_links set revoked_at = null where caregiver_id = pg_temp.id(2);
select pg_temp.alert(1, 'wearingOff', 'amber');
update reflow_private.notices set available_at = now() - interval '11 hours' where kind = 'summary';
select is(jsonb_array_length(public.claim_notices(gen_random_uuid())), 3, 'a summary is still sent after eleven hours');
update reflow_private.notices set lease_until = null, available_at = now() - interval '13 hours' where kind = 'summary';
select is(jsonb_array_length(public.claim_notices(gen_random_uuid())), 0, 'a summary stops after twelve hours');
update reflow_private.notices set available_at = now() - interval '8 days', sent_at = case when sent_at is not null then now() - interval '8 days' end;
select public.claim_notices(gen_random_uuid());
select is((select count(*) from reflow_private.notices), 0::bigint, 'sent and expired rows go after a week');

set local role authenticated;
select pg_temp.act(2);
select public.register_app_device('phone-6', 'en');
reset role;
select is((select account_id from reflow_private.app_devices where address = 'phone-6'), pg_temp.id(2), 'a phone moves to who registered it last');

select set_config('reflow.restoring_demo', 'on', true);
select pg_temp.alert(1, 'seizure', 'red');
select is((select count(*) from reflow_private.notices), 0::bigint, 'the nightly demo reset stays silent');
select set_config('reflow.restoring_demo', 'off', true);

set local role authenticated;
select pg_temp.act(1);
select is((select bool_and(public.subscribe_monitor_account(endpoint, repeat('a', 87), repeat('b', 22), 'en')
    or public.save_reflow_push_subscription(endpoint, repeat('a', 87), repeat('b', 22), 'en'))
  from unnest(array['https://web.push.apple.com/QGx1', 'https://fcm.googleapis.com/fcm/send/x1']) as endpoint),
  true, 'Safari and Chrome subscriptions are stored');
select is((select bool_or(public.subscribe_monitor_account(endpoint, repeat('a', 87), repeat('b', 22), 'en')
    or public.save_reflow_push_subscription(endpoint, repeat('a', 87), repeat('b', 22), 'en'))
  from unnest(array['https://web.push.apple.com/', 'https://web.push.apple.com.evil.test/a', 'https://evil.test/web.push.apple.com/a',
    'https://web.push.apple.com:444/a', 'https://web.push.apple.com/a?b=1', 'https://user@web.push.apple.com/a',
    'http://web.push.apple.com/a', 'https://updates.push.services.mozilla.com/a']) as endpoint),
  false, 'every other endpoint is refused');
reset role;
-- One account keeps its ten newest phones.
select pg_temp.act(9);
set local role authenticated;
select count(public.register_app_device('many-' || n, 'en')) from generate_series(1, 14) as n;
reset role;
select is((select count(*) from reflow_private.app_devices where account_id = pg_temp.id(9)), 10::bigint, 'an account keeps ten phones');
select is((select count(*) from reflow_private.app_devices where address = 'many-14'), 1::bigint, 'the phone that just registered is one of them');

select * from finish();
rollback;
