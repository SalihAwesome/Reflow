-- Shows the patient every medicine they sent. 'medicines' has one entry per sent medicine, in order:
-- the catalog id they confirmed, or null if they could not identify it. A pharmacist's later correction stays
-- out of this list until the plan is approved. The deployed app still reads medicineProductIds.
create or replace function public.patient_waiting_case() returns jsonb
language sql stable security definer set search_path = ''
as $$
  -- Construct a patient projection from risk metadata and catalog ids only.
  -- Pharmacists continue to see the full plan through view_plan.
  select case when version.status is null or version.status = 'draft' then jsonb_build_object(
    'id', assessment.id,
    'status', case when version.status = 'draft' then 'draft' else 'review' end,
    'category', assessment.category,
    'redFlags', assessment.case_intake -> 'redFlags',
    'fastAnyway', assessment.case_intake -> 'fastAnyway',
    'medicineProductIds', assessment.case_intake -> 'medicineProductIds',
    'medicines', coalesce((
      select jsonb_agg(case when coalesce(sent.value ->> 'result', 'confirmed') = 'confirmed'
        then sent.value ->> 'productId' end order by sent.position)
      from reflow_private.patient_case_medicine_details as details
      cross join jsonb_array_elements(details.selections) with ordinality as sent(value, position)
      where details.assessment_id = assessment.id
    ), assessment.case_intake -> 'medicineProductIds')
  ) end
  from public.risk_assessments as assessment
  left join public.plan_versions as version on version.id = assessment.plan_version_id
  where assessment.patient_id = auth.uid() and assessment.case_intake is not null
    and exists (select from public.app_users where id = auth.uid() and role = 'patient')
  order by assessment.assessed_at desc, assessment.id desc limit 1;
$$;
