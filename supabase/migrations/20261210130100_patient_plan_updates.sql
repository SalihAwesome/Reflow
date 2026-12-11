create function public.patient_plan_updates_allowed() returns boolean
language sql stable security invoker set search_path = ''
as $$
  select exists (
    select from public.patients as patient
    join public.app_users as account on account.id = patient.id and account.role = 'patient'
    where patient.id = (select auth.uid())
  );
$$;

revoke execute on function public.patient_plan_updates_allowed() from public, anon, authenticated, service_role;
grant execute on function public.patient_plan_updates_allowed() to authenticated;
