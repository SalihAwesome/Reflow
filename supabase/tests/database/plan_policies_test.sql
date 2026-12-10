begin;

select no_plan();

insert into auth.users (id) values
  ('00000000-0000-0000-0000-000000000001'), ('00000000-0000-0000-0000-000000000002'),
  ('00000000-0000-0000-0000-000000000003'), ('00000000-0000-0000-0000-000000000004'),
  ('00000000-0000-0000-0000-000000000005'), ('00000000-0000-0000-0000-000000000006');

insert into public.pharmacies (id, name) values
  ('10000000-0000-0000-0000-000000000001', 'Test pharmacy A'),
  ('10000000-0000-0000-0000-000000000002', 'Test pharmacy B');
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number) values
  ('00000000-0000-0000-0000-000000000001', 'patient', null, 'Test patient A', null),
  ('00000000-0000-0000-0000-000000000002', 'patient', null, 'Test patient B', null),
  ('00000000-0000-0000-0000-000000000003', 'caregiver', null, 'Test caregiver', null),
  ('00000000-0000-0000-0000-000000000004', 'pharmacist', '10000000-0000-0000-0000-000000000001', 'Test pharmacist A', 'test-A'),
  ('00000000-0000-0000-0000-000000000005', 'pharmacist', '10000000-0000-0000-0000-000000000002', 'Test pharmacist B', 'test-B'),
  ('00000000-0000-0000-0000-000000000006', 'admin', null, 'Test admin', null);
insert into public.patients (id, pharmacy_id, language, city, fake) values
  ('00000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'en', 'Test city', true),
  ('00000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'ar', 'Test city', true);
insert into public.caregiver_links (caregiver_id, patient_id) values
  ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001');
insert into public.plans (id, patient_id) values
  ('20000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001'),
  ('20000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000002');
insert into public.plan_versions (id, plan_id, version, fasting) values
  ('30000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-000000000001', 1, '{"kind":"assessed","risk":"low","score":0}'),
  ('30000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000001', 2, '{"kind":"assessed","risk":"low","score":0}'),
  ('30000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000001', 3, '{"kind":"assessed","risk":"low","score":0}');
insert into public.medicines (id, patient_id, product_id, active_ingredient, strength, form, times_per_day, frequency_source, missing_reasons) values
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
    'test-product', 'test-ingredient', 'test-strength', 'test-form', 1, 'pharmacist-confirmed',
    '{"photo":"fixture","match_confidence":"fixture"}');
insert into public.medicine_confirmations (medicine_id, patient_id, product_id, confirmed_at) values
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'test-product', now());
insert into public.rules (id, version, drug_class, logic, source, status, reason) values
  ('test-rule', '1', 'test-class', '{}', 'SQL test fixture', 'clinical-draft', 'Fixture has no clinical reviewer');
insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, labels, rule_id, rule_version, reason) values
  ('50000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001',
   '30000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-000000000001',
   'waiting-for-prescriber', '{prescriber}', 'test-rule', '1', 'rule-escalates-to-prescriber');
insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit, labels, rule_id, rule_version, frequency_source) values
  ('50000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-000000000001',
   '30000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-000000000001',
   'scheduled', 'iftar', 1, 'prescribed-dose', '{move}', 'test-rule', '1', 'pharmacist-confirmed');

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select is((select count(*) from public.plans), 1::bigint, 'patient sees only their own plan');
select is((select count(*) from public.plan_lines), 0::bigint, 'patient cannot see draft doses');
select is(public.patient_plan_updates_allowed(), true, 'a patient with a profile can subscribe to plan updates');
select is((public.patient_plan() ->> 'active'), null, 'patient plan has no active schedule before approval');
select is((public.patient_plan() ->> 'approved'), null, 'patient plan does not expose the draft');
select throws_ok($$select public.approve_plan_version('30000000-0000-0000-0000-000000000001', 'Test pharmacist A', 'test-A')$$,
  '42501', 'Plan version is not available', 'patient cannot approve');
