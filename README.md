<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/brand/reflow-logo-white.svg">
  <img src="docs/brand/reflow-logo-deep.svg" alt="Reflow logo" width="120">
</picture>

# Reflow

Reflow helps people who take daily medicine fast safely during Ramadan.

Fasting moves every dose to a new time. Reflow builds a new schedule around the fast, a pharmacist approves it, and the app and a wristband help the patient follow it every day.

Built for the QU HealthTech Hackathon 2026, Launchpad track.

## How it works

1. **Plan.** The patient photographs their medicine boxes. Reflow reads them and drafts a fasting schedule from fixed medical rules. A pharmacist reviews and approves it.
2. **Take.** The app counts down to each dose. At dose time the phone and the band buzz together, and the patient taps "taken".
3. **Check.** The Reflow Band watches for signs of trouble during the fasting day. If something looks wrong, it alerts the patient, their family, and the pharmacist.

## The Reflow Band

<img src="docs/images/band-two-pod.png" alt="The Reflow Band: a green fabric band with a light watch pod and the black R logo on its lid" width="360">

The band is soft fabric with two 3D-printed pods.

- The watch pod sits on the back of the wrist. It holds the board, the battery, the motion sensor and the vibration motor.
- The sensor pod sits on the inside of the wrist. It reads heart rate and sweat.
- Two short buzzes mean a dose is due. One long buzz means "check the app". Three taps on the logo send an SOS to the caregiver.

The picture is a 3D model. The team hasn't built this version yet. The design, the parts list and what is still unproven are in [Two-pod band](docs/band-two-pod.md).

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
- `Hardware/` has the print files for the band, its sewing pattern and photos of the parts.
- `docs/` holds the project brief, the band design, the logo and the medical sources.
