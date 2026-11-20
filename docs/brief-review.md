# Review of the brief

This file checks the facts in `docs/project-brief.md` and says whether the plan holds up. Written on 20 November 2026.

## Verdict

The idea holds up. Its safety design is strong: rules decide, a pharmacist approves, templates speak, and the band only prompts a check. Its clinical numbers match the published sources checked so far. The risk is scope. Five days, three builders, two hardware devices, six tags, a rig, AI reading, and a rules engine leave no slack. The plan's cut order and the brief's "band first, tags second" priority are what make it fit.

## Facts checked

| Claim in the brief | Result | Source |
|---|---|---|
| IDF-DAR 2021 categories: 0 to 3 low, 3.5 to 6 moderate, above 6 high. Treatment points: basal insulin 1.5, glibenclamide 1, gliclazide MR, glimepiride, or repaglinide 0.5 | Matches a reproduction of the 2021 calculator. IDF has since published a 2026 update, and one article gives a moderate band from 3.25. U12 must use the current version. | [Sanofi calculator](https://www.campus.sanofi/qa/patient-support/diabetes/tools-and-resources/pre-ramadan-assessment-and-risk-calculation), [IDF 2026 update](https://idf.org/about-diabetes/resources/idf-dar-risk-calculator-update-2026/) |
| Break the fast below 70 mg/dL (3.9 mmol/L) or above 300 mg/dL (16.7 mmol/L) | Matches IDF-DAR summaries. IDF's consumer guide writes 16.6 mmol/L, a rounding difference. | [IDF guide to a safe fast](https://idf.org/media/uploads/2024/08/DAR-guide-to-safe-fast-EN.pdf) |
| 78.7% of people with type 2 diabetes fasted in EPIDIAR | Correct, for at least 15 days. The data is from 2001. Later studies, such as CREED, report higher rates. | [EPIDIAR, PubMed 15451892](https://pubmed.ncbi.nlm.nih.gov/15451892/) |
| The dose window in Doha is about 11 hours in early Ramadan 2027 | Correct. A solar estimate gives about 11 h 33 min from maghrib to the next fajr. The fast itself is about 12 h 27 min on the first day and 13 h 6 min on the last. This estimate uses an 18 degree fajr angle and no official timetable. | Calculation in this session |
| MAX30102 for wrist heart rate | Weak. It has red and infrared LEDs only. Analog Devices recommends green light at the wrist. The "Band 78 · Oximeter 77" demo moment is at risk. Buy a MAX30101, or test at the wrist early. | [Analog Devices FAQ](https://ez.analog.com/optical_sensing/w/documents/20161/how-can-ppg-signal-quality-be-improved-when-measured-on-the-wrist) |
| 3 taps for SOS from the IMU's tap detection | The LSM6DSO detects single and double taps only. The firmware counts three single taps. | Reviewer finding, to confirm in U32 |
| One demo day per charge on a 150 to 250 mAh cell | Doubtful with the ESP32-S3 and Bluetooth always on. Measure it in U34. The nRF52840 board in the brief draws far less. | Reviewer finding, to confirm in U34 |
| QU HealthTech Hackathon 2026, Launchpad track | No 2026 page found. The 2025 edition had a Launchpad track and ran 27 to 29 November. Confirm the 2026 rules. | [QU Health Hackathon](https://www.qu.edu.qa/en-us/competition/HealthHackathon) |

## Gaps in the brief that the plan fills

- Photos are "deleted after reading", but the pharmacist must see them. The plan keeps them until approval (D19).
- Basal insulin is "Adjust" in the demo table and "Adjust + Prescriber" in the rule table.
- The wearing-off alert needs 2 days of data, and the demo has 1.
- The brief names no way to verify a dose was taken. A box pickup is an inferred dose that the patient can correct (D20).
