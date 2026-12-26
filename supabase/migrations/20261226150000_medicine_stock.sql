-- How many units of a medicine the patient has left. The released app keeps working: record_daily_dose takes the same
-- arguments and gives the same answers.

alter table public.dose_logs add column medicine_id uuid references public.medicines (id) on delete set null;
create index dose_logs_medicine on public.dose_logs (medicine_id);

create table reflow_private.medicine_stock (
  patient_id uuid not null references public.patients (id) on delete cascade,
  -- A count belongs to a product and strength, so a new plan keeps it. A medicine without a product id stands for itself.
  product text not null,
  strength text not null default '',
  units numeric not null check (units between 0 and 100000),
  per_dose numeric not null check (per_dose between 0.5 and 1000),
  -- On the account's own clock, like the times of its doses.
  counted_at timestamptz not null,
  primary key (patient_id, product, strength)
);
alter table reflow_private.medicine_stock enable row level security;
revoke all on reflow_private.medicine_stock from public, anon, authenticated, service_role;

-- The medicines with a time in the active plan.
create function reflow_private.stock_medicines(owner uuid)
returns table (medicine_id uuid, product text, strength text, name text, doses_per_day integer)
language sql stable security definer set search_path = ''
as $$
  select (array_agg(medicine.id order by medicine.id))[1], coalesce(medicine.product_id, medicine.id::text),
    coalesce(medicine.strength, ''), min(coalesce(medicine.active_ingredient, medicine.product_id, '')), count(*)::integer
  from public.medicines as medicine
  join public.plan_lines as line on line.medicine_id = medicine.id and line.kind = 'scheduled'
  join public.plan_versions as version on version.id = line.plan_version_id and version.status = 'active'
  where medicine.patient_id = owner
  group by 2, 3;
$$;

create function public.medicine_stock() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('medicineId', entry.medicine_id, 'name', entry.name,
    'strength', nullif(entry.strength, ''), 'perDose', stock.per_dose, 'left', remaining.units,
    'dosesPerDay', entry.doses_per_day, 'daysLeft', floor(remaining.units / (stock.per_dose * entry.doses_per_day)),
    'countedAt', stock.counted_at) order by entry.name, entry.strength, entry.medicine_id), '[]'::jsonb)
  from reflow_private.stock_medicines((select auth.uid())) as entry
  left join reflow_private.medicine_stock as stock
    on stock.patient_id = (select auth.uid()) and stock.product = entry.product and stock.strength = entry.strength
  -- Counted from the doses, so an undo, a changed answer or a dose that arrives late needs nothing else.
  left join lateral (
    select greatest(stock.units - stock.per_dose * count(*), 0) as units
    from public.dose_logs as log
    join public.medicines as medicine on medicine.id = log.medicine_id
    where medicine.patient_id = stock.patient_id and coalesce(medicine.product_id, medicine.id::text) = stock.product
      and coalesce(medicine.strength, '') = stock.strength and log.status = 'taken' and log.taken_at > stock.counted_at
  ) as remaining on stock.patient_id is not null;
$$;

create function public.set_medicine_stock(medicine uuid, units numeric, per_dose numeric) returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  owner uuid := (select auth.uid());
  entry record;
  moved bigint;
begin
  select known.product, known.strength into entry
  from reflow_private.stock_medicines(owner) as known
  join public.medicines as picked on coalesce(picked.product_id, picked.id::text) = known.product
    and coalesce(picked.strength, '') = known.strength
  where picked.id = set_medicine_stock.medicine and picked.patient_id = owner;
  if not found then return false; end if;

  if set_medicine_stock.units is null then
    delete from reflow_private.medicine_stock as stock
    where stock.patient_id = owner and stock.product = entry.product and stock.strength = entry.strength;
    return true;
  end if;
  -- Halves are the smallest part. "is not true" also refuses a missing amount.
  if (set_medicine_stock.units between 0 and 100000 and mod(set_medicine_stock.units * 2, 1) = 0
    and set_medicine_stock.per_dose between 0.5 and 1000 and mod(set_medicine_stock.per_dose * 2, 1) = 0) is not true
  then return false; end if;

  select state.clock_offset_ms into moved from public.demo_state as state
  join public.patients as patient on patient.pharmacy_id = state.pharmacy_id and patient.fake
  where patient.id = owner;
  insert into reflow_private.medicine_stock (patient_id, product, strength, units, per_dose, counted_at)
  values (owner, entry.product, entry.strength, set_medicine_stock.units, set_medicine_stock.per_dose,
    clock_timestamp() + coalesce(moved, 0) * interval '1 millisecond')
  on conflict (patient_id, product, strength) do update
    set units = excluded.units, per_dose = excluded.per_dose, counted_at = excluded.counted_at;
  return true;
end;
$$;

-- The same as before, and it notes which medicine the dose was.
create or replace function public.record_daily_dose(
  owner_id uuid, version_id uuid, line_id uuid, occurrence_id uuid, recorded_at timestamptz, new_status text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  dose_medicine uuid;
begin
  if new_status is null or new_status not in ('taken', 'not-taken')
    or not reflow_private.lock_daily_version(owner_id, version_id)
  then return false; end if;
  select line.medicine_id into dose_medicine from public.plan_lines as line
  where line.id = line_id and line.plan_version_id = version_id and line.kind = 'scheduled';
  if not found then return false; end if;

  insert into public.dose_logs as log (plan_version_id, dose_id, occurred_at, status, source, taken_at, medicine_id)
  values (version_id, occurrence_id::text, recorded_at, new_status, 'patient',
    case when new_status = 'taken' then recorded_at end, dose_medicine)
  on conflict (plan_version_id, dose_id) do update
    set occurred_at = excluded.occurred_at, status = excluded.status, source = excluded.source, taken_at = excluded.taken_at,
      medicine_id = excluded.medicine_id
    where log.status is distinct from excluded.status;

  if new_status = 'taken' then
    -- occurred_at is the end of the dose's window. A dose taken after it was late, and its alert stays open.
    with solved as (
      update public.alerts as alert
      set status = 'closed', closed_at = greatest(now(), alert.occurred_at), closed_by = owner_id
      where alert.plan_version_id = version_id and alert.monitor_dose_id = occurrence_id
        and alert.type = 'missedDose' and alert.status = 'open' and alert.occurred_at > recorded_at
      returning alert.id
    ), noted as (
      -- The board shows this code as a sentence in the pharmacist's language.
      insert into reflow_private.monitor_close_notes (alert_id, note) select solved.id, 'sent-late' from solved
    )
    -- The patient keeps seeing a closed alert until they acknowledge it, and this one has nothing left to say.
    insert into reflow_private.monitor_acknowledgements (alert_id) select solved.id from solved on conflict do nothing;
  else
    perform reflow_private.reopen_sent_late(version_id, occurrence_id);
  end if;
  return true;
end;
$$;

revoke execute on function reflow_private.stock_medicines(uuid), public.medicine_stock(),
  public.set_medicine_stock(uuid, numeric, numeric) from public, anon, authenticated, service_role;
grant execute on function public.medicine_stock(), public.set_medicine_stock(uuid, numeric, numeric) to authenticated;

-- An admin can move the demo clock ahead, and the nightly reset puts it back. A count of that day would then lie in the future
-- and later doses would not lower it.
select cron.schedule('reflow-stock-clock', '5 0 * * *',
  'update reflow_private.medicine_stock set counted_at = clock_timestamp() where counted_at > clock_timestamp()');
