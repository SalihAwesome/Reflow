-- The demo is a saved copy of a few shared accounts and the rows they own.
-- Visitors change those rows, so the copy comes back every night.

-- Parents come first. $1 holds the demo patients and $2 all demo accounts.
-- Tables that are not here cascade from these.
create function reflow_private.demo_rows() returns table (step integer, target regclass, owned text)
language sql stable set search_path = ''
as $$
  values
    (1, 'public.patients'::regclass, 'id = any($1)'),
    (2, 'public.patient_consents', 'patient_id = any($1)'),
    (3, 'public.caregiver_links', 'patient_id = any($1) or caregiver_id = any($2)'),
    (4, 'public.medicines', 'patient_id = any($1)'),
    (5, 'public.medicine_confirmations', 'patient_id = any($1)'),
    (6, 'public.plans', 'patient_id = any($1)'),
    (7, 'public.plan_versions', 'plan_id in (select id from public.plans where patient_id = any($1))'),
    (8, 'public.plan_lines', 'patient_id = any($1)'),
    (9, 'public.plan_edits', 'plan_line_id in (select id from public.plan_lines where patient_id = any($1))'),
    (10, 'public.risk_assessments', 'patient_id = any($1)'),
    (11, 'public.risk_factors', 'assessment_id in (select id from public.risk_assessments where patient_id = any($1))'),
    (12, 'reflow_private.patient_case_medicine_details', 'assessment_id in (select id from public.risk_assessments where patient_id = any($1))'),
    (13, 'reflow_private.red_flag_reviews', 'assessment_id in (select id from public.risk_assessments where patient_id = any($1))'),
    (14, 'reflow_private.patient_scan_intakes', 'patient_id = any($1)'),
    (15, 'public.alerts', 'patient_id = any($1)'),
    (16, 'public.daily_check_ins', 'patient_id = any($1)'),
    (17, 'public.dose_logs', 'plan_version_id in (select version.id from public.plan_versions as version
      join public.plans as plan on plan.id = version.plan_id where plan.patient_id = any($1))'),
    (18, 'public.band_summaries', 'plan_version_id in (select version.id from public.plan_versions as version
      join public.plans as plan on plan.id = version.plan_id where plan.patient_id = any($1))'),
    (19, 'public.band_events', 'plan_version_id in (select version.id from public.plan_versions as version
      join public.plans as plan on plan.id = version.plan_id where plan.patient_id = any($1))'),
    (20, 'public.push_subscriptions', 'user_id = any($2)');
$$;

-- Writes supabase/seed/demo.json. The README has the steps.
create function reflow_private.save_demo(account_ids uuid[]) returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  patient_ids uuid[] := array(select id from public.patients where id = any(account_ids) and fake);
  entry record;
  saved jsonb;
  tables jsonb := '{}';
begin
  for entry in select * from reflow_private.demo_rows() where target <> 'public.push_subscriptions'::regclass order by step loop
    execute format('select jsonb_agg(to_jsonb(entry) order by to_jsonb(entry)::text) from %s as entry where %s', entry.target, entry.owned)
      into saved using patient_ids, account_ids;
    if saved is not null then tables := tables || jsonb_build_object(entry.target::text, saved); end if;
  end loop;
  -- The copy is dated at the first nightly reset after its last alert, so no restored time is in the future.
  return jsonb_build_object('fake', true, 'savedAt', date_trunc('day',
    greatest(now(), (select max(occurred_at) from public.alerts where patient_id = any(patient_ids))), 'UTC') + interval '1 day', 'tables', tables, 'rules', (
    select coalesce(jsonb_agg(to_jsonb(rule) order by rule.id, rule.version), '[]') from public.rules as rule
    where exists (select from public.plan_lines as line
      where line.patient_id = any(patient_ids) and line.rule_id = rule.id and line.rule_version = rule.version)
  ));
end;
$$;

-- The reset puts an old alert back, so it must not notify the pharmacy's staff again.
drop trigger monitor_enqueue on public.alerts;
create trigger monitor_enqueue after insert on public.alerts for each row
  when (current_setting('reflow.restoring_demo', true) is distinct from 'on') execute function reflow_private.monitor_enqueue();

