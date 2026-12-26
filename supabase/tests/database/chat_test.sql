begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(54);

-- 01 patient, 02 and 03 pharmacists of the pharmacy, 04 caregiver, 05 admin, 06 demo patient, 07 demo pharmacist, 08 another patient
insert into auth.users (id) select ('46000000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1, 8) as n;
insert into public.pharmacies (id, name, fake) values ('46000000-0000-4000-8000-000000000010', 'Chat fixture', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('46000000-0000-4000-8000-000000000001', 'patient', null, 'Patient fixture', null, true),
  ('46000000-0000-4000-8000-000000000002', 'pharmacist', '46000000-0000-4000-8000-000000000010', 'First pharmacist', 'fixture', true),
  ('46000000-0000-4000-8000-000000000003', 'pharmacist', '46000000-0000-4000-8000-000000000010', 'Second pharmacist', 'fixture', true),
  ('46000000-0000-4000-8000-000000000004', 'caregiver', null, 'Caregiver fixture', null, true),
  ('46000000-0000-4000-8000-000000000005', 'admin', null, 'Admin fixture', null, true),
  ('46000000-0000-4000-8000-000000000006', 'patient', null, 'Demo patient', null, true),
  ('46000000-0000-4000-8000-000000000007', 'pharmacist', '46000000-0000-4000-8000-000000000010', 'Demo pharmacist', 'fixture', true),
  ('46000000-0000-4000-8000-000000000008', 'patient', null, 'Stranger', null, true);
insert into public.patients (id, pharmacy_id, language, city, fake)
select ('46000000-0000-4000-8000-00000000000' || n)::uuid, '46000000-0000-4000-8000-000000000010', 'en', 'Doha', true from unnest(array[1, 6, 8]) as n;
insert into public.caregiver_links (caregiver_id, patient_id, fake)
values ('46000000-0000-4000-8000-000000000004', '46000000-0000-4000-8000-000000000001', true);
insert into reflow_private.demo_seed (pharmacy_id, snapshot, status, fake) values ('46000000-0000-4000-8000-000000000010',
  '{"accounts": [{"id": "46000000-0000-4000-8000-000000000006"}, {"id": "46000000-0000-4000-8000-000000000007"}]}', 'default', true);
insert into public.plans (id, patient_id) values
  ('46000000-0000-4000-8000-000000000021', '46000000-0000-4000-8000-000000000001'),
  ('46000000-0000-4000-8000-000000000026', '46000000-0000-4000-8000-000000000006');
create function pg_temp.approve(plan_id uuid, version integer, staff uuid) returns void language sql as $$
  insert into public.plan_versions (plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name, licence_number, approved_at)
  values (plan_id, version, 'approved', '{}', staff, '46000000-0000-4000-8000-000000000010', 'Fixture', 'fixture',
    now() - interval '1 day' + version * interval '1 hour');
$$;
create function pg_temp.sign_in(n integer) returns text language sql as $$
  select set_config('request.jwt.claim.sub', '46000000-0000-4000-8000-00000000000' || n, true);
$$;
create function pg_temp.who(n integer) returns uuid language sql as $$ select ('46000000-0000-4000-8000-00000000000' || n)::uuid $$;
create function pg_temp.message(n integer) returns uuid language sql as $$ select ('46000000-0000-4000-9000-' || lpad(n::text, 12, '0'))::uuid $$;

insert into reflow_private.app_devices (address, account_id, language) values ('chat-phone', pg_temp.who(2), 'en');

set local role authenticated;
select pg_temp.sign_in(1);
select is(public.chat_list(), '[]'::jsonb, 'no chat before a pharmacist has approved a plan');
select is(public.chat_send(pg_temp.who(2), pg_temp.message(1), 'Hello'), 'closed', 'nobody can send before that');
select is(public.chat_messages(pg_temp.who(2)), null, 'and there is nothing to read');
reset role;
select pg_temp.approve('46000000-0000-4000-8000-000000000021', 1, pg_temp.who(2));
set local role authenticated;

select is(public.chat_list() #>> '{0,name}', 'First pharmacist', 'the patient gets the pharmacist of their plan');
select is(public.chat_list() #>> '{0,canSend}', 'true', 'and can write to them');
select is(public.chat_list() #>> '{0,demo}', 'false', 'a real account is not a demo');
select is(public.chat_send(pg_temp.who(2), pg_temp.message(1), E' Hello \n'), 'sent', 'the patient sends');
select is(public.chat_send(pg_temp.who(2), pg_temp.message(1), 'Hello'), 'sent', 'the same id answers sent again');
select is(jsonb_array_length(public.chat_messages(pg_temp.who(2)) -> 'messages'), 1, 'and adds nothing');
select is(public.chat_messages(pg_temp.who(2)) #>> '{messages,0,text}', 'Hello', 'the text is trimmed');
select is(public.chat_messages(pg_temp.who(2)) #>> '{messages,0,read}', 'false', 'not read yet');
select is(public.chat_send(pg_temp.who(2), pg_temp.message(2), E'  \n '), 'invalid', 'an empty message is refused');
select is(public.chat_send(pg_temp.who(2), pg_temp.message(2), repeat('a', 2001)), 'invalid', 'so is a long one');
select is(public.chat_send(pg_temp.who(2), null, 'Hello'), 'invalid', 'and one without an id');
select is(public.chat_send(pg_temp.who(3), pg_temp.message(2), 'Hello'), 'closed', 'another pharmacist cannot be written to');

select pg_temp.sign_in(2);
select is(public.chat_list() #>> '{0,unread}', '1', 'the pharmacist has one unread message');
select is(public.chat_list() #>> '{0,lastMine}', 'false', 'which is not theirs');
select is(public.chat_messages(pg_temp.who(1)) #>> '{messages,0,mine}', 'false', 'the pharmacist reads it');
select public.chat_read(pg_temp.who(1), now() - interval '1 hour');
select is(public.chat_list() #>> '{0,unread}', '1', 'a message newer than the last one on screen stays unread');
select public.chat_read(pg_temp.who(1), (public.chat_messages(pg_temp.who(1)) #>> '{messages,0,sentAt}')::timestamptz);
select is(public.chat_list() #>> '{0,unread}', '0', 'reading clears the count');
select is(public.chat_send(pg_temp.who(1), pg_temp.message(3), 'Good evening'), 'sent', 'the pharmacist answers');
select pg_temp.sign_in(1);
select is(public.chat_messages(pg_temp.who(2)) #>> '{messages,0,read}', 'true', 'the patient sees that theirs was read');
select is(public.chat_list() #>> '{0,unread}', '1', 'and has one unread answer');
reset role;
select is((select count(*) from reflow_private.notices where address = 'chat-phone' and kind = 'chat'), 1::bigint,
  'the pharmacist was told that a message waits');
update reflow_private.chat_reads set read_at = '2099-01-01' where reader_id = pg_temp.who(2);
set local role authenticated;
select pg_temp.sign_in(2);
select public.chat_read(pg_temp.who(1));
reset role;
select is((select read_at from reflow_private.chat_reads where reader_id = pg_temp.who(2)), '2099-01-01'::timestamptz,
  'a read mark never moves back');

-- Nobody else
set local role authenticated;
select pg_temp.sign_in(3);
select is(public.chat_list(), '[]'::jsonb, 'another pharmacist of the pharmacy has no chat');
select is(public.chat_messages(pg_temp.who(1)), null, 'and reads nothing');
select is(public.chat_send(pg_temp.who(1), pg_temp.message(4), 'Hi'), 'closed', 'and cannot write');
select pg_temp.sign_in(4);
select is(public.chat_list(), '[]'::jsonb, 'a caregiver has no chat');
select is(public.chat_messages(pg_temp.who(1)), null, 'and reads nothing of the patient');
select is(public.chat_messages(pg_temp.who(2)), null, 'or of the pharmacist');
select pg_temp.sign_in(5);
select is(public.chat_list(), '[]'::jsonb, 'an admin has no chat');
select is(public.chat_messages(pg_temp.who(1)), null, 'and reads nothing');
select pg_temp.sign_in(8);
select is(public.chat_messages(pg_temp.who(2)), null, 'another patient reads nothing');
set local role anon;
select throws_ok($$ select public.chat_list() $$, '42501', null, 'an anonymous caller is refused');
select throws_ok($$ select public.chat_messages(pg_temp.who(1)) $$, '42501', null, 'for messages too');
set local role authenticated;
select throws_ok($$ select * from reflow_private.chat_messages $$, '42501', null, 'nobody reads the table');

-- Limit and pages
select pg_temp.sign_in(1);
select is((select count(*) from generate_series(10, 38) as n where public.chat_send(pg_temp.who(2), pg_temp.message(n), 'Again') = 'sent'),
  29::bigint, 'thirty messages go through in ten minutes');
select is(public.chat_send(pg_temp.who(2), pg_temp.message(39), 'One more'), 'too-many', 'the next one waits');
select is(public.chat_send(pg_temp.who(2), pg_temp.message(10), 'Again'), 'sent', 'a retry still answers sent');
reset role;
insert into reflow_private.chat_messages (id, patient_id, pharmacist_id, from_patient, body, sent_at)
select pg_temp.message(n), pg_temp.who(1), pg_temp.who(2), true, 'Old ' || n, timestamptz '2020-01-01' + n * interval '1 millisecond'
from generate_series(100, 130) as n;
set local role authenticated;
select is(public.chat_messages(pg_temp.who(2)) ->> 'more', 'true', 'a page of fifty says that there is more');
select is((with newest as (select public.chat_messages(pg_temp.who(2)) as page),
    older as (select public.chat_messages(pg_temp.who(2), (page #>> '{messages,0,sentAt}')::timestamptz) as page from newest)
  select concat_ws(' ', jsonb_array_length(newest.page -> 'messages'), jsonb_array_length(older.page -> 'messages'), older.page ->> 'more',
    (select count(distinct entry ->> 'id') from jsonb_array_elements((newest.page -> 'messages') || (older.page -> 'messages')) as entry))
  from newest, older), '50 12 false 62', 'the two pages hold every message once');

-- A new pharmacist
reset role;
select pg_temp.approve('46000000-0000-4000-8000-000000000021', 2, pg_temp.who(3));
set local role authenticated;
select pg_temp.sign_in(2);
select is(public.chat_messages(pg_temp.who(1)), null, 'the former pharmacist loses access at once');
select is(public.chat_list(), '[]'::jsonb, 'and the list too');
select pg_temp.sign_in(1);
select is(jsonb_array_length(public.chat_messages(pg_temp.who(2)) -> 'messages'), 50, 'the patient still reads the old messages');
select is(public.chat_send(pg_temp.who(2), pg_temp.message(50), 'Hello'), 'closed', 'but cannot write there');
select is(jsonb_array_length(public.chat_messages(pg_temp.who(3)) -> 'messages'), 0, 'the new conversation starts empty');
select is((select count(*) from jsonb_array_elements(public.chat_list()) as entry where (entry ->> 'canSend')::boolean), 1::bigint,
  'only one conversation is open');

-- The demo
reset role;
select pg_temp.approve('46000000-0000-4000-8000-000000000026', 1, pg_temp.who(7));
set local role authenticated;
select pg_temp.sign_in(6);
select is(public.chat_list() #>> '{0,demo}', 'true', 'a demo account is marked');
select public.chat_send(pg_temp.who(7), pg_temp.message(60), 'Demo');
select is(public.my_notices() ->> 'unreadChats', '0', 'an own message is not unread');
select pg_temp.sign_in(7);
select is(public.my_notices() ->> 'unreadChats', '1', 'the app hears how many messages are unread');
select public.chat_read(pg_temp.who(6));
select is(public.my_notices() ->> 'unreadChats', '0', 'and that they are read');
reset role;

-- Deletion
select is(public.delete_account(pg_temp.who(1)), true, 'a patient with messages can delete the account');
select is((select count(*) from reflow_private.chat_messages where patient_id = pg_temp.who(1))
  + (select count(*) from reflow_private.chat_reads where patient_id = pg_temp.who(1)), 0::bigint, 'and the chat goes with it');
select * from finish();
rollback;
