begin;

select plan(16);

insert into auth.users (id) values
  ('16000000-0000-0000-0000-000000000001'),
  ('16000000-0000-0000-0000-000000000002');

insert into public.pharmacies (id, name, fake) values
  ('16000000-0000-0000-0000-000000000010', 'Test pharmacy', true);

insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('16000000-0000-0000-0000-000000000001', 'patient', null, 'Test patient', null, true),
  ('16000000-0000-0000-0000-000000000002', 'pharmacist', '16000000-0000-0000-0000-000000000010',
   'Test pharmacist', 'test-U16', true);

insert into public.patients (id, pharmacy_id, language, city, fake) values
  ('16000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000010', 'en', 'Test city', true);

insert into public.plans (id, patient_id) values
  ('16000000-0000-0000-0000-000000000020', '16000000-0000-0000-0000-000000000001');

insert into public.plan_versions (id, plan_id, version, fasting)
select draft.id, '16000000-0000-0000-0000-000000000020', draft.version, '{"kind":"assessed","risk":"low","score":0}'
from (values
  ('16000000-0000-0000-0000-000000000031'::uuid, 1),
  ('16000000-0000-0000-0000-000000000032'::uuid, 2),
  ('16000000-0000-0000-0000-000000000033'::uuid, 3),
  ('16000000-0000-0000-0000-000000000034'::uuid, 4),
  ('16000000-0000-0000-0000-000000000035'::uuid, 5)
) as draft(id, version);

insert into public.medicines (id, patient_id, product_id, active_ingredient, strength, form, times_per_day, frequency_source, missing_reasons) values
  ('16000000-0000-0000-0000-000000000040', '16000000-0000-0000-0000-000000000001',
   'test-product', 'test-ingredient', 'test-strength', 'test-form', 1, 'pharmacist-confirmed',
   '{"photo":"fixture","match_confidence":"fixture"}');

insert into public.medicine_confirmations (medicine_id, patient_id, product_id, confirmed_at) values
  ('16000000-0000-0000-0000-000000000040', '16000000-0000-0000-0000-000000000001', 'test-product', now());

insert into public.rules (id, version, drug_class, logic, source, status, reason) values
  ('u16-test-rule', '1', 'test-class', '{}', 'SQL test fixture', 'clinical-draft', 'Fixture has no clinical reviewer'),
  ('u16-test-placement-rule', '1', 'test-class', '{"pharmacistTiming":"pick-slots"}', 'SQL test fixture',
   'clinical-draft', 'Fixture has no clinical reviewer'),
  ('u16-test-before-meal-rule', '1', 'test-class',
   '{"slots":[{"timesPerDay":1,"doses":[{"slot":"suhoor","beforeMeal":{"value":null,"reason":"Fixture"}}]}]}', 'SQL test fixture',
   'clinical-draft', 'Fixture has no clinical reviewer');

select lives_ok($$
  insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, labels, rule_id, rule_version, reason)
  values ('16000000-0000-0000-0000-000000000051', '16000000-0000-0000-0000-000000000001',
    '16000000-0000-0000-0000-000000000031', '16000000-0000-0000-0000-000000000040',
    'waiting-for-pharmacist', '{move}', 'u16-test-placement-rule', '1', 'rule-leaves-timing-to-pharmacist')
$$, 'waiting-for-pharmacist lines can be stored');

select lives_ok($$
  insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, timing, dose_quantity, dose_unit,
    labels, rule_id, rule_version, frequency_source, signed_by, signed_by_name, signed_at)
  values ('16000000-0000-0000-0000-000000000053', '16000000-0000-0000-0000-000000000001',
    '16000000-0000-0000-0000-000000000033', '16000000-0000-0000-0000-000000000040', 'scheduled',
    '{"kind":"fixed-clock","localTime":"22:00","timeZone":"Etc/UTC"}', 1, 'prescribed-dose', '{move}',
    'u16-test-rule', '1', 'pharmacist-confirmed', '16000000-0000-0000-0000-000000000002', 'Test pharmacist', now())
$$, 'a signed fixed-clock line can have a null slot');

select throws_ok($$
  insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, dose_quantity, dose_unit,
    labels, rule_id, rule_version, frequency_source)
  values ('16000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000033',
    '16000000-0000-0000-0000-000000000040', 'scheduled', 1, 'prescribed-dose', '{move}', 'u16-test-rule',
    '1', 'pharmacist-confirmed')
$$, '23514', null, 'a scheduled line needs a slot or fixed-clock timing');