create function reflow_private.restore_demo() returns void
language plpgsql security definer set search_path = ''
as $$
declare
  seed reflow_private.demo_seed;
  account_ids uuid[];
  patient_ids uuid[];
  restored integer;
  shift interval;
  photos jsonb;
  entry record;
  saved jsonb;
  columns text;
  shifted text;
begin
  select * into seed from reflow_private.demo_seed where singleton for update;
  if not found or not seed.snapshot ? 'tables' then
    raise exception 'The demo is not loaded' using errcode = '55000';
  end if;
  perform set_config('reflow.restoring_demo', 'on', true);

  insert into public.pharmacies select * from jsonb_populate_record(null::public.pharmacies, seed.snapshot -> 'pharmacy')
  on conflict (id) do update set name = excluded.name where pharmacies.fake;
  -- The account IDs and open sessions stay.
  insert into public.app_users (id, role, pharmacy_id, display_name, licence_number, fake)
  select id, role, pharmacy_id, display_name, licence_number, true
  from jsonb_populate_recordset(null::public.app_users, seed.snapshot -> 'accounts')
  on conflict (id) do update set display_name = excluded.display_name, licence_number = excluded.licence_number
    where app_users.fake and app_users.role = excluded.role
      and app_users.pharmacy_id is not distinct from excluded.pharmacy_id;
  get diagnostics restored = row_count;
  if restored <> jsonb_array_length(seed.snapshot -> 'accounts') then
    raise exception 'Demo accounts conflict with existing accounts' using errcode = '55000';
  end if;

  -- Only the listed accounts. People who signed up at the demo pharmacy keep their data,
  -- but the shared caregiver account stops following them.
  account_ids := array(select (account ->> 'id')::uuid from jsonb_array_elements(seed.snapshot -> 'accounts') as account);
  patient_ids := array(select id from public.app_users where id = any(account_ids) and role = 'patient');
  -- A visitor's save that already started finishes first, because its foreign keys pass the weaker lock.
  -- The full lock then stops new saves and uploads. Taking it first would deadlock with a check-in.
  perform from public.patients where id = any(patient_ids) order by id for no key update;
  perform from public.plan_versions as version join public.plans as plan on plan.id = version.plan_id
  where plan.patient_id = any(patient_ids) order by version.id for update of version;
  perform from public.patients where id = any(patient_ids) order by id for update;
  perform from public.alerts where patient_id = any(patient_ids) order by id for update;
  -- Deleting a plan or an alert also changes the rows that point at it. Those must all belong to the demo.
  if exists (
    select from public.plan_versions as version join public.plans as plan on plan.id = version.plan_id
    where plan.patient_id = any(patient_ids) and (
      exists (select from public.risk_assessments as linked where linked.plan_version_id = version.id and linked.patient_id <> all(patient_ids))
      or exists (select from public.daily_check_ins as linked where linked.plan_version_id = version.id and linked.patient_id <> all(patient_ids)))
  ) or exists (
    select from public.daily_check_ins as linked join public.alerts as alert on alert.id = linked.alert_id
    where alert.patient_id = any(patient_ids) and linked.patient_id <> all(patient_ids)
  ) then
    raise exception 'Another patient has records that point at demo rows' using errcode = '55000';
  end if;
  -- Keep the paths of visitors' box photos. The next scan on the account deletes the files.
  select jsonb_agg(jsonb_build_object('patient', photo.patient_id, 'path', photo.path)) into photos
  from (
    select patient_id, path from reflow_private.scan_photo_uploads where patient_id = any(patient_ids)
    union select patient_id, photo_path from public.medicines where patient_id = any(patient_ids) and photo_path <> ''
    union select plan.patient_id, pending.photo_path from reflow_private.box_photo_deletions as pending
      join public.plan_versions as version on version.id = pending.plan_version_id
      join public.plans as plan on plan.id = version.plan_id where plan.patient_id = any(patient_ids)
  ) as photo;
  delete from reflow_private.box_photo_deletions where plan_version_id in (
    select version.id from public.plan_versions as version
    join public.plans as plan on plan.id = version.plan_id where plan.patient_id = any(patient_ids)
  );
  for entry in select * from reflow_private.demo_rows() order by step desc loop
    execute format('delete from %s where %s', entry.target, entry.owned) using patient_ids, account_ids;
  end loop;

  insert into public.rules select * from jsonb_populate_recordset(null::public.rules, seed.snapshot -> 'rules')
  on conflict do nothing;
  -- The clock comes first, because an inserted plan records the clock it started on.
  insert into public.demo_state (pharmacy_id, clock_offset_ms, fake)
  values (seed.pharmacy_id, 0, true)
  on conflict (pharmacy_id) do update set clock_offset_ms = 0, updated_at = now();
  -- Saved times move by whole days, so the demo looks recent and a dose keeps its time of day.
  shift := floor(extract(epoch from now() - (seed.snapshot ->> 'savedAt')::timestamptz) / 86400) * interval '1 day';
  for entry in select * from reflow_private.demo_rows() order by step loop
    saved := seed.snapshot -> 'tables' -> entry.target::text;
    continue when saved is null;
    select string_agg(quote_ident(attribute.attname), ', ' order by attribute.attnum),
      string_agg(format(case when attribute.atttypid = 'timestamptz'::regtype then 'entry.%I + $2' else 'entry.%I' end,
        attribute.attname), ', ' order by attribute.attnum)
    into columns, shifted
    from pg_catalog.pg_attribute as attribute
    where attribute.attrelid = entry.target and attribute.attnum > 0 and not attribute.attisdropped
      and saved -> 0 ? attribute.attname::text;
    execute format('insert into %s (%s) select %s from jsonb_populate_recordset(null::%s, $1) as entry',
      entry.target, columns, shifted, entry.target) using saved, shift;
    execute format('select count(*) from %s where %s', entry.target, entry.owned) into restored using patient_ids, account_ids;
    if restored <> jsonb_array_length(saved) then
      raise exception 'The demo holds rows of another account' using errcode = '55000', detail = entry.target::text;
    end if;
  end loop;

  insert into reflow_private.scan_photo_uploads (patient_id, path, expires_at)
  select (photo ->> 'patient')::uuid, photo ->> 'path', now() from jsonb_array_elements(photos) as photo
  where exists (select from public.patients where id = (photo ->> 'patient')::uuid)
  on conflict (path) do nothing;
  perform set_config('reflow.restoring_demo', 'off', true);
