# Reflow

Reflow helps people who take daily medicine fast safely during Ramadan.

Fasting moves every dose to a new time. Reflow builds a new schedule around the fast, a pharmacist approves it, and the app and a wristband help the patient follow it every day.

Built for the QU HealthTech Hackathon 2026, Launchpad track.

## How it works

1. **Plan.** The patient photographs their medicine boxes. Reflow reads them and drafts a fasting schedule from fixed medical rules. A pharmacist reviews and approves it.
2. **Take.** The app counts down to each dose. At dose time the phone and the band buzz together, and the patient taps "taken".
3. **Check.** The Reflow Band watches for signs of trouble during the fasting day. If something looks wrong, it alerts the patient, their family, and the pharmacist.

## Who it's for

- Patients who fast and take medicine every day, especially for diabetes, Parkinson's, or epilepsy.
- Families who want to keep an eye on an elderly parent's doses.
- Pharmacists who review and approve plans from one screen.

## Safety

- AI only reads the medicine boxes. It never decides a dose. Fixed rules draft the plan and a pharmacist approves it.
- When Reflow isn't sure about a medicine, it leaves the decision to the pharmacist.
- The app never tells a patient to skip, stop, or lower a medicine.
- The band does not measure blood sugar.
- The app works in Arabic and English.

## What's in this repo

- `web/` is the patient app and the pharmacist console.
- `firmware/` is the code for the Reflow Band.
- `supabase/` is the database and demo data.
- `docs/` holds the project brief and the medical sources.