select throws_ok($$
  insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, slot, timing, dose_quantity, dose_unit,
    labels, rule_id, rule_version, frequency_source)
  values ('16000000-0000-0000-0000-000000000001', '16000000-0000-0000-0000-000000000033',
    '16000000-0000-0000-0000-000000000040', 'scheduled', 'suhoor', '[]', 1, 'prescribed-dose', '{move}', 'u16-test-rule',
    '1', 'pharmacist-confirmed')
$$, '23514', null, 'timing must be an object when present');

select lives_ok($$
  insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, slot, timing, dose_quantity,
    dose_unit, labels, rule_id, rule_version, frequency_source)
  select line.id, '16000000-0000-0000-0000-000000000001', line.version_id,
    '16000000-0000-0000-0000-000000000040', 'scheduled', line.slot, line.timing, 1, 'prescribed-dose',
    '{move}', line.rule_id, '1', 'pharmacist-confirmed'
  from (values
    ('16000000-0000-0000-0000-000000000052'::uuid, '16000000-0000-0000-0000-000000000032'::uuid, null::public.slot_id,
      '{"kind":"fixed-clock","localTime":"22:00","timeZone":"Etc/UTC"}'::jsonb, 'u16-test-rule'),
    ('16000000-0000-0000-0000-000000000054', '16000000-0000-0000-0000-000000000034', 'iftar',
      null, 'u16-test-placement-rule'),
    ('16000000-0000-0000-0000-000000000055', '16000000-0000-0000-0000-000000000035', 'suhoor',
      '{"kind":"before-meal","minutes":{"value":null,"reason":"Test fixture"}}', 'u16-test-before-meal-rule')
  ) as line(id, version_id, slot, timing, rule_id)
$$, 'drafts can store unsigned clock and unresolved before-meal timing');

set local role authenticated;
set local request.jwt.claim.sub = '16000000-0000-0000-0000-000000000002';

select throws_ok($$select public.approve_plan_version('16000000-0000-0000-0000-000000000031', 'Test pharmacist', 'test-U16')$$,
  '55000', 'Plan version has unresolved lines', 'a waiting-for-pharmacist line blocks approval');

select throws_ok($$select public.approve_plan_version('16000000-0000-0000-0000-000000000032', 'Test pharmacist', 'test-U16')$$,
  '55000', 'Plan version has unresolved lines', 'an unsigned clock line blocks approval');

select throws_ok($$select public.approve_plan_version('16000000-0000-0000-0000-000000000034', 'Test pharmacist', 'test-U16')$$,
  '55000', 'Plan version has unresolved lines', 'a pharmacist-placement rule requires sign-off with a regular slot');

select lives_ok($$select public.edit_plan_line('16000000-0000-0000-0000-000000000032', '16000000-0000-0000-0000-000000000052',
  '{"sign_off":true}')$$, 'the pharmacist can sign the clock line');

select lives_ok($$select public.approve_plan_version('16000000-0000-0000-0000-000000000032', 'Test pharmacist', 'test-U16')$$,
  'the clock line can be approved after sign-off');

select lives_ok($$select public.edit_plan_line('16000000-0000-0000-0000-000000000035', '16000000-0000-0000-0000-000000000055',
  '{"sign_off":true}')$$, 'the pre-suhoor draft can record sign-off before an offset is set');
select throws_ok($$select public.approve_plan_version('16000000-0000-0000-0000-000000000035', 'Test pharmacist', 'test-U16')$$,
  '55000', 'Plan version has unresolved lines', 'sign-off alone does not set the before-meal offset');

select lives_ok($$select public.edit_plan_line('16000000-0000-0000-0000-000000000035', '16000000-0000-0000-0000-000000000055',
  '{"timing":null,"sign_off":true}')$$, 'a draft edit can clear the stored offset');
select throws_ok($$select public.approve_plan_version('16000000-0000-0000-0000-000000000035', 'Test pharmacist', 'test-U16')$$,
  '55000', 'Plan version has unresolved lines', 'clearing timing does not bypass a before-meal rule');

select lives_ok($$select public.edit_plan_line('16000000-0000-0000-0000-000000000035', '16000000-0000-0000-0000-000000000055',
  '{"timing":{"kind":"before-meal","minutes":10},"sign_off":true}')$$, 'the audited edit persists the pharmacist-set offset');

select lives_ok($$select public.approve_plan_version('16000000-0000-0000-0000-000000000035', 'Test pharmacist', 'test-U16')$$,
  'a signed line with a set before-meal offset can be approved');

reset role;
select * from finish();
rollback;
