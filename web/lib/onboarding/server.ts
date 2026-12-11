import 'server-only';

import { cache } from 'react';
import { z } from 'zod';
import slots from '../../generated/shared/slots.json';
import { demoDay } from '../clock/handlers';
import { wallTime } from '../clock';
import { parseUtcTime } from '../contracts';
import { dohaTimetable, fastingWindow, timetableTimeZone } from '../engine/fasting-window';
import { readSupabaseAccessToken, requestSupabase } from '../supabase/session';
import {
  onboardingAccount, onboardingInput, savedPatient, type OnboardingState, type SaveResult, type WindowPreview,
} from './model';

const postgrestError = z.object({ code: z.string() });

function windowPreview(fake: boolean): WindowPreview {
  const city = dohaTimetable.city;
  const date = fake ? demoDay.date : new Intl.DateTimeFormat('sv-SE', {
    timeZone: timetableTimeZone(city), year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(wallTime());

  try {
    const window = fastingWindow(city, date);
    const suhoor = Date.parse(window.nextFajr) - slots.suhoorFallbackMinutes.value * 60_000;
    return {
      kind: 'ready', date: window.date, iftar: window.maghrib,
      suhoor: parseUtcTime(new Date(suhoor).toISOString()), unverified: window.status === 'unverified',
    };
  } catch {
    return { kind: 'unavailable' };
  }
}

export const loadOnboarding = cache(async (): Promise<OnboardingState> => {
  const token = await readSupabaseAccessToken();
  if (!token) return { kind: 'sign-in' };
  try {
    const response = await requestSupabase('/rest/v1/rpc/patient_onboarding', {}, token);
    if (response.status === 401) return { kind: 'sign-in' };
    if (!response.ok) return { kind: 'unavailable' };
    const account = onboardingAccount.nullable().parse(await response.json());
    if (!account) return { kind: 'forbidden' };
    return { kind: 'ready', ...account, window: windowPreview(account.fake) };
  } catch {
    return { kind: 'unavailable' };
  }
});

export async function saveOnboarding(input: unknown): Promise<SaveResult> {
  const parsed = onboardingInput.safeParse(input);
  if (!parsed.success) return { kind: 'invalid' };
  const token = await readSupabaseAccessToken();
  if (!token) return { kind: 'sign-in' };
  const profile = parsed.data;
  try {
    const response = await requestSupabase('/rest/v1/rpc/save_patient_onboarding', {
      profile_language: profile.language, profile_city: profile.city,
      profile_sex: profile.sex, profile_age: profile.ageYears, profile_weight: profile.weightKg, selected_pharmacy: profile.pharmacyId,
      data_consent: profile.consent, keep_box_photos: profile.keepPhotos,
      expected_photo_consent: profile.photoConsentId, expected_patient: profile.accountId,
    }, token);
    if (response.status === 401 || response.status === 403) return { kind: 'sign-in' };
    if (!response.ok) {
      const error = postgrestError.safeParse(await response.json());
      if (error.success && error.data.code === '40001') return { kind: 'conflict' };
      return { kind: response.status === 400 ? 'invalid' : 'unavailable' };
    }
    return { kind: 'saved', patient: savedPatient.parse(await response.json()) };
  } catch {
    return { kind: 'unavailable' };
  }
}
