begin;
select plan(22);

insert into auth.users (id) values
  ('71000000-0000-4000-8000-000000000001'),
  ('71000000-0000-4000-8000-000000000002'),
  ('71000000-0000-4000-8000-000000000003');
insert into public.app_users (id, role, display_name, fake) values
  ('71000000-0000-4000-8000-000000000001', 'patient', 'Test patient', true),
  ('71000000-0000-4000-8000-000000000002', 'patient', 'Other patient', false),
  ('71000000-0000-4000-8000-000000000003', 'admin', 'Test admin', false);
insert into public.pharmacies (id, name, fake) values
  ('72000000-0000-4000-8000-000000000001', 'Seeded test pharmacy', true),
  ('72000000-0000-4000-8000-000000000002', 'Other pharmacy', false);
delete from reflow_private.demo_seed;
insert into reflow_private.demo_seed (pharmacy_id, snapshot, status, fake)
values ('72000000-0000-4000-8000-000000000001', '{}', 'default', true);

set local role authenticated;
set local request.jwt.claim.sub = '71000000-0000-4000-8000-000000000001';
select is(public.patient_onboarding() #>> '{pharmacies,0,name}', 'Seeded test pharmacy', 'the seeded pharmacy is offered');
select is(jsonb_array_length(public.patient_onboarding()->'pharmacies'), 1, 'other pharmacies stay out of the demo list');
select throws_ok($$select public.save_patient_onboarding('en','Doha',62,71.5,
  '72000000-0000-4000-8000-000000000001',false,true,null,auth.uid())$$, '22023', null, 'consent is required at the database boundary');
select throws_ok($$select public.save_patient_onboarding('en','Doha',62,71.5,
  '72000000-0000-4000-8000-000000000001',true,null,null,auth.uid())$$, '22023', null, 'an explicit photo choice is required');
select throws_ok($$select public.save_patient_onboarding('en','Doha',62,71.5,
  '72000000-0000-4000-8000-000000000002',true,true,null,auth.uid())$$, '22023', null, 'the patient cannot select an unlisted pharmacy');
select throws_ok($$select public.save_patient_onboarding('en','Doha',62,71.5,
  '72000000-0000-4000-8000-000000000001',true,true,null,'71000000-0000-4000-8000-000000000002')$$,
  '42501', null, 'a form opened under a different patient cannot write with the current session');
select is((select count(*) from public.patients where id = auth.uid()), 0::bigint, 'invalid submissions write no patient');
select is(public.save_patient_onboarding('ar','Doha',62,71.5,
  '72000000-0000-4000-8000-000000000001',true,true,null,auth.uid()),
  '{"id":"71000000-0000-4000-8000-000000000001","language":"ar","city":"Doha","sex":null,"ageYears":62,"weightKg":71.5,"pharmacyId":"72000000-0000-4000-8000-000000000001"}'::jsonb,
  'returns the saved patient row');
select is(public.save_patient_onboarding('ar','Doha',62,71.5,
  '72000000-0000-4000-8000-000000000001',true,true,null,auth.uid(),'male')->>'sex', 'male', 'returns the selected sex');
select is(public.save_patient_onboarding('ar','Doha',62,71.5,
  '72000000-0000-4000-8000-000000000001',true,true,null,auth.uid())->>'sex', 'male', 'an old caller preserves the saved sex');
select is(public.patient_onboarding()->'keepPhotos', 'true'::jsonb, 'records the keep choice');
select lives_ok($$select public.save_patient_onboarding('ar','Doha',62,71.5,
  '72000000-0000-4000-8000-000000000001',true,true,null,auth.uid())$$, 'the same save can be retried');
select is((select count(*) from public.patient_consents where patient_id = auth.uid()), 2::bigint, 'retry leaves one record per decision');

reset role;
insert into public.medicines (id, patient_id, product_id, active_ingredient, strength, form,
  times_per_day, frequency_source, photo_path, match_confidence, missing_reasons)
values ('73000000-0000-4000-8000-000000000001', '71000000-0000-4000-8000-000000000001',
  'test-product', 'test-ingredient', 'test-strength', 'test-form', 1, 'patient-entered', 'test/first.jpg', 1, '{}');
select is((select keep_photo from public.medicines where id = '73000000-0000-4000-8000-000000000001'), true,
  'a new photo is marked to keep when the patient chooses keep');

set local role authenticated;
select is(public.save_patient_onboarding('en','Doha',62,71.5,
  '72000000-0000-4000-8000-000000000001',true,false,(public.patient_onboarding()->>'photoConsentId')::uuid,auth.uid())->>'language', 'en',
  'saves the English profile and changes the photo preference');
select throws_ok($$select public.save_patient_onboarding('ar','Doha',62,71.5,
  '72000000-0000-4000-8000-000000000001',true,true,null,auth.uid())$$, '40001', null, 'a stale retry cannot reverse the new photo choice');
select is(public.patient_onboarding()->'keepPhotos', 'false'::jsonb, 'reads the latest photo choice');
reset role;
select is((select keep_photo from public.medicines where id = '73000000-0000-4000-8000-000000000001'), false,
  'a delete choice applies to a photo whose path did not change');
update public.medicines set photo_path = 'test/replacement.jpg'
where id = '73000000-0000-4000-8000-000000000001';
select is((select keep_photo from public.medicines where id = '73000000-0000-4000-8000-000000000001'), false,
  'a replacement photo follows the latest choice and is eligible for deletion at approval');

set local role authenticated;
select public.save_patient_onboarding('en','Doha',62,71.5,'72000000-0000-4000-8000-000000000001',
  true,true,(public.patient_onboarding()->>'photoConsentId')::uuid,auth.uid());
reset role;
select is((select keep_photo from public.medicines where id = '73000000-0000-4000-8000-000000000001'), true,
  'a keep choice applies to a photo whose path did not change');
set local role authenticated;
set local request.jwt.claim.sub = '71000000-0000-4000-8000-000000000002';
select is(public.patient_onboarding()->'pharmacies', '[]'::jsonb, 'the fake pharmacy is hidden from other patients');
set local request.jwt.claim.sub = '71000000-0000-4000-8000-000000000003';
select throws_ok($$select public.save_patient_onboarding('en','Doha',62,71.5,
  '72000000-0000-4000-8000-000000000001',true,true,null,auth.uid())$$, '42501', null, 'an admin cannot save as a patient');

select * from finish();
rollback;
