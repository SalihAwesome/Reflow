create schema reflow_private;
revoke all on schema reflow_private from public;

create type public.app_role as enum ('patient', 'caregiver', 'pharmacist', 'admin');
create type public.plan_status as enum ('draft', 'approved', 'active', 'ended');
create type public.line_kind as enum ('scheduled', 'unscheduled', 'waiting-for-prescriber');
create type public.slot_id as enum ('suhoor', 'iftar', 'night');
create type public.label_id as enum ('move', 'adjust', 'prescriber', 'not-advised');
create type public.frequency_source as enum ('patient-entered', 'pharmacist-confirmed');
create type public.risk_category as enum ('low', 'moderate', 'high', 'incomplete');
create type public.rule_status as enum ('verified', 'clinical-draft');
create type public.alert_level as enum ('red', 'amber', 'green');

create table public.pharmacies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (btrim(name) <> ''),
  fake boolean not null default false
);

create table public.app_users (
  id uuid primary key references auth.users (id) on delete restrict,
  role public.app_role not null,
  pharmacy_id uuid references public.pharmacies (id) on delete restrict,
  display_name text not null check (btrim(display_name) <> ''),
  licence_number text,
  fake boolean not null default false,
  check ((role = 'pharmacist') = (pharmacy_id is not null)),
  check ((role = 'pharmacist') = (licence_number is not null)),
  check (licence_number is null or btrim(licence_number) <> '')
);
create index app_users_pharmacy on public.app_users (pharmacy_id);

create table public.patients (
  id uuid primary key references public.app_users (id) on delete restrict,
  pharmacy_id uuid references public.pharmacies (id) on delete restrict,
  language text not null check (language in ('en', 'ar')),
  city text not null check (btrim(city) <> ''),
  conditions text[] not null default '{}',
  age_years integer check (age_years >= 0),
  age_reason text not null default 'Age not recorded',
  weight_kg numeric check (weight_kg > 0),
  weight_reason text not null default 'Weight not recorded',
  fake boolean not null default false
);
create index patients_pharmacy on public.patients (pharmacy_id);

create table public.patient_consents (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  kind text not null check (btrim(kind) <> ''),
  granted boolean not null,
  recorded_at timestamptz not null default now()
);
create index patient_consents_patient_kind_time on public.patient_consents (patient_id, kind, recorded_at desc);

create table public.caregiver_links (
  caregiver_id uuid not null references public.app_users (id) on delete restrict,
  patient_id uuid not null references public.patients (id) on delete restrict,
  linked_at timestamptz not null default now(),
  revoked_at timestamptz check (revoked_at >= linked_at),
  primary key (patient_id, caregiver_id),
  check (patient_id <> caregiver_id)
);
create index caregiver_links_caregiver on public.caregiver_links (caregiver_id);

create table public.medicines (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  product_id text,
  active_ingredient text,
  strength text,
  form text,
  times_per_day integer check (times_per_day > 0),
  frequency_source public.frequency_source,
  photo_path text,
  keep_photo boolean not null default false,
  match_confidence numeric check (match_confidence between 0 and 1),
  missing_reasons jsonb not null check (jsonb_typeof(missing_reasons) = 'object'),
  unique (id, patient_id),
  check ((times_per_day is null) = (frequency_source is null)),
  check (product_id is not null or coalesce(btrim(missing_reasons ->> 'product_id'), '') <> ''),
  check (active_ingredient is not null or coalesce(btrim(missing_reasons ->> 'active_ingredient'), '') <> ''),
  check (strength is not null or coalesce(btrim(missing_reasons ->> 'strength'), '') <> ''),
  check (form is not null or coalesce(btrim(missing_reasons ->> 'form'), '') <> ''),
  check (times_per_day is not null or coalesce(btrim(missing_reasons ->> 'frequency'), '') <> ''),
  check (photo_path is not null or coalesce(btrim(missing_reasons ->> 'photo'), '') <> ''),
  check (match_confidence is not null or coalesce(btrim(missing_reasons ->> 'match_confidence'), '') <> '')
);
create index medicines_patient on public.medicines (patient_id);

