create function reflow_private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select from public.app_users where id = auth.uid() and role = 'admin');
$$;

create function reflow_private.at_pharmacy(target_pharmacy uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.app_users
    where id = auth.uid() and role = 'pharmacist' and pharmacy_id = target_pharmacy
  );
$$;

create function reflow_private.in_patient_circle(target_patient uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.app_users as viewer
    where viewer.id = auth.uid()
      and ((viewer.role = 'patient' and viewer.id = target_patient)
        or (viewer.role = 'caregiver' and exists (
          select from public.caregiver_links as link
          where link.patient_id = target_patient and link.caregiver_id = viewer.id and link.revoked_at is null
        )))
  );
$$;

create function reflow_private.can_read_patient(target_patient uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select reflow_private.is_admin() or reflow_private.in_patient_circle(target_patient) or exists (
    select from public.patients as patient
    where patient.id = target_patient and reflow_private.at_pharmacy(patient.pharmacy_id)
  );
$$;

create function reflow_private.can_read_version_event(target_version uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select from public.plan_versions as version
    join public.plans as plan on plan.id = version.plan_id
    join public.patients as patient on patient.id = plan.patient_id
    where version.id = target_version and (
      reflow_private.is_admin()
      or reflow_private.at_pharmacy(patient.pharmacy_id)
      or (version.status in ('active', 'ended') and reflow_private.in_patient_circle(patient.id))
    )
  );
$$;

-- Plan lines and alerts carry a patient id for both access checks and foreign keys.
create function reflow_private.require_version_patient() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (
    select from public.plan_versions as version
    join public.plans as plan on plan.id = version.plan_id
    where version.id = new.plan_version_id and plan.patient_id = new.patient_id
  ) then
    raise exception 'Patient does not match the plan version' using errcode = '23514';
  end if;
  return new;
end;
$$;

create trigger plan_lines_require_version_patient before insert or update of plan_version_id, patient_id
  on public.plan_lines for each row execute function reflow_private.require_version_patient();
create trigger alerts_require_version_patient before insert or update of plan_version_id, patient_id
  on public.alerts for each row execute function reflow_private.require_version_patient();

-- Preserve the requirement through draft edits, including label changes.
create function reflow_private.track_prescriber_requirement() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.requires_prescriber := coalesce(new.labels @> array['prescriber'::public.label_id], false)
    or exists (select from public.rules as rule where rule.id = new.rule_id and rule.version = new.rule_version
      and (rule.logic -> 'labels') ? 'prescriber');
  if tg_op = 'UPDATE' then
    new.requires_prescriber := new.requires_prescriber or old.requires_prescriber;
  end if;
  return new;
end;
$$;

create trigger plan_lines_prescriber_requirement before insert or update
  on public.plan_lines for each row execute function reflow_private.track_prescriber_requirement();

create function reflow_private.audit_plan_change() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  row_data record;
  target_plan uuid;
  target_version uuid;
begin
  if tg_op = 'DELETE' then row_data := old;
  else row_data := new;
  end if;

  case tg_table_name
    when 'plans' then target_plan := row_data.id;
    when 'plan_versions' then
      target_plan := row_data.plan_id;
      target_version := row_data.id;
    else
      target_version := row_data.plan_version_id;
      select plan_id into strict target_plan from public.plan_versions where id = target_version;
  end case;

  insert into public.audit_log (actor_id, plan_id, plan_version_id, table_name, row_id, action)
  values (auth.uid(), target_plan, target_version, tg_table_name, row_data.id, lower(tg_op));
  return null;
end;
$$;

create trigger plans_audit after insert or update or delete
  on public.plans for each row execute function reflow_private.audit_plan_change();
create trigger plan_versions_audit after insert or update or delete
  on public.plan_versions for each row execute function reflow_private.audit_plan_change();
create trigger plan_lines_audit after insert or update or delete
  on public.plan_lines for each row execute function reflow_private.audit_plan_change();
create trigger plan_edits_audit after insert or update or delete
  on public.plan_edits for each row execute function reflow_private.audit_plan_change();

revoke execute on all functions in schema reflow_private from public;
grant execute on function reflow_private.is_admin(), reflow_private.at_pharmacy(uuid),
  reflow_private.in_patient_circle(uuid), reflow_private.can_read_patient(uuid),
  reflow_private.can_read_version_event(uuid) to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'pharmacies', 'app_users', 'patients', 'patient_consents', 'caregiver_links', 'medicines',
    'medicine_confirmations', 'risk_assessments', 'risk_factors', 'rules', 'plans', 'plan_versions',
    'plan_lines', 'plan_edits', 'audit_log', 'dose_logs', 'band_summaries', 'band_events', 'tags',
    'tag_bindings', 'tag_events', 'alerts', 'push_subscriptions', 'demo_state'
  ] loop
    execute format('alter table public.%I enable row level security', table_name);
    execute format('revoke all on table public.%I from public, anon, authenticated, service_role', table_name);
    execute format('grant select on table public.%I to authenticated, service_role', table_name);
    if table_name <> 'audit_log' then
      execute format('grant insert, update, delete on table public.%I to service_role', table_name);
    end if;
  end loop;
