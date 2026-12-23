-- A phone without internet sends its doses later. By then the minute job can have reported the dose as missed.
-- The job never reports a dose that was taken in time, so the record that arrives late has to close that alert.
-- The app that is live before this release keeps working: the arguments and the result are the same.
create or replace function public.record_daily_dose(
  owner_id uuid, version_id uuid, line_id uuid, occurrence_id uuid, recorded_at timestamptz, new_status text
) returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if new_status is null or new_status not in ('taken', 'not-taken')
    or not reflow_private.lock_daily_version(owner_id, version_id)
    or not exists (select from public.plan_lines as line
      where line.id = line_id and line.plan_version_id = version_id and line.kind = 'scheduled')
  then return false; end if;

  insert into public.dose_logs as log (plan_version_id, dose_id, occurred_at, status, source, taken_at)
  values (version_id, occurrence_id::text, recorded_at, new_status, 'patient',
    case when new_status = 'taken' then recorded_at end)
  on conflict (plan_version_id, dose_id) do update
    set occurred_at = excluded.occurred_at, status = excluded.status, source = excluded.source, taken_at = excluded.taken_at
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
  end if;
  return true;
end;
$$;