end;
$$;

create or replace function public.reset_demo() returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if not reflow_private.is_admin() then
    raise exception 'Only an admin can reset the demo' using errcode = '42501';
  end if;
  perform reflow_private.restore_demo();
end;
$$;

-- tools/load-demo.mjs creates the Auth users and then calls this with the two seed files.
create function public.load_demo(pharmacy jsonb, accounts jsonb, demo jsonb) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if demo -> 'fake' is distinct from 'true' or pharmacy -> 'fake' is distinct from 'true' then
    raise exception 'The demo must be marked fake' using errcode = '22023';
  end if;
  insert into reflow_private.demo_seed (pharmacy_id, snapshot, status, fake)
  values ((pharmacy ->> 'id')::uuid, demo || jsonb_build_object('pharmacy', pharmacy, 'accounts', accounts), 'default', true)
  on conflict (singleton) do update set pharmacy_id = excluded.pharmacy_id, snapshot = excluded.snapshot;
  -- Fictional dates for the demo clock. Live Ramadan dates stay unset.
  insert into reflow_private.ramadan_periods (fake, first_day, last_day)
  values (true, '2027-02-08', '2027-03-08') on conflict (fake) do nothing;
  perform reflow_private.restore_demo();
end;
$$;

revoke execute on function reflow_private.demo_rows(), reflow_private.save_demo(uuid[]), reflow_private.restore_demo(),
  public.load_demo(jsonb, jsonb, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.load_demo(jsonb, jsonb, jsonb) to service_role;

-- 03:00 in Doha. A database without the demo has no row here, so nothing runs.
select cron.schedule('reflow-demo-reset', '0 0 * * *', 'select reflow_private.restore_demo() from reflow_private.demo_seed');
