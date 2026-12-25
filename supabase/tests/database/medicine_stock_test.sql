begin;
create extension if not exists pgtap with schema extensions;
set search_path to public, extensions;
select plan(24);

-- 01 patient, 02 pharmacist, 03 another patient
insert into auth.users (id) select ('47000000-0000-4000-8000-00000000000' || n)::uuid from generate_series(1, 3) as n;
insert into public.pharmacies (id, name, fake) values ('47000000-0000-4000-8000-000000000010', 'Stock fixture', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('47000000-0000-4000-8000-000000000001', 'patient', null, 'Patient fixture', null, true),
  ('47000000-0000-4000-8000-000000000002', 'pharmacist', '47000000-0000-4000-8000-000000000010', 'Pharmacist fixture', 'fixture', true),
  ('47000000-0000-4000-8000-000000000003', 'patient', null, 'Stranger fixture', null, true);
insert into public.patients (id, pharmacy_id, language, city, fake)
select ('47000000-0000-4000-8000-00000000000' || n)::uuid, '47000000-0000-4000-8000-000000000010', 'en', 'Doha', true from unnest(array[1, 3]) as n;
insert into public.plans (id, patient_id) values ('47000000-0000-4000-8000-000000000020', '47000000-0000-4000-8000-000000000001');
insert into public.plan_versions (id, plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name, licence_number, approved_at, accepted_at)
values ('47000000-0000-4000-8000-000000000021', '47000000-0000-4000-8000-000000000020', 1, 'active', '{}',
  '47000000-0000-4000-8000-000000000002', '47000000-0000-4000-8000-000000000010', 'Fixture', 'fixture', now(), now());
insert into public.rules (id, version, drug_class, logic, source, status, reason)
values ('stock-test-rule', '1', 'fixture', '{}', 'SQL test fixture', 'clinical-draft', 'Fixture has no clinical reviewer');
insert into public.medicines (id, patient_id, product_id, active_ingredient, strength, form, times_per_day, frequency_source, missing_reasons)
select ('47000000-0000-4000-8000-00000000003' || n)::uuid, '47000000-0000-4000-8000-000000000001', product, ingredient, strength, 'tablet',
  2, 'pharmacist-confirmed', '{"photo":"fixture","match_confidence":"fixture"}'
from (values (0, 'product-a', 'Aaa', '500 mg'), (1, 'product-b', 'Bbb', '5 mg')) as entry(n, product, ingredient, strength);
insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit, labels, rule_id, rule_version, frequency_source)
select ('47000000-0000-4000-8000-00000000004' || n)::uuid, '47000000-0000-4000-8000-000000000001', '47000000-0000-4000-8000-000000000021',
  '47000000-0000-4000-8000-000000000030', 'scheduled', slot::public.slot_id, 1, 'prescribed-dose', '{move}', 'stock-test-rule', '1', 'pharmacist-confirmed'
from (values (0, 'iftar'), (1, 'suhoor')) as entry(n, slot);
insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, reason)
values ('47000000-0000-4000-8000-000000000001', '47000000-0000-4000-8000-000000000021', '47000000-0000-4000-8000-000000000031', 'unscheduled', 'No rule');

create function pg_temp.dose(n integer, state text, at timestamptz) returns boolean language sql as $$
  select public.record_daily_dose('47000000-0000-4000-8000-000000000001', '47000000-0000-4000-8000-000000000021',
    '47000000-0000-4000-8000-000000000040', ('47000000-0000-8000-8000-0000000000' || (50 + n))::uuid, at, state);
$$;
create function pg_temp.first(field text) returns text language sql as $$ select public.medicine_stock() -> 0 ->> field $$;
create function pg_temp.count_units(units numeric, per_dose numeric) returns boolean language sql as $$
  select public.set_medicine_stock('47000000-0000-4000-8000-000000000030', units, per_dose);
$$;

set local role authenticated;
set local request.jwt.claim.sub = '47000000-0000-4000-8000-000000000001';
select is(jsonb_array_length(public.medicine_stock()), 1, 'only medicines with a time in the plan are listed');
select is(public.medicine_stock() -> 0, '{"medicineId": "47000000-0000-4000-8000-000000000030", "name": "Aaa", "strength": "500 mg",
  "perDose": null, "left": null, "dosesPerDay": 2, "daysLeft": null, "countedAt": null}'::jsonb, 'nothing is counted at first');