create table public.medicine_confirmations (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null,
  medicine_id uuid not null,
  recorded_at timestamptz not null default clock_timestamp(),
  product_id text,
  confirmed_at timestamptz,
  reason text,
  foreign key (medicine_id, patient_id) references public.medicines (id, patient_id) on delete restrict,
  check ((product_id is not null and confirmed_at is not null and reason is null)
      or (product_id is null and confirmed_at is null and coalesce(btrim(reason), '') <> ''))
);
create index medicine_confirmations_medicine on public.medicine_confirmations (medicine_id, patient_id, recorded_at desc);
create index medicine_confirmations_patient on public.medicine_confirmations (patient_id);

create table public.risk_assessments (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  assessed_at timestamptz not null default now(),
  category public.risk_category not null,
  score numeric,
  reason text,
  check ((category = 'incomplete' and score is null and coalesce(btrim(reason), '') <> '')
      or (category <> 'incomplete' and score is not null and reason is null))
);
create index risk_assessments_patient_time on public.risk_assessments (patient_id, assessed_at desc);

create table public.risk_factors (
  assessment_id uuid not null references public.risk_assessments (id) on delete restrict,
  factor_id text not null,
  points numeric not null,
  primary key (assessment_id, factor_id)
);

create table public.rules (
  id text not null check (btrim(id) <> ''),
  version text not null check (btrim(version) <> ''),
  drug_class text not null check (btrim(drug_class) <> ''),
  logic jsonb not null,
  source text not null check (btrim(source) <> ''),
  status public.rule_status not null,
  reviewer text,
  reason text,
  primary key (id, version),
  check ((status = 'verified' and coalesce(btrim(reviewer), '') <> '' and reason is null)
      or (status = 'clinical-draft' and reviewer is null and coalesce(btrim(reason), '') <> ''))
);

create table public.plans (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null references public.patients (id) on delete restrict,
  created_at timestamptz not null default now(),
  unique (id, patient_id)
);
create index plans_patient on public.plans (patient_id);

create table public.plan_versions (
  id uuid primary key default gen_random_uuid(),
  plan_id uuid not null references public.plans (id) on delete restrict,
  version integer not null check (version > 0),
  status public.plan_status not null default 'draft',
  -- FastingAdvice is a tagged document with typed template parameters and no console notes.
  fasting jsonb not null check (jsonb_typeof(fasting) = 'object'),
  created_at timestamptz not null default now(),
  approved_by uuid references public.app_users (id) on delete restrict,
  approving_pharmacy_id uuid references public.pharmacies (id) on delete restrict,
  pharmacist_name text,
  licence_number text,
  approved_at timestamptz,
  accepted_at timestamptz,
  ended_at timestamptz,
  unique (plan_id, version),
  unique (id, plan_id),
  check ((status = 'draft' and approved_by is null and approving_pharmacy_id is null
      and pharmacist_name is null and licence_number is null and approved_at is null)
    or (status <> 'draft' and approved_by is not null and approving_pharmacy_id is not null
      and coalesce(btrim(pharmacist_name), '') <> '' and coalesce(btrim(licence_number), '') <> '' and approved_at is not null)),
  check ((status in ('active', 'ended')) = (accepted_at is not null)),
  check ((status = 'ended') = (ended_at is not null)),
  check (accepted_at >= approved_at and ended_at >= accepted_at or ended_at is null and (accepted_at >= approved_at or accepted_at is null))
);
create unique index one_active_version_per_plan on public.plan_versions (plan_id) where status = 'active';
create index plan_versions_approver on public.plan_versions (approved_by);
create index plan_versions_approving_pharmacy on public.plan_versions (approving_pharmacy_id);

