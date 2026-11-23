create function public.patient_plan() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with patient as (
    select p.id, p.city, p.fake, p.pharmacy_id
    from public.patients as p where p.id = (select auth.uid())
  ), versions as (
    select v.*
    from patient as p
    join public.plans as plan on plan.patient_id = p.id
    join public.plan_versions as v on v.plan_id = plan.id
    where v.status = 'active' or (v.status = 'approved' and v.approving_pharmacy_id = p.pharmacy_id)
  ), chosen as (
    (select * from versions where status = 'active' order by accepted_at desc, id limit 1)
    union all
    (select * from versions as v where v.status = 'approved' and not exists (
      select from versions as newer where newer.plan_id = v.plan_id and newer.version > v.version
    ) order by approved_at desc, version desc, id limit 1)
  ), compiled as (
    select v.status, jsonb_build_object(
      'id', v.id, 'version', v.version, 'pharmacist', v.pharmacist_name,
      'lines', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', l.id, 'medicineId', m.id, 'name', coalesce(m.active_ingredient, m.product_id),
          'productId', m.product_id, 'photo', m.keep_photo and m.photo_path is not null,
          'kind', l.kind, 'slot', l.slot, 'timing', l.timing,
          'quantity', l.dose_quantity, 'unit', l.dose_unit
        ) order by l.id)
        from public.plan_lines as l
        join public.medicines as m on (m.id, m.patient_id) = (l.medicine_id, l.patient_id)
        where l.plan_version_id = v.id
      ), '[]'::jsonb)
    ) as body from chosen as v
  )
  select jsonb_build_object(
    'patientId', p.id, 'city', p.city, 'fake', p.fake,
    'active', (select body from compiled where status = 'active'),
    'approved', (select body from compiled where status = 'approved')
  ) from patient as p
$$;

create function public.patient_plan_photo(medicine_id uuid) returns text
language sql stable security invoker set search_path = ''
as $$
  select m.photo_path from public.medicines as m
  join public.patients as p on p.id = m.patient_id
  where m.id = patient_plan_photo.medicine_id and m.patient_id = (select auth.uid())
    and m.keep_photo and exists (
      select from public.plan_lines as l
      join public.plan_versions as v on v.id = l.plan_version_id
      where l.patient_id = p.id and l.medicine_id = m.id
        and (v.status = 'active' or (v.status = 'approved' and v.approving_pharmacy_id = p.pharmacy_id))
    )
$$;

create policy box_photo_patient_read on storage.objects for select to authenticated
using (bucket_id = 'box-photos' and exists (
  select from public.medicines as m
  where m.photo_path = objects.name and m.photo_path = public.patient_plan_photo(m.id)
));

revoke execute on function public.patient_plan(), public.patient_plan_photo(uuid) from public, anon, authenticated, service_role;
grant execute on function public.patient_plan(), public.patient_plan_photo(uuid) to authenticated;

alter publication supabase_realtime add table public.plan_versions;
