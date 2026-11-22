-- Apply the offset only for fake accounts attached to the seeded demo pharmacy.
-- Global administrators can operate the panel but do not receive its offset.
create function reflow_private.can_read_demo_clock(target_pharmacy uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from reflow_private.demo_seed as seed
    join public.pharmacies as pharmacy on pharmacy.id = seed.pharmacy_id and pharmacy.fake
    join public.app_users as viewer on viewer.id = auth.uid()
    where seed.pharmacy_id = target_pharmacy
      and (viewer.role = 'admin' or (viewer.fake and (
        (viewer.role = 'pharmacist' and viewer.pharmacy_id = target_pharmacy)
        or exists (
          select from public.patients as patient
          where patient.pharmacy_id = target_pharmacy and patient.fake
            and reflow_private.in_patient_circle(patient.id)
        )
      )))
  );
$$;

revoke execute on function reflow_private.can_read_demo_clock(uuid) from public, anon, authenticated, service_role;
grant execute on function reflow_private.can_read_demo_clock(uuid) to authenticated;

drop policy demo_state_select on public.demo_state;
create policy demo_state_select on public.demo_state for select to authenticated
using (fake and reflow_private.can_read_demo_clock(pharmacy_id));

create function public.clock_account() returns jsonb
language sql stable security invoker set search_path = ''
as $$
  select jsonb_build_object(
    'role', viewer.role,
    'demo', (
      select jsonb_build_object('pharmacyId', state.pharmacy_id, 'offsetMs', state.clock_offset_ms)
      from public.demo_state as state
    )
  )
  from public.app_users as viewer
  where viewer.id = auth.uid();
$$;

create function public.set_demo_clock_offset(offset_ms bigint) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  demo_pharmacy uuid;
begin
  if not reflow_private.is_admin() then
    raise exception 'Only an admin can change the demo clock' using errcode = '42501';
  end if;

  -- Serialize jumps with U04's reset_demo(), which locks the same seed row.
  select pharmacy_id into demo_pharmacy
  from reflow_private.demo_seed where singleton for update;

  update public.demo_state as state
  set clock_offset_ms = offset_ms, updated_at = clock_timestamp()
  where state.pharmacy_id = demo_pharmacy and state.fake
    and exists (select from public.pharmacies where id = demo_pharmacy and fake);
  if not found then
    raise exception 'Demo pharmacy is not seeded' using errcode = '55000';
  end if;
end;
$$;

revoke execute on function public.clock_account(), public.set_demo_clock_offset(bigint)
  from public, anon, authenticated, service_role;
grant execute on function public.clock_account(), public.set_demo_clock_offset(bigint) to authenticated;

alter publication supabase_realtime add table public.demo_state;
