# Product

<!-- impeccable:product-schema 1 -->

Facts below come from the repository README, the code, and earlier work with the owner. The owner asked for the redesign without an interview, so nothing here was confirmed in a question round.

## Platform

web

## Users

- Patients in Qatar who fast during Ramadan and take daily medicine, especially for diabetes, Parkinson's disease, or epilepsy. Many are older. They use a phone, often in Arabic.
- Family caregivers who follow an elderly parent's doses from their own phone.
- Pharmacists who review and approve fasting plans on a desktop console.

## Product Purpose

Fasting moves every dose to a new time. Reflow reads the patient's medicine boxes from photos, drafts a fasting schedule from fixed medical rules, and sends it to a pharmacist to approve. The app then counts down to each dose, and the phone and the Reflow Band buzz at dose time. The band watches for signs of trouble during the fasting day and alerts the patient, the family, and the pharmacist. Success means the patient takes each dose at the approved time and breaks the fast when a safety rule says so.

## Positioning

The schedule is built around the fasting day (suhoor, the fast, iftar, the night), and a pharmacist approves every plan. AI only reads the medicine boxes and never decides a dose.

## Operating Context

- The patient day runs in order from suhoor to iftar to night. Times follow the Doha prayer timetable.
- Patients check the app many times a day, often in a hurry before suhoor or at iftar.
- Pharmacists work through a review queue, one case at a time, and watch a monitoring board.
- The hackathon demo runs on a demo clock set inside the demo Ramadan (February 2027) with fake accounts.

## Capabilities and Constraints

- Next.js app in `web/` with Arabic (right to left) and English routes.
- Screens: Home, Plan, Daily log, Band, Profile, Scan, Health questions, Draft, Alerts, Caregiver, and the pharmacist Console with Monitoring, Reports, Band, and Demo pages.
- Plan labels: keep, move, adjust, prescriber, unscheduled. Safety states: green, amber, red.
- Demo and simulated data must always carry a visible label.
- The app never tells a patient to skip, stop, or lower a medicine. The band does not measure blood sugar.

## Brand Commitments

- Name: Reflow. The band is the Reflow Band.
- Noto Sans Arabic, bundled in `app/fonts/`, covers both scripts.
- Fluent Emoji 3D images (MIT) drive the guided tour.

## Evidence on Hand

Demo accounts and demo data in `supabase/seed/`. No real patients, testimonials, or usage numbers exist. Do not invent them.

## Product Principles

- Safety copy wins every layout conflict. A safety alert stays on screen until the patient acts.
- The next dose is the first thing a patient sees.
- Every plan change shows who decided it: the rules, the pharmacist, or the prescriber.
- Arabic is a first-class layout, not a mirror applied at the end.

## Accessibility & Inclusion

Patient body text is at least 18 px and patient tap targets are at least 48 × 48 px. Text meets 4.5:1 contrast. Motion respects reduced-motion preferences.