select throws_ok($$insert into public.plan_lines default values$$, '42501', 'permission denied for table plan_lines', 'patient cannot insert a plan line');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
select is((select count(*) from public.plans), 1::bigint, 'caregiver sees only the linked plan');
select is(public.patient_plan_updates_allowed(), false, 'a linked caregiver cannot subscribe as a patient');
select is(public.patient_plan(), null::jsonb, 'the patient plan endpoint does not expose the linked plan to the caregiver');
select throws_ok($$select public.approve_plan_version('30000000-0000-0000-0000-000000000001', 'Test pharmacist A', 'test-A')$$,
  '42501', 'Plan version is not available', 'caregiver cannot approve');
select throws_ok($$insert into public.plan_lines default values$$, '42501', 'permission denied for table plan_lines', 'caregiver cannot insert a plan line');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
select throws_ok($$select public.approve_plan_version('30000000-0000-0000-0000-000000000001', 'Test pharmacist B', 'test-B')$$,
  '42501', 'Plan version is not available', 'pharmacist at another pharmacy cannot approve');
select throws_ok($$select public.view_plan('30000000-0000-0000-0000-000000000001')$$,
  '42501', 'Plan version is not available', 'pharmacist at another pharmacy cannot view');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000006';
select throws_ok($$insert into public.plan_lines default values$$, '42501', 'permission denied for table plan_lines', 'admin cannot insert a plan line');
select is((select count(*) from public.patients), 2::bigint, 'admin can read both patients');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select is((select count(*) from public.plan_versions), 0::bigint, 'pharmacist must use the audited view');
select throws_ok($$insert into public.plan_lines default values$$, '42501', 'permission denied for table plan_lines', 'pharmacist cannot insert a plan line');
select is(public.view_plan('30000000-0000-0000-0000-000000000001') ->> 'status', 'draft', 'audited view returns the requested draft');
select throws_ok($$select public.approve_plan_version('30000000-0000-0000-0000-000000000001', 'Test pharmacist A', 'test-A')$$,
  '55000', 'Plan version has unresolved lines', 'unresolved prescriber line blocks approval');
select throws_ok($$select public.edit_plan_line('30000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000001', '{}')$$,
  '42501', 'Plan line is not available', 'edit must address the exact version and line');
select lives_ok($$select public.edit_plan_line('30000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000001',
  '{"kind":"scheduled","slot":"iftar","dose_quantity":1,"dose_unit":"prescribed-dose","frequency_source":"pharmacist-confirmed","prescriber_name":"Test prescriber","note":"Console test note"}')$$,
  'pharmacist can resolve a line with a recorded prescriber decision');
