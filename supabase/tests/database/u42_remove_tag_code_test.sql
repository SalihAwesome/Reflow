begin;

select plan(5);

select is_empty(
  $$select tablename from pg_tables where schemaname = 'public' and tablename like 'tag%'$$,
  'the hardware tables are gone'
);
select hasnt_column('public', 'dose_logs', 'inferred_at', 'dose logs hold no hardware-inferred time');

insert into auth.users (id) values ('42000000-0000-4000-8000-000000000001');
insert into public.app_users (id, role, display_name, fake)
values ('42000000-0000-4000-8000-000000000001', 'patient', 'Test patient', true);
insert into public.pharmacies (id, name, fake)
values ('42000000-0000-4000-8000-000000000002', 'Test pharmacy', true);
insert into public.patients (id, pharmacy_id, language, city, fake)
values ('42000000-0000-4000-8000-000000000001', '42000000-0000-4000-8000-000000000002', 'en', 'Test city', true);
insert into public.plans (id, patient_id)
values ('42000000-0000-4000-8000-000000000003', '42000000-0000-4000-8000-000000000001');
insert into public.plan_versions (id, plan_id, version, fasting)
values ('42000000-0000-4000-8000-000000000004', '42000000-0000-4000-8000-000000000003', 1, '{}');

select throws_ok(
  $$insert into public.dose_logs select * from jsonb_populate_record(null::public.dose_logs,
    '{"id":"42000000-0000-4000-8000-000000000005","plan_version_id":"42000000-0000-4000-8000-000000000004",
      "dose_id":"fixture-inference","occurred_at":"2027-02-10T12:00:00Z","status":"taken","source":"tag",
      "taken_at":"2027-02-10T12:00:00Z","inferred_at":"2027-02-10T12:00:00Z"}')$$,
  '23514', null, 'a hardware-inferred dose log is rejected'
);
select lives_ok(
  $$insert into public.dose_logs (plan_version_id, dose_id, occurred_at, status, source, taken_at)
    values ('42000000-0000-4000-8000-000000000004', 'fixture-patient', now(), 'taken', 'patient', now())$$,
  'a patient can still supply a taken time'
);
select throws_ok(
  $$insert into public.alerts (plan_version_id, patient_id, occurred_at, type, level)
    values ('42000000-0000-4000-8000-000000000004', '42000000-0000-4000-8000-000000000001',
      now(), 'wrong' || 'BoxPickup', 'green')$$,
  '23514', null, 'the retired hardware alert is rejected'
);

select * from finish();
rollback;