end;
$$;

create policy pharmacies_select on public.pharmacies for select to authenticated using (
  reflow_private.is_admin() or reflow_private.at_pharmacy(id) or exists (
    select from public.patients as patient where patient.pharmacy_id = pharmacies.id
  )
);
create policy app_users_select on public.app_users for select to authenticated
  using (id = (select auth.uid()) or reflow_private.is_admin());
create policy patients_select on public.patients for select to authenticated
  using (reflow_private.can_read_patient(id));
create policy patient_consents_select on public.patient_consents for select to authenticated
  using (reflow_private.can_read_patient(patient_id));
create policy caregiver_links_select on public.caregiver_links for select to authenticated
  using (reflow_private.is_admin() or reflow_private.can_read_patient(patient_id));
create policy medicines_select on public.medicines for select to authenticated
  using (reflow_private.can_read_patient(patient_id));
create policy medicine_confirmations_select on public.medicine_confirmations for select to authenticated
  using (reflow_private.can_read_patient(patient_id));
create policy risk_assessments_select on public.risk_assessments for select to authenticated
  using (reflow_private.can_read_patient(patient_id));
create policy risk_factors_select on public.risk_factors for select to authenticated using (
  exists (select from public.risk_assessments as assessment where assessment.id = assessment_id)
);
create policy rules_select on public.rules for select to authenticated using (
  exists (select from public.app_users where id = (select auth.uid()) and role in ('pharmacist', 'admin'))
);

-- Staff read plans through view_plan. The patient needs the approved version before accepting it.
create policy plans_select on public.plans for select to authenticated
  using (reflow_private.in_patient_circle(patient_id));
create policy plan_versions_select on public.plan_versions for select to authenticated using (
  status <> 'draft' and exists (select from public.plans as plan where plan.id = plan_id)
);
create policy plan_lines_select on public.plan_lines for select to authenticated using (
  exists (select from public.plan_versions as version where version.id = plan_version_id)
);

create function reflow_private.can_read_console_plan(target_plan uuid) returns boolean
language sql stable security definer set search_path = ''
as $$
  select reflow_private.is_admin() or exists (
    select from public.plans as plan join public.patients as patient on patient.id = plan.patient_id
    where plan.id = target_plan and reflow_private.at_pharmacy(patient.pharmacy_id)
  );
$$;
revoke execute on function reflow_private.can_read_console_plan(uuid) from public;
grant execute on function reflow_private.can_read_console_plan(uuid) to authenticated;

create policy audit_log_select on public.audit_log for select to authenticated
  using (reflow_private.can_read_console_plan(plan_id));
create policy dose_logs_select on public.dose_logs for select to authenticated
  using (reflow_private.can_read_version_event(plan_version_id));
create policy band_summaries_select on public.band_summaries for select to authenticated
  using (reflow_private.can_read_version_event(plan_version_id));
create policy band_events_select on public.band_events for select to authenticated
  using (reflow_private.can_read_version_event(plan_version_id));
create policy tags_select on public.tags for select to authenticated using (
  reflow_private.is_admin() or reflow_private.at_pharmacy(pharmacy_id)
  or exists (select from public.tag_bindings as binding where binding.tag_id = tags.id)
);
create policy tag_bindings_select on public.tag_bindings for select to authenticated
  using (reflow_private.can_read_patient(patient_id));
create policy tag_events_select on public.tag_events for select to authenticated
  using (reflow_private.can_read_version_event(plan_version_id));
create policy alerts_select on public.alerts for select to authenticated
  using (reflow_private.can_read_version_event(plan_version_id));
create policy push_subscriptions_select on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()) or reflow_private.is_admin());
create policy demo_state_select on public.demo_state for select to authenticated using (
  reflow_private.is_admin() or reflow_private.at_pharmacy(pharmacy_id) or exists (
    select from public.patients as patient where patient.pharmacy_id = demo_state.pharmacy_id and patient.fake
  )
);