select is((select count(*) from public.audit_log where action = 'view_plan'), 1::bigint, 'the exact view created one audit row');
select is((select count(*) from public.audit_log where action = 'update' and table_name = 'plan_lines'), 1::bigint, 'edit created a line audit row');
select results_eq(
  $$select edit -> 'previous_value' ->> 'kind', edit -> 'new_value' ->> 'kind'
    from jsonb_array_elements(public.view_plan('30000000-0000-0000-0000-000000000001') -> 'edits') as edit$$,
  $$values ('waiting-for-prescriber'::text, 'scheduled'::text)$$,
  'audited view returns exactly one edit with both values'
);
select lives_ok($$select public.approve_plan_version('30000000-0000-0000-0000-000000000001', 'Test pharmacist A', 'test-A')$$, 'resolved plan can be approved');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select is((select status::text from public.plan_versions), 'approved', 'approval alone does not activate a version');
select is((select count(*) from public.plan_edits), 0::bigint, 'patient cannot read console notes');
select lives_ok($$select public.accept_plan_version('30000000-0000-0000-0000-000000000001')$$, 'patient can accept their approved version');
select is((select status::text from public.plan_versions), 'active', 'patient acceptance activates the exact version');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select lives_ok($$select public.approve_plan_version('30000000-0000-0000-0000-000000000002', 'Test pharmacist A', 'test-A')$$, 'pharmacist approves a replacement');
select is(public.view_plan('30000000-0000-0000-0000-000000000003') ->> 'status', 'draft', 'a newer draft exists before the patient accepts the replacement');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select is((select version from public.plan_versions where status = 'active'), 1, 'old version remains active while replacement awaits acceptance');
select is(public.patient_plan() #>> '{active,version}', '1', 'patient plan returns version one as active');
select is(public.patient_plan() #>> '{approved,version}', '2', 'patient plan puts the replacement in a separate approval');
select lives_ok($$select public.accept_plan_version('30000000-0000-0000-0000-000000000002')$$, 'patient accepts the replacement');
select is((select version from public.plan_versions where status = 'active'), 2, 'replacement is now the only active version');
select is(public.patient_plan() #>> '{active,version}', '2', 'patient plan returns the newly accepted version');
select is((public.patient_plan() ->> 'approved'), null, 'acceptance clears the pending version');
reset role;
set local request.jwt.claim.sub = '';
update public.patients set pharmacy_id = '10000000-0000-0000-0000-000000000002'
where id = '00000000-0000-0000-0000-000000000001';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select is(public.patient_plan() #>> '{active,version}', '2', 'changing pharmacies leaves the accepted plan available');
reset role;
set local request.jwt.claim.sub = '';
update public.patients set pharmacy_id = '10000000-0000-0000-0000-000000000001'
where id = '00000000-0000-0000-0000-000000000001';
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select is((select version from public.plan_versions where status = 'ended'), 1, 'the earlier version is ended');

reset role;
set local request.jwt.claim.sub = '';
insert into public.plan_lines (id, patient_id, plan_version_id, medicine_id, kind, labels, rule_id, rule_version, reason) values
  ('50000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000001',
   '30000000-0000-0000-0000-000000000003', '40000000-0000-0000-0000-000000000001',
   'waiting-for-prescriber', '{prescriber}', 'test-rule', '1', 'rule-escalates-to-prescriber');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select throws_ok($$select public.edit_plan_line('30000000-0000-0000-0000-000000000003', '50000000-0000-0000-0000-000000000003',
  '{"kind":"scheduled","slot":"iftar","dose_quantity":1,"dose_unit":"prescribed-dose","frequency_source":"pharmacist-confirmed","labels":["move"]}')$$,
  '55000', 'Record the prescriber decision before scheduling this line', 'removing the label cannot schedule a line that still needs a decision');
select throws_ok($$select public.approve_plan_version('30000000-0000-0000-0000-000000000003', 'Test pharmacist A', 'test-A')$$,
  '55000', 'Plan version has unresolved lines', 'removing the label cannot bypass the pending prescriber decision');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select is((select version from public.plan_versions where status = 'active'), 2, 'a pending review leaves the previous plan active');

reset role;
set local request.jwt.claim.sub = '';
update public.patients set fake = false where id = '00000000-0000-0000-0000-000000000001';
insert into public.plan_versions (id, plan_id, version, fasting) values
  ('30000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000001', 4, '{"kind":"assessed","risk":"low","score":0}');
insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit, labels, rule_id, rule_version, frequency_source) values
  ('00000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000004', '40000000-0000-0000-0000-000000000001',
   'scheduled', 'iftar', 1, 'prescribed-dose', '{move}', 'test-rule', '1', 'pharmacist-confirmed');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select throws_ok($$select public.approve_plan_version('30000000-0000-0000-0000-000000000004', 'Test pharmacist A', 'test-A')$$,
  '55000', 'Plan version has unresolved lines', 'unsigned rule blocks approval for a patient outside the demo');

reset role;
set local request.jwt.claim.sub = '';
update public.patients set fake = true where id = '00000000-0000-0000-0000-000000000001';
insert into public.medicine_confirmations (medicine_id, patient_id, reason) values
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'Test medicine is now unconfirmed');
set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select throws_ok($$select public.approve_plan_version('30000000-0000-0000-0000-000000000004', 'Test pharmacist A', 'test-A')$$,
  '55000', 'Plan version has unresolved lines', 'latest confirmation controls whether a medicine is approvable');

reset role;
set local request.jwt.claim.sub = '';
insert into public.medicine_confirmations (medicine_id, patient_id, product_id, confirmed_at) values
  ('40000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000001', 'test-product', clock_timestamp());
insert into public.plan_versions (id, plan_id, version, fasting) values
  ('30000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000001', 5,
    '{"kind":"not-advised","risk":"incomplete","score":null,"label":"not-advised","templateId":"test-advice","fastAnyway":null,"signOff":null}'),
  ('30000000-0000-0000-0000-000000000006', '20000000-0000-0000-0000-000000000001', 6,
    '{"kind":"assessed","risk":"low","score":0}');
insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit, labels, rule_id, rule_version, frequency_source)
select patient_id, version.id, medicine_id, kind, slot, dose_quantity, dose_unit, labels, rule_id, rule_version, frequency_source
from public.plan_lines
cross join (values
  ('30000000-0000-0000-0000-000000000005'::uuid),
  ('30000000-0000-0000-0000-000000000006'::uuid)
) as version(id)
where plan_lines.id = '50000000-0000-0000-0000-000000000002';

set local role authenticated;
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select throws_ok($$select public.sign_fasting_advice('30000000-0000-0000-0000-000000000005')$$,
  '42501', 'Plan version is not available', 'patient cannot sign fasting advice');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000003';
select throws_ok($$select public.sign_fasting_advice('30000000-0000-0000-0000-000000000005')$$,
  '42501', 'Plan version is not available', 'caregiver cannot sign fasting advice');
set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000005';
select throws_ok($$select public.sign_fasting_advice('30000000-0000-0000-0000-000000000005')$$,
  '42501', 'Plan version is not available', 'pharmacist at another pharmacy cannot sign fasting advice');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000004';
select throws_ok($$select public.approve_plan_version('30000000-0000-0000-0000-000000000005', 'Test pharmacist A', 'test-A')$$,
  '55000', 'Plan version has unresolved lines', 'not-advised fasting advice blocks approval until signed');
select throws_ok($$select public.sign_fasting_advice('30000000-0000-0000-0000-000000000006')$$,
  '55000', null, 'assessed fasting advice cannot be signed');
select lives_ok($$select public.sign_fasting_advice('30000000-0000-0000-0000-000000000005')$$,
  'the pharmacist at the patient pharmacy can sign fasting advice');
select is(
  (public.view_plan('30000000-0000-0000-0000-000000000005') -> 'fasting') #- '{signOff,signedAt}',
  '{"kind":"not-advised","risk":"incomplete","score":null,"label":"not-advised","templateId":"test-advice","fastAnyway":null,
    "signOff":{"pharmacistId":"00000000-0000-0000-0000-000000000004","pharmacistName":"Test pharmacist A"}}'::jsonb,
  'sign-off uses the authenticated pharmacist and preserves the advice'
);
select matches(public.view_plan('30000000-0000-0000-0000-000000000005') #>> '{fasting,signOff,signedAt}',
  '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{6}Z$', 'sign-off records a UTC timestamp');
select is((select count(*) from public.audit_log where action = 'update' and table_name = 'plan_versions'
  and plan_version_id = '30000000-0000-0000-0000-000000000005' and actor_id = '00000000-0000-0000-0000-000000000004'),
  1::bigint, 'sign-off created a plan-version audit row');
select lives_ok($$select public.approve_plan_version('30000000-0000-0000-0000-000000000005', 'Test pharmacist A', 'test-A')$$,
  'the draft can be approved after the pharmacist signs');
select lives_ok($$select public.approve_plan_version('30000000-0000-0000-0000-000000000006', 'Test pharmacist A', 'test-A')$$,
  'pharmacist approves a newer version before the earlier replacement is accepted');

set local request.jwt.claim.sub = '00000000-0000-0000-0000-000000000001';
select throws_ok($$select public.accept_plan_version('30000000-0000-0000-0000-000000000005')$$,
  '55000', 'Plan version is not available for acceptance', 'patient cannot accept a superseded approval');
select is((select version from public.plan_versions where status = 'active'), 2, 'rejecting the superseded approval leaves the active version in place');
select lives_ok($$select public.accept_plan_version('30000000-0000-0000-0000-000000000006')$$,
  'patient can accept the newest approval');

reset role;
select * from finish();
rollback;