create table public.plan_lines (
  id uuid primary key default gen_random_uuid(),
  patient_id uuid not null,
  plan_version_id uuid not null references public.plan_versions (id) on delete restrict,
  medicine_id uuid not null,
  kind public.line_kind not null,
  slot public.slot_id,
  dose_quantity numeric check (dose_quantity > 0),
  dose_unit text check (btrim(dose_unit) <> ''),
  labels public.label_id[],
  rule_id text,
  rule_version text,
  reason text,
  warning_template_ids text[] not null default '{}',
  frequency_source public.frequency_source,
  signed_by uuid references public.app_users (id) on delete restrict,
  signed_by_name text,
  signed_at timestamptz,
  requires_prescriber boolean not null default false,
  prescriber_name text check (btrim(prescriber_name) <> ''),
  prescriber_recorded_by uuid references public.app_users (id) on delete restrict,
  prescriber_recorded_by_name text,
  prescriber_recorded_at timestamptz,
  unique (id, plan_version_id),
  foreign key (medicine_id, patient_id) references public.medicines (id, patient_id) on delete restrict,
  foreign key (rule_id, rule_version) references public.rules (id, version) match full on delete restrict,
  check (labels is null or array_position(labels, null) is null),
  check ((signed_by is null and signed_by_name is null and signed_at is null)
      or (signed_by is not null and coalesce(btrim(signed_by_name), '') <> '' and signed_at is not null)),
  check ((prescriber_name is null and prescriber_recorded_by is null
      and prescriber_recorded_by_name is null and prescriber_recorded_at is null)
    or (prescriber_name is not null and kind = 'scheduled' and prescriber_recorded_by is not null
      and coalesce(btrim(prescriber_recorded_by_name), '') <> '' and prescriber_recorded_at is not null)),
  check (kind <> 'scheduled' or not requires_prescriber or prescriber_name is not null),
  check ((kind = 'scheduled' and slot is not null and dose_quantity is not null and dose_unit is not null
      and labels is not null and cardinality(labels) > 0 and rule_id is not null and reason is null and frequency_source is not null)
    or (kind = 'unscheduled' and slot is null and dose_quantity is null and dose_unit is null
      and labels is null and rule_id is null and coalesce(btrim(reason), '') <> '' and frequency_source is null)
    or (kind = 'waiting-for-prescriber' and slot is null and dose_quantity is null and dose_unit is null
      and labels is not null and labels[1] is not distinct from 'prescriber'::public.label_id
      and rule_id is not null and reason is not distinct from 'rule-escalates-to-prescriber' and frequency_source is null))
);
create index plan_lines_version on public.plan_lines (plan_version_id);
create index plan_lines_medicine on public.plan_lines (medicine_id, patient_id);
create index plan_lines_rule on public.plan_lines (rule_id, rule_version);
create index plan_lines_signer on public.plan_lines (signed_by);
create index plan_lines_prescriber_recorder on public.plan_lines (prescriber_recorded_by);

create table public.plan_edits (
  id uuid primary key default gen_random_uuid(),
  plan_version_id uuid not null,
  plan_line_id uuid not null,
  pharmacist_id uuid not null references public.app_users (id) on delete restrict,
  previous_value jsonb not null,
  new_value jsonb not null,
  note text,
  edited_at timestamptz not null default clock_timestamp(),
  foreign key (plan_line_id, plan_version_id) references public.plan_lines (id, plan_version_id) on delete restrict
);
create index plan_edits_version_time on public.plan_edits (plan_version_id, edited_at);
create index plan_edits_line on public.plan_edits (plan_line_id);
create index plan_edits_pharmacist on public.plan_edits (pharmacist_id);

create table public.audit_log (
  id bigint generated always as identity primary key,
  actor_id uuid,
  plan_id uuid not null,
  plan_version_id uuid,
  table_name text not null,
  row_id uuid not null,
  action text not null check (action in ('insert', 'update', 'delete', 'view_plan')),
  occurred_at timestamptz not null default clock_timestamp()
);
-- An audit entry outlives the deleted row and records identifiers without clinical values.
create index audit_log_plan_time on public.audit_log (plan_id, occurred_at desc);

create table public.dose_logs (
  id uuid primary key default gen_random_uuid(),
  plan_version_id uuid not null references public.plan_versions (id) on delete restrict,
  dose_id text not null check (btrim(dose_id) <> ''),
  occurred_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'taken', 'not-taken')),
  source text check (source in ('tag', 'patient')),
  taken_at timestamptz,
  inferred_at timestamptz,
  unique (plan_version_id, dose_id),
  check ((status = 'pending' and source is null and taken_at is null)
      or (status = 'taken' and source is not null and taken_at is not null)
      or (status = 'not-taken' and source is not distinct from 'patient' and taken_at is null)),
  check (source is distinct from 'tag' or (inferred_at is not null and inferred_at = taken_at))
);