select is(public.set_medicine_stock('47000000-0000-4000-8000-000000000031', 10, 1), false, 'a medicine without a time has no count');
select is(pg_temp.count_units(-1, 1), false, 'no negative number of units');
select is(pg_temp.count_units(10, 0), false, 'a dose is more than nothing');
select is(pg_temp.count_units(10, 0.25), false, 'halves are the smallest part');
select is(pg_temp.count_units(10, null), false, 'the units per dose are needed');
select is(pg_temp.count_units(10.5, 1.5), true, 'halves are allowed');
select is(pg_temp.first('left') || ' ' || pg_temp.first('daysLeft'), '10.5 3', 'whole days are rounded down');

set local role service_role;
select pg_temp.dose(1, 'taken', clock_timestamp() - interval '1 day');
set local role authenticated;
select is(pg_temp.first('left'), '10.5', 'a dose from before the count that arrives late takes nothing away');
set local role service_role;
select pg_temp.dose(2, 'taken', clock_timestamp() + interval '1 second');
set local role authenticated;
select is(pg_temp.first('left'), '9.0', 'a dose taken after the count takes its units away');
set local role service_role;
select pg_temp.dose(2, 'taken', clock_timestamp() + interval '2 seconds');
set local role authenticated;
select is(pg_temp.first('left'), '9.0', 'sending it again changes nothing');
set local role service_role;
select pg_temp.dose(2, 'not-taken', clock_timestamp() + interval '3 seconds');
set local role authenticated;
select is(pg_temp.first('left'), '10.5', '"not taken" gives them back');
set local role service_role;
select pg_temp.dose(2, 'taken', clock_timestamp() + interval '4 seconds');
select public.clear_daily_dose('47000000-0000-4000-8000-000000000001', '47000000-0000-4000-8000-000000000021', '47000000-0000-8000-8000-000000000052');
set local role authenticated;
select is(pg_temp.first('left'), '10.5', 'and so does undo');
select pg_temp.count_units(1, 1.5);
set local role service_role;
select pg_temp.dose(3, 'taken', clock_timestamp() + interval '1 second');
set local role authenticated;
select is((public.medicine_stock() -> 0 ->> 'left')::numeric, 0::numeric, 'the count never goes below zero');
select is(pg_temp.first('daysLeft'), '0', 'and no day is left');

set local request.jwt.claim.sub = '47000000-0000-4000-8000-000000000003';
select is(public.medicine_stock(), '[]'::jsonb, 'another patient sees none of it');
select is(pg_temp.count_units(10, 1), false, 'and cannot count it');
set local role anon;
select throws_ok($$ select public.medicine_stock() $$, '42501', null, 'an anonymous caller is refused');
set local role authenticated;
select throws_ok($$ select * from reflow_private.medicine_stock $$, '42501', null, 'nobody reads the table');

-- The demo clock: a dose and a count are on the same clock.
reset role;
insert into public.demo_state (pharmacy_id, clock_offset_ms, fake) values ('47000000-0000-4000-8000-000000000010', 100 * 86400000::bigint, true);
set local role authenticated;
set local request.jwt.claim.sub = '47000000-0000-4000-8000-000000000001';
select pg_temp.count_units(10, 1);
select ok(pg_temp.first('countedAt')::timestamptz > now() + interval '99 days', 'the count is dated on the moved clock');
set local role service_role;
select pg_temp.dose(4, 'taken', clock_timestamp() + interval '100 days 1 second');
set local role authenticated;
select is((public.medicine_stock() -> 0 ->> 'left')::numeric, 9::numeric, 'a dose on that clock counts');
select pg_temp.count_units(null, 1);
select is(pg_temp.first('left'), null, 'no units removes the count');

reset role;
delete from public.dose_logs;
delete from public.plan_lines where patient_id = '47000000-0000-4000-8000-000000000001';
delete from public.plan_versions where plan_id = '47000000-0000-4000-8000-000000000020';
delete from public.plans where patient_id = '47000000-0000-4000-8000-000000000001';
delete from public.medicines where patient_id = '47000000-0000-4000-8000-000000000001';
insert into reflow_private.medicine_stock (patient_id, product, units, per_dose, counted_at)
values ('47000000-0000-4000-8000-000000000001', 'product-a', 1, 1, now());
select public.delete_account('47000000-0000-4000-8000-000000000001');
select is((select count(*) from reflow_private.medicine_stock), 0::bigint, 'counts go with the account');
select * from finish();
rollback;
