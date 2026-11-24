-- Synthetic read-only plan example. Load after demo.sql and monitor.sql locally.
\set ON_ERROR_STOP on
begin;
insert into public.medicines (id, patient_id, active_ingredient, missing_reasons)
select '25000000-0000-4000-8000-000000000001', patient.id, 'Fixture medicine',
  '{"product_id":"Synthetic example","strength":"Synthetic example","form":"Synthetic example","frequency":"Synthetic example","photo":"Synthetic example","match_confidence":"Synthetic example"}'
from public.patients as patient where patient.id = 'd0000000-0000-4000-8000-000000000004' and patient.fake;
insert into public.rules (id, version, drug_class, logic, source, status, reason)
values ('u25-synthetic', '1', 'fixture', '{}', 'Synthetic caregiver display fixture', 'clinical-draft', 'Fictional display example');
insert into public.plan_lines (patient_id, plan_version_id, medicine_id, kind, slot, dose_quantity, dose_unit,
  labels, rule_id, rule_version, frequency_source)
values ('d0000000-0000-4000-8000-000000000004', '24000000-0000-4000-8000-000000000002',
  '25000000-0000-4000-8000-000000000001', 'scheduled', 'iftar', 1, 'prescribed-dose',
  '{move}', 'u25-synthetic', '1', 'pharmacist-confirmed');
commit;
