-- D16. Load these fake accounts with psql into a local demo stack.
\set ON_ERROR_STOP on
\set demo_password ''
\getenv demo_password REFLOW_DEMO_PASSWORD

begin;

create temporary table demo_login_password (
  password text not null check (password <> '')
) on commit drop;
insert into demo_login_password (password) values (:'demo_password');

insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at, confirmation_token,
  recovery_token, email_change, email_change_token_new, email_change_token_current, reauthentication_token
)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated',
  email, extensions.crypt(login.password, extensions.gen_salt('bf')), now(),
  '{"provider":"email","providers":["email"],"fake":true,"status":"default"}',
  '{"fake":true}', now(), now(), '', '', '', '', '', ''
from (values
  ('d0000000-0000-4000-8000-000000000002'::uuid, 'pharmacist@reflow.test'),
  ('d0000000-0000-4000-8000-000000000003'::uuid, 'caregiver@reflow.test'),
  ('d0000000-0000-4000-8000-000000000004'::uuid, 'patient@reflow.test')
) as accounts(id, email)
cross join demo_login_password as login;

insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at)
select id::text, id, jsonb_build_object('sub', id::text, 'email', email, 'email_verified', true, 'fake', true),
  'email', now(), now()
from auth.users where id in (
  'd0000000-0000-4000-8000-000000000002',
  'd0000000-0000-4000-8000-000000000003',
  'd0000000-0000-4000-8000-000000000004'
);

insert into public.pharmacies (id, name, fake)
values ('d0000000-0000-4000-8000-000000000001', 'Reflow Demo Pharmacy', true);
insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake) values
  ('d0000000-0000-4000-8000-000000000002', 'pharmacist', 'd0000000-0000-4000-8000-000000000001', 'Demo Pharmacist', 'demo-licence', true),
  ('d0000000-0000-4000-8000-000000000003', 'caregiver', null, 'Demo Caregiver', null, true),
  ('d0000000-0000-4000-8000-000000000004', 'patient', null, 'Abu Khalid', null, true);
insert into public.patients (id, pharmacy_id, language, city, sex, fake) values
  ('d0000000-0000-4000-8000-000000000004', 'd0000000-0000-4000-8000-000000000001', 'ar', 'Doha', 'male', true);
insert into public.caregiver_links (caregiver_id, patient_id, fake) values
  ('d0000000-0000-4000-8000-000000000003', 'd0000000-0000-4000-8000-000000000004', true);
insert into public.demo_state (pharmacy_id, clock_offset_ms, fake)
values ('d0000000-0000-4000-8000-000000000001', 0, true);

insert into reflow_private.demo_seed (pharmacy_id, snapshot, status, fake)
select pharmacy.id, jsonb_build_object(
  'pharmacy', to_jsonb(pharmacy),
  'users', (
    select jsonb_agg(to_jsonb(account) order by account.id)
    from public.app_users as account where account.id in (patient.id, link.caregiver_id, 'd0000000-0000-4000-8000-000000000002')
  ),
  'patient', to_jsonb(patient),
  'caregiverLink', to_jsonb(link),
  'state', to_jsonb(state)
), 'default', true
from public.pharmacies as pharmacy
join public.patients as patient on patient.pharmacy_id = pharmacy.id
join public.caregiver_links as link on link.patient_id = patient.id
join public.demo_state as state on state.pharmacy_id = pharmacy.id
where pharmacy.id = 'd0000000-0000-4000-8000-000000000001'
  and patient.id = 'd0000000-0000-4000-8000-000000000004'
  and link.caregiver_id = 'd0000000-0000-4000-8000-000000000003';

-- Fictional dates for the demo clock. Live Ramadan dates stay unset.
insert into reflow_private.ramadan_periods (fake, first_day, last_day)
values (true, '2027-02-08', '2027-03-08');

commit;
