-- A patient may give a phone number. Only their own pharmacist sees it.

create table reflow_private.patient_phones (
  patient_id uuid primary key references public.patients (id) on delete cascade,
  phone text not null check (phone ~ '^\+?[0-9]{6,15}$')
);
alter table reflow_private.patient_phones enable row level security;
revoke all on reflow_private.patient_phones from public, anon, authenticated, service_role;
create trigger require_open_session before insert on reflow_private.patient_phones
  for each row execute function reflow_private.require_open_session();

create function public.my_phone() returns text
language sql stable security definer set search_path = ''
as $$
  select phone from reflow_private.patient_phones where patient_id = (select auth.uid());
$$;

create function public.set_my_phone(new_phone text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  owner uuid := (select auth.uid());
begin
  -- Every visitor shares the demo accounts, so a real number must not stay on one.
  if reflow_private.is_demo_account(owner) then return 'demo'; end if;
  if not exists (select from public.patients where id = owner) or new_phone is null then return 'invalid'; end if;
  if new_phone = '' then
    delete from reflow_private.patient_phones where patient_id = owner;
  elsif new_phone ~ '^\+?[0-9]{6,15}$' then
    insert into reflow_private.patient_phones (patient_id, phone) values (owner, new_phone)
    on conflict (patient_id) do update set phone = excluded.phone;
  else
    return 'invalid';
  end if;
  return 'saved';
end;
$$;

revoke execute on function public.my_phone(), public.set_my_phone(text) from public, anon, authenticated, service_role;
grant execute on function public.my_phone(), public.set_my_phone(text) to authenticated;

-- The board as before, with the phone number that the patient gave in place of the one of the login.
create or replace function public.monitor_board() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', account.display_name, 'fake', p.fake,
    'phone', (select given.phone from reflow_private.patient_phones as given
      where given.patient_id = p.id and reflow_private.patient_pharmacist(p.id) = (select auth.uid())),
    'email', case when identity.email_confirmed_at is not null then identity.email end,
    'caseId', (select assessment.id from public.risk_assessments as assessment
      join public.plan_versions as version on version.id = assessment.plan_version_id and version.status = 'active'
      where assessment.patient_id = p.id and assessment.case_intake is not null
      order by assessment.assessed_at desc, assessment.id limit 1),
    'hasPlan', exists (select from public.plans as plan join public.plan_versions as version on version.plan_id = plan.id
      where plan.patient_id = p.id and version.status = 'active'),
    'alerts', coalesce((select jsonb_agg(jsonb_build_object('id', entry.id, 'occurredAt', entry.occurred_at, 'type', entry.type,
      'level', entry.level, 'slot', entry.monitor_slot, 'simulated', entry.monitor_simulated, 'status', entry.status,
      'note', (select note.note from reflow_private.monitor_close_notes as note where note.alert_id = entry.id))
      order by entry.occurred_at desc, entry.id) from (
        select * from public.alerts as alert where alert.patient_id = p.id and alert.status = 'open'
        union all
        (select * from public.alerts as alert where alert.patient_id = p.id and alert.status = 'closed'
          order by alert.occurred_at desc limit 10)
      ) as entry), '[]'::jsonb)
  ) order by account.display_name, p.id), '[]'::jsonb)
  from public.patients as p join public.app_users as account on account.id = p.id
  left join auth.users as identity on identity.id = p.id
  where reflow_private.at_pharmacy(p.pharmacy_id)
$$;