create table public.band_summaries (
  id uuid primary key default gen_random_uuid(),
  plan_version_id uuid not null references public.plan_versions (id) on delete restrict,
  occurred_at timestamptz not null,
  tremor_share numeric not null,
  tremor_minutes numeric not null,
  heart_rate numeric,
  heart_rate_reason text not null default 'Heart rate not recorded',
  skin_conductance_responses integer not null,
  activity numeric not null,
  battery_percent numeric not null check (battery_percent between 0 and 100),
  simulated boolean not null
);
create index band_summaries_version_time on public.band_summaries (plan_version_id, occurred_at);

create table public.band_events (
  id uuid primary key default gen_random_uuid(),
  plan_version_id uuid not null references public.plan_versions (id) on delete restrict,
  occurred_at timestamptz not null,
  type text not null check (type in ('sleep', 'sos', 'fall', 'doseBuzz', 'heartRateTooLow',
    'lowSugarWarning', 'wearingOff', 'seizure', 'shortSleep', 'doseFired', 'longBuzz')),
  confidence numeric not null check (confidence between 0 and 1),
  features jsonb not null check (jsonb_typeof(features) = 'object'),
  simulated boolean not null
);
create index band_events_version_time on public.band_events (plan_version_id, occurred_at);

create table public.tags (
  id uuid primary key default gen_random_uuid(),
  pharmacy_id uuid not null references public.pharmacies (id) on delete restrict,
  name text not null check (btrim(name) <> ''),
  fake boolean not null default false
);
create index tags_pharmacy on public.tags (pharmacy_id);

create table public.tag_bindings (
  tag_id uuid primary key references public.tags (id) on delete restrict,
  patient_id uuid not null,
  medicine_id uuid not null unique,
  bound_at timestamptz not null default now(),
  foreign key (medicine_id, patient_id) references public.medicines (id, patient_id) on delete restrict
);
create index tag_bindings_patient on public.tag_bindings (patient_id);

create table public.tag_events (
  id uuid primary key default gen_random_uuid(),
  plan_version_id uuid not null references public.plan_versions (id) on delete restrict,
  tag_id uuid not null references public.tags (id) on delete restrict,
  occurred_at timestamptz not null,
  type text not null check (type in ('pickup', 'wrongBoxPickup'))
);
create index tag_events_version_time on public.tag_events (plan_version_id, occurred_at);
create index tag_events_tag on public.tag_events (tag_id);

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  plan_version_id uuid not null references public.plan_versions (id) on delete restrict,
  patient_id uuid not null references public.patients (id) on delete restrict,
  occurred_at timestamptz not null,
  type text not null check (type in ('sos', 'fall', 'seizure', 'glucoseOutOfRange', 'breakFastOutOfRange',
    'lowSugarWarning', 'heartRateTooLow', 'wearingOff', 'missedDose', 'breakFastNoReading', 'wrongBoxPickup', 'lateDose')),
  level public.alert_level not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  closed_at timestamptz check (closed_at >= occurred_at),
  closed_by uuid references public.app_users (id) on delete restrict,
  check ((status = 'open' and closed_at is null and closed_by is null)
      or (status = 'closed' and closed_at is not null and closed_by is not null))
);
create index alerts_version on public.alerts (plan_version_id);
create index alerts_patient_status_time on public.alerts (patient_id, status, occurred_at desc);
create index alerts_closer on public.alerts (closed_by);

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.app_users (id) on delete restrict,
  endpoint text not null unique,
  p256dh text not null,
  auth_secret text not null,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user on public.push_subscriptions (user_id);

create table public.demo_state (
  pharmacy_id uuid primary key references public.pharmacies (id) on delete restrict,
  clock_offset_ms bigint not null default 0,
  updated_at timestamptz not null default now()
);
