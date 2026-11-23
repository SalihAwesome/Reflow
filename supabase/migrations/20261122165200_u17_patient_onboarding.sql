create function reflow_private.onboarding_patient_row(patient public.patients) returns jsonb
language sql immutable strict set search_path = ''
as $$
  select jsonb_build_object(
    'id', patient.id, 'language', patient.language, 'city', patient.city,
    'ageYears', patient.age_years, 'weightKg', patient.weight_kg, 'pharmacyId', patient.pharmacy_id
  );
$$;

create function reflow_private.latest_patient_consent(patient uuid, consent_kind text) returns public.patient_consents
language sql stable set search_path = ''
as $$
  select * from public.patient_consents
  where patient_id = patient and kind = consent_kind
  order by recorded_at desc, id desc limit 1;
$$;

create function reflow_private.onboarding_pharmacies(demo_account boolean)
returns table (id uuid, name text)
language sql stable set search_path = ''
as $$
  select pharmacy.id, pharmacy.name
  from reflow_private.demo_seed as seed
  join public.pharmacies as pharmacy on pharmacy.id = seed.pharmacy_id and pharmacy.fake
  where demo_account and seed.fake;
$$;

create function public.patient_onboarding() returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'accountId', account.id, 'patient', reflow_private.onboarding_patient_row(patient),
    'pharmacies', coalesce((
      select jsonb_agg(to_jsonb(pharmacy) order by pharmacy.name, pharmacy.id)
      from reflow_private.onboarding_pharmacies(account.fake) as pharmacy
    ), '[]'::jsonb),
    'consent', coalesce((reflow_private.latest_patient_consent(account.id, 'onboarding-data')).granted, false),
    'keepPhotos', photo_consent.granted, 'photoConsentId', photo_consent.id,
    'fake', account.fake
  )
  from public.app_users as account
  left join public.patients as patient on patient.id = account.id
  left join lateral reflow_private.latest_patient_consent(account.id, 'box-photo-retention') as photo_consent on true
  where account.id = auth.uid() and account.role = 'patient';
$$;

create function public.save_patient_onboarding(
  profile_language text, profile_city text, profile_age integer, profile_weight numeric,
  selected_pharmacy uuid, data_consent boolean, keep_box_photos boolean, expected_photo_consent uuid,
  expected_patient uuid
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  patient_account public.app_users;
  saved_patient public.patients;
  previous_photo_consent public.patient_consents;
begin
  -- Reset locks the seed before the patient and account rows.
  perform from reflow_private.demo_seed where singleton for share;
  -- Lock the account even when the patient row has not been created yet.
  select * into patient_account from public.app_users
  where id = auth.uid() and role = 'patient' for update;
  if not found or patient_account.id is distinct from expected_patient then
    raise exception 'Only a patient can save their profile' using errcode = '42501';
  end if;

  if profile_language is null or profile_language not in ('en', 'ar')
     or profile_city is distinct from 'Doha' or profile_age is null or profile_age < 0
     or profile_weight is null or profile_weight <= 0 or profile_weight >= 'Infinity'::numeric
     or data_consent is distinct from true or keep_box_photos is null then
    raise exception 'A valid profile and both consent choices are required' using errcode = '22023';
  end if;
  if not exists (select from reflow_private.onboarding_pharmacies(patient_account.fake)
                 where id = selected_pharmacy) then
    raise exception 'Select a pharmacy from the list' using errcode = '22023';
  end if;

  previous_photo_consent := reflow_private.latest_patient_consent(patient_account.id, 'box-photo-retention');
  if previous_photo_consent.granted is distinct from keep_box_photos
     and previous_photo_consent.id is distinct from expected_photo_consent then
    raise exception 'The photo choice changed while this form was open' using errcode = '40001';
  end if;

  insert into public.patients (id, pharmacy_id, language, city, age_years, age_reason, weight_kg, weight_reason, fake)
  values (patient_account.id, selected_pharmacy, profile_language, profile_city,
    profile_age, 'Provided by the patient', profile_weight, 'Provided by the patient', patient_account.fake)
  on conflict (id) do update set pharmacy_id = excluded.pharmacy_id, language = excluded.language,
    city = excluded.city, age_years = excluded.age_years, age_reason = excluded.age_reason,
    weight_kg = excluded.weight_kg, weight_reason = excluded.weight_reason
  returning * into saved_patient;

  if previous_photo_consent.granted is distinct from keep_box_photos then
    -- Align photos still attached to medicines with the patient's new decision.
    -- Approval still owns deletion, so an already-detached photo is never recreated.
    update public.medicines set keep_photo = keep_box_photos
    where patient_id = patient_account.id and photo_path is not null
      and keep_photo is distinct from keep_box_photos;
  end if;

  insert into public.patient_consents (patient_id, kind, granted, recorded_at)
  select patient_account.id, choice.kind, choice.granted, clock_timestamp()
  from (values ('onboarding-data', data_consent), ('box-photo-retention', keep_box_photos)) as choice(kind, granted)
  where (reflow_private.latest_patient_consent(patient_account.id, choice.kind)).granted is distinct from choice.granted;

  return reflow_private.onboarding_patient_row(saved_patient);
end;
$$;

-- A new photo inherits the patient's decision. U04 deletes unkept photos at approval.
create function reflow_private.apply_box_photo_consent() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.photo_path is null then return new; end if;
  if tg_op = 'UPDATE' and new.photo_path is not distinct from old.photo_path then return new; end if;

  -- Serialize with onboarding. An UPDATE already holds the medicine row, so fail
  -- with a retryable lock error if onboarding is updating that patient's photos.
  perform from public.app_users where id = new.patient_id for update nowait;
  new.keep_photo := coalesce(
    (reflow_private.latest_patient_consent(new.patient_id, 'box-photo-retention')).granted, new.keep_photo
  );
  return new;
end;
$$;

create trigger apply_box_photo_consent before insert or update of photo_path on public.medicines
for each row execute function reflow_private.apply_box_photo_consent();

revoke execute on function reflow_private.onboarding_patient_row(public.patients),
  reflow_private.latest_patient_consent(uuid, text), reflow_private.onboarding_pharmacies(boolean),
  reflow_private.apply_box_photo_consent(), public.patient_onboarding(),
  public.save_patient_onboarding(text, text, integer, numeric, uuid, boolean, boolean, uuid, uuid)
from public, anon, authenticated, service_role;
grant execute on function public.patient_onboarding(),
  public.save_patient_onboarding(text, text, integer, numeric, uuid, boolean, boolean, uuid, uuid) to authenticated;
