-- Load after supabase/seed/demo.sql in a local fake demo stack.
\set ON_ERROR_STOP on
begin;

select 1 / count(*) for_demo_only from reflow_private.demo_seed
where pharmacy_id = 'd0000000-0000-4000-8000-000000000001' and fake;

insert into public.plans (id, patient_id) values
  ('24000000-0000-4000-8000-000000000001', 'd0000000-0000-4000-8000-000000000004');
insert into public.plan_versions
  (id, plan_id, version, status, fasting, approved_by, approving_pharmacy_id, pharmacist_name, licence_number, approved_at, accepted_at)
values (
  '24000000-0000-4000-8000-000000000002', '24000000-0000-4000-8000-000000000001', 1, 'active',
  '{"kind":"not-advised","risk":"incomplete","score":null,"label":"not-advised","templateId":"risk.not-advised","signOff":null,"fastAnyway":null}',
  'd0000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000001', 'Demo Pharmacist', 'demo-licence', now(), now()
);
insert into public.risk_assessments (patient_id, category, reason, case_intake, plan_version_id)
values ('d0000000-0000-4000-8000-000000000004', 'incomplete', 'Synthetic monitoring fixture',
  '{"redFlags":[]}', '24000000-0000-4000-8000-000000000002');

insert into public.alerts (plan_version_id, patient_id, occurred_at, type, level, monitor_slot)
values ('24000000-0000-4000-8000-000000000002', 'd0000000-0000-4000-8000-000000000004',
    now() - interval '35 minutes', 'missedDose', 'amber', 'iftar');
insert into public.band_events (plan_version_id, occurred_at, type, confidence, features, simulated)
values ('24000000-0000-4000-8000-000000000002', now(), 'fall', 1, '{}', true);

commit;
