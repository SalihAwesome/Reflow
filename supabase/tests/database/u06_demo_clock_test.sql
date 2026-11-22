begin;
select plan(7);

insert into auth.users (id) values
  ('61000000-0000-4000-8000-000000000001'),
  ('61000000-0000-4000-8000-000000000002'),
  ('61000000-0000-4000-8000-000000000003');
insert into public.pharmacies (id, name, fake)
values ('62000000-0000-4000-8000-000000000001', 'Test demo pharmacy', true);
insert into public.app_users (id, role, display_name, fake) values
  ('61000000-0000-4000-8000-000000000001', 'admin', 'Test admin', false),
  ('61000000-0000-4000-8000-000000000002', 'patient', 'Test demo patient', true),
  ('61000000-0000-4000-8000-000000000003', 'patient', 'Test non-demo patient', false);
insert into public.patients (id, pharmacy_id, language, city, fake) values
  ('61000000-0000-4000-8000-000000000002', '62000000-0000-4000-8000-000000000001', 'en', 'Doha', true),
  ('61000000-0000-4000-8000-000000000003', '62000000-0000-4000-8000-000000000001', 'en', 'Doha', false);
insert into public.demo_state (pharmacy_id, fake)
values ('62000000-0000-4000-8000-000000000001', true);
delete from reflow_private.demo_seed;
insert into reflow_private.demo_seed (pharmacy_id, snapshot, status, fake)
values ('62000000-0000-4000-8000-000000000001', '{}', 'default', true);

set local role authenticated;
set local request.jwt.claim.sub = '61000000-0000-4000-8000-000000000001';
select lives_ok($$select public.set_demo_clock_offset(300000)$$, 'admin can set the demo clock');

set local request.jwt.claim.sub = '61000000-0000-4000-8000-000000000002';
select is(public.clock_account() #>> '{demo,offsetMs}', '300000', 'demo patient sees the new offset');
select throws_ok($$select public.set_demo_clock_offset(0)$$, '42501', null, 'patient cannot change the clock');
select throws_ok($$select public.reset_demo()$$, '42501', null, 'patient cannot reset the demo');

set local request.jwt.claim.sub = '61000000-0000-4000-8000-000000000003';
select is(public.clock_account() -> 'demo', 'null'::jsonb, 'non-demo patient at the same pharmacy has no offset');
select is((select count(*) from public.demo_state), 0::bigint, 'the non-demo patient cannot subscribe to a demo row');
reset role;

select ok(exists (
  select from pg_publication_tables
  where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'demo_state'
), 'the demo clock is published to Supabase Realtime');

select * from finish();
rollback;
