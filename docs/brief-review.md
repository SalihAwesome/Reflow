# Review of the brief

This file checks the facts in `docs/project-brief.md` and says whether the plan holds up. Written on 20 November 2026.

## Verdict

The idea holds up. Its safety design is strong: rules decide, a pharmacist approves, templates speak, and the band only prompts a check. Its clinical numbers match the published sources checked so far. The risk is scope. Five days, three builders, a band, a rig, AI reading, and a rules engine leave no slack. The plan's cut order is what makes it fit. On 24 November the team dropped the Reflow Tags, which removed the second hardware device.

## Facts checked

| Claim in the brief | Result | Source |
|---|---|---|
| IDF-DAR 2021 categories: 0 to 3 low, 3.5 to 6 moderate, above 6 high. Treatment points: basal insulin 1.5, glibenclamide 1, gliclazide MR, glimepiride, or repaglinide 0.5 | Out of date. Fixed on 21 November: the brief now uses the 2026 update. The 2026 update keeps the categories (a search summary that said 3.25 was wrong). It changes the points: standard basal insulin is now 1, Glargine 300 or Degludec 0.75, glibenclamide or glipizide 0.75, and modern sulfonylureas stay at 0.5. It drops the "past Ramadan experience" factor and adds CGM (-0.5), fasting-focused education, frailty, cognition, and microvascular complications. The full table is in `docs/verified-facts.md`. | [Afandi et al. 2025, DOI 10.1055/s-0045-1813010](https://doi.org/10.1055/s-0045-1813010), copy in `docs/sources/` |
| Abu Khalid "would score high risk" | Only with the right answers. His story alone gives 4.0, moderate: 15 years (0.5), basal insulin and gliclazide MR (1.5), and eGFR 45 to 60 (2). The plan sets fictional answers that total 7.0 (D23), with "mild kidney problems" as eGFR 45 to 60. His bad low last Ramadan does not count, because the 2026 table looks at the last 4 weeks. | 2026 point table |
| Break the fast below 70 mg/dL (3.9 mmol/L) or above 300 mg/dL (16.7 mmol/L) | Matches IDF-DAR summaries. IDF's consumer guide writes 16.6 mmol/L, a rounding difference. | [IDF guide to a safe fast](https://idf.org/media/uploads/2024/08/DAR-guide-to-safe-fast-EN.pdf) |
| 78.7% of people with type 2 diabetes fasted in EPIDIAR | Correct, for at least 15 days. The data is from 2001. Later studies, such as CREED, report higher rates. | [EPIDIAR, PubMed 15451892](https://pubmed.ncbi.nlm.nih.gov/15451892/) |
| The dose window in Doha is about 11 hours in early Ramadan 2027 | Correct. A solar estimate gives about 11 h 33 min from maghrib to the next fajr. The fast itself is about 12 h 27 min on the first day and 13 h 6 min on the last. This estimate uses an 18 degree fajr angle and no official timetable. | Calculation in this session |
| MAX30102 for wrist heart rate | Weak. It has red and infrared LEDs only. Analog Devices recommends green light at the wrist. Decided on 20 November: the band uses a MAX30101, which has a green LED. Changed on 22 November: the team has MAX30102 boards and no MAX30101, so the band uses the MAX30102. The brief's parts table and shopping list now say so. | [Analog Devices FAQ](https://ez.analog.com/optical_sensing/w/documents/20161/how-can-ppg-signal-quality-be-improved-when-measured-on-the-wrist) |
| 3 taps for SOS from the IMU's tap detection | The LSM6DSO detects single and double taps only. Decided: the firmware counts three single taps within 1.5 seconds (U32). Changed on 23 November: the band uses a GY-521 with an MPU-6050. Its hardware interrupts are free fall, motion, and zero motion, and it offers tap detection only through its motion processor (DMP). The firmware now finds each single tap in the accelerometer samples and still counts three within 1.5 seconds. | Reviewer finding; [MPU-6050 product specification, revision 3.2](https://alliance.seas.upenn.edu/~medesign/wiki/uploads/Guides/MPU6050_datasheet.pdf), sections 5.2, 5.4, and 8 |
| One demo day per charge on a 150 to 250 mAh cell | Doubtful with the ESP32-S3 and Bluetooth always on. Decided: the band needs 1 hour per charge. U34 measures it. Changed on 29 November: the band uses the team's 400 mAh 802035 LiPo. | Reviewer finding |
| A thumbnail-sized XIAO ESP32-S3 in one pod on a silicone strap | Changed on 29 November by the team. The team has a GOOUUU ESP32-S3-N16R8 dev board, about 65 × 28 mm, with no battery charger. The band is now a two-layer band of stretch sports fabric and air mesh with four printed PETG pods, sized in `docs/band-pods.md`. It first became a terry sweatband, which the team dropped the same day because terry is hot and holds sweat. The power chain adds a TP4056 charger, an MT3608 5 V boost and a slide switch. The `band` build now targets this board through the `esp32-s3-devkitc-1` profile. Changed on 22 December by the team: the band has two pods on a XIAO ESP32-S3 Plus, which charges the battery itself, so the TP4056 and the MT3608 are gone. The design is in `docs/band-two-pod.md`, and the `band_xiao` build targets the new board. | Team decision; photos in `Hardware/` |
| Reflow Tags on each medicine box | Dropped on 24 November by the team. The patient's "taken" tap logs each dose, and the dose moment is the app notification with the band's buzz. Wrong-box detection is gone. U27 to U29 are removed, and U42 removes the tag code. | Team decision |

## Gaps in the brief that the plan fills

- Photos are "deleted after reading", but the pharmacist must see them. The plan keeps them until approval (D19).
- Basal insulin is "Adjust" in the demo table and "Adjust + Prescriber" in the rule table.
- The wearing-off alert needs 2 days of data, and the demo has 1.
- The brief names no way to verify a dose was taken. The patient's "taken" or "not taken" tap records it (D20).
