<!-- Converted from "Sa'im (صائم) — Full Software & Hardware Plan.docx" on 2026-11-20. The team's words are unchanged, except for these updates. On 2026-11-20 the hardware parts, the battery target, and the shopping list changed to match the team's decisions in docs/brief-review.md. On 2026-11-21 the product name changed from Sa'im to Reflow, and the diabetes risk score changed from IDF-DAR 2021 to IDF-DAR 2026. Edit this file, not the docx. -->

# Reflow — Full Software & Hardware Plan

Nov 20, 2026 · @Us · Final version for the QU HealthTech Hackathon 2026 (Launchpad track, 26–28 Nov)

## Summary

Reflow turns a patient's full medicine list into a pharmacist-approved fasting schedule for Ramadan, helps the patient take it at the right time, and checks live that it is working. A Ramadan plan is written from tests done weeks before Ramadan, but fasting changes the body every day. Reflow checks the plan every minute.

Reflow works in three steps: Plan → Take → Check.

- Plan: the web app reads the medicine boxes, the rules engine drafts the fasting schedule, and a pharmacist approves it.
- Take: Reflow Tags on each medicine box show the dose, light up at the right time and buzz if the wrong box is picked up.
- Check: the Reflow Band watches the body during the fasting day and alerts the patient, the caregiver and the pharmacist when the plan may not be holding.

Ramadan is the main focus and where Reflow starts. The same engine works all year, whenever a patient's day flips: night shifts, voluntary fasts, travel. Ramadan is our launch, not our limit.

### Who it serves

- Patients: anyone who fasts and takes daily medicine. The hardest groups are type 2 diabetes on insulin or sulfonylureas, Parkinson's, epilepsy and chronic pain.
- Families and caregivers: they follow an elderly parent's plan and get missed-dose, band and SOS alerts.
- Pharmacists: they review and approve plans in one screen, and see when a plan isn't holding.
- Pharmacies: they pay for the pharmacist console through a subscription.

### Design principles

- The AI reads, but never decides. AI reads the medicine boxes and the signal patterns. Fixed clinical rules make every dosing decision, and a pharmacist approves every plan.
- Safe by default. When the system is unsure about a medicine, the plan says "pharmacist decides" instead of guessing.
- No AI-written dosing text. Every instruction the patient sees comes from a fixed, reviewed message template in Arabic or English.
- No religious rulings of our own. Where patients worry that a glucose check, an inhaler or an injection breaks the fast, the app cites a recognised authority, such as Qatar's Ministry of Endowments and Islamic Affairs (Awqaf), and points to a scholar. It never stays silent, because fear of breaking the fast is why patients skip glucose checks.
- Built for Qatar. Arabic and English from day one; other languages later.
- Check the plan live, not only whether the pill was taken. The band checks whether the moved dose is still working during the fasting day.
- Safety is always free. The approved plan, reminders and the "break your fast" screen are never behind a payment.

## System architecture

Reflow has five parts: the patient web app, the backend, the pharmacist console, the Reflow Band and Reflow Tags. Every plan goes from box photos to fixed rules to a pharmacist, and only then to the patient and the tags.

![Reflow architecture · web app, backend, console, band, tags](brief/architecture.png)

The band sends events to the app over Bluetooth. The tags talk to the backend over Wi-Fi. Both reach the console, so the pharmacist sees when an approved plan stops working.

## Patient app

The patient app is a web app (PWA). It installs to the Android home screen and opens full screen like a normal app, and the team can change it and refresh instantly. It takes a patient from box photos to an approved daily fasting schedule in about five minutes, and then runs that schedule through Ramadan.

| Screen | What the patient does | What the system does |
|---|---|---|
| 1. Language and profile | Picks Arabic or English; enters age, weight, city | Sets language and loads the city's daily iftar and suhoor times |
| 2. Scan medicines | Photographs the front of each medicine box | AI reads the box; a barcode or QR code, if visible, is used directly and cross-checked; the patient confirms each one |
| 3. Health questions | Answers 8–12 short questions (conditions, past hypos, kidney problems, pregnancy, work hours) | Runs the IDF-DAR 2026 risk score for diabetes and flags other high-risk conditions |
| 4. Draft plan | Sees the draft plan, marked "waiting for pharmacist" | Sends the plan to the patient's chosen pharmacy |
| 5. Approved plan | Gets the final plan with the pharmacist's name | A day view: Suhoor, Iftar and Night slots, each medicine with a picture of its box |
| 6. Home: next-dose countdown | Sees "Next: Metformin · 2 tablets · Iftar — in 1 h 23 min" | Counts down to the next dose using the real iftar and suhoor times, which change every day |
| 7. Daily use | Taps "taken" (or a tag logs it); logs symptoms and glucose readings from their own meter | Sends reminders and the suhoor-deadline warning; checks when to break the fast |
| 8. Band and tags | Pairs the Reflow Band; links a tag to each box | Shows alerts and a simple daily trend; sends events to the pharmacist |

### Countdown and notifications

- Countdown: the home screen always shows the next medicine, its dose, its slot and the time left.
- Notifications at dose time: Chrome on Android supports notifications for an installed web app (Firebase Cloud Messaging).
- Suhoor deadline warning: "Suhoor ends in 20 min. Take your suhoor medicines now." Missing it means missing that dose for the whole day.
- All in sync: the notification, the band's dose buzz and the tag lights fire at the same moment.

### Key safety features

- "Break your fast" screen. One tap opens clear instructions for when to break the fast: glucose below 70 mg/dL (3.9 mmol/L) or above 300 mg/dL (16.7 mmol/L), or symptoms such as shaking, sweating, confusion or fainting. It also shows the emergency number. Confirm the exact thresholds against the IDF-DAR 2026 guideline.
- Glucose check times. For patients on insulin or sulfonylureas, the app schedules checks across the fasting day, not only at iftar. The patient uses their own meter and enters the reading in the app.
- A safer path for patients who fast anyway. When the risk score is high, the plan says "Fasting not advised. Pharmacist decides." Many high-risk patients still choose to fast, so the pharmacist can approve a safer plan: reduced doses where needed, extra glucose checks, band monitoring and clear rules for when to stop.
- Caregiver mode. A family member follows an elderly parent's plan and receives missed-dose, band and SOS alerts.
- Before and after Ramadan. A preparation mode starts 4–6 weeks before Ramadan and nudges the patient to get the plan approved. After Ramadan it switches every dose back to the normal schedule, which is another point where mistakes happen.
- Other fasts and routine changes. The same engine covers Shawwal, Mondays and Thursdays, night shifts and travel (see "Using it all year").

## AI medicine identification

The patient photographs the front of each medicine box. The system identifies it in four steps, and the patient confirms every result. A misread medicine is the most dangerous error in the whole product, so this part gets the most checks.

- Barcode or QR code first, if visible. If the photo shows a barcode or QR code, the app reads it directly in the browser (Chrome's built-in barcode reader, with the ZXing library as a fallback). This gives the exact product instantly.
- The AI reads the box. The backend sends the photo to a vision-language model (for example Gemini, GPT-4o or Claude). It returns the brand name, active ingredient, strength and dosage form as strict JSON, with a confidence value for each field. "Unreadable" is an allowed answer.
- Cross-check and match. When both a barcode and an AI reading exist, they must agree; if they don't, the medicine goes to the pharmacist marked "unconfirmed". The result is then matched to a local drug database: active ingredient, ATC class, release type (immediate or extended), usual frequency and storage. Fuzzy matching handles spelling differences between brands. For the hackathon, the database holds the demo boxes; a full version would use Qatar's registered drug list, RxNorm and the WHO ATC index.
- The patient confirms. The app shows the matched product with its picture and asks "Is this your medicine?" If confidence is low, the medicine goes to the pharmacist marked "unconfirmed" and never enters an automatic plan.

### Rules for this module

- Never guess a dose. If the strength or frequency can't be read, ask the patient, then flag it for the pharmacist.
- Spot items that need special handling: extended-release forms (cannot be split or crushed), insulin pens, inhalers, patches, eye drops and injections.
- Log every extraction with its confidence score.

### Practical notes

- Keep the AI API key on the server, never in the browser code.
- Shrink each photo to about 1000 px wide before uploading, so it reads quickly on a phone hotspot.
- Ask patients to photograph the front of the box, not the pharmacy sticker, which often carries their name.
- For the demo, rehearse with the exact boxes, in good light on a plain background, and keep a cached result and a manual search box as a fallback.

## Fasting rules engine and risk scoring

The engine is deterministic: every plan line traces back to a written rule with a source, so a pharmacist can see why each dose moved. This is the part judges will test hardest.

### Step 1: Score the patient's risk

- Diabetes: the IDF-DAR 2026 risk calculator (Afandi et al., J Diabetes Endocr Pract, 2025, DOI 10.1055/s-0045-1813010). It adds points for pregnancy, diabetes type and duration, treatment type, hypoglycemia in the last 4 weeks, HbA1c, glucose monitoring, hyperglycemic emergencies, macrovascular disease, kidney function (eGFR), other microvascular complications, cognitive function and frailty, physical labour, fasting-focused education and fasting hours. A total of 0–3 is low risk, 3.5–6 moderate and above 6 high. Treatment points add up when a patient takes more than one treatment. They include 2 for multiple daily premixed insulin, 1 for standard basal insulin, 0.75 for Glargine 300 or Degludec, 0.75 for glibenclamide or glipizide, and 0.5 for gliclazide, gliclazide MR, glimepiride or repaglinide. Any CGM takes off 0.5. The 2021 "past Ramadan experience" factor is gone. The full point table is in docs/verified-facts.md.
- Other conditions: a red-flag checklist, for example uncontrolled epilepsy, advanced Parkinson's with frequent doses, severe kidney disease, pregnancy, or a short antibiotic course taken three or four times a day. Any red flag sends the case to a doctor or pharmacist before a plan is drafted.

### Step 2: Build the fasting window

The engine gets the city's maghrib (iftar) and fajr (suhoor end) times for every day of Ramadan, from the official timetable or a calculation library set to match it. The gap between them is the window for all doses. In Doha it is about 11 hours in early Ramadan 2027. For other routine changes the window comes from the patient instead: for a night-shift worker, it is their own sleep and meal times.

### Step 3: Apply a rule to each medicine

Each drug class has a rule template: its allowed slots, the minimum gap between doses, food requirements, and when to escalate. Every output line gets one of four labels:

- Move: a timing change only, drafted automatically.
- Adjust: a dose change, which only a pharmacist can approve.
- Prescriber: needs a doctor's decision, such as switching to an extended-release form.
- Not advised: fasting is not advised with this medicine or condition.

| Drug class (examples) | Draft rule | Label |
|---|---|---|
| Metformin | Once daily at iftar; twice daily at iftar and suhoor; three times daily: two doses' worth at iftar, one at suhoor | Move |
| Sulfonylureas (gliclazide, glimepiride) | Main dose at iftar; a suhoor dose may need reducing. Glibenclamide flagged as higher risk | Adjust |
| Basal insulin | Dose taken at iftar, often reduced | Adjust + Prescriber |
| Premixed or bolus insulin | Re-planned around iftar and suhoor meals | Prescriber |
| SGLT2 inhibitors | At iftar; hydration warning | Move + warning |
| DPP-4 inhibitors | Once daily, no dose change | Move |
| Diuretics | At iftar, never at suhoor (avoids dehydration during the day) | Move |
| Once-daily blood pressure (incl. beta-blockers such as bisoprolol), statins | At iftar or late night | Move |
| Levothyroxine | One fixed slot on an empty stomach (before suhoor, or late night after iftar) | Move |
| Proton pump inhibitors | Before suhoor | Move |
| Antiepileptics twice daily | At iftar and suhoor, about 12 h apart where possible | Move |
| Antiepileptics three or more times daily | Possible switch to an extended-release form; never stop suddenly | Prescriber |
| Levodopa (several doses a day) | Doses compressed into the night window; long-acting options considered; band monitoring advised | Prescriber |
| Paracetamol or other pain relief several times a day | Spread across the night window with minimum gaps; NSAIDs flagged for stomach and kidney risk | Move / Adjust |
| Warfarin | One fixed time each day, INR check advised | Adjust |

Every rule in this table is a draft. It must be checked against IDF-DAR 2026 and pharmacy references before it is used. Each rule stores its source and the name of the reviewer who signed it off.

### Step 4: Check the whole plan

- Interactions and food rules: for example drugs that must be spaced apart, or taken on an empty stomach.
- Pill burden in one slot: warn if too many tablets land at iftar.
- Sleep: suhoor doses must fit the patient's real wake-up time (the band measures it).
- Any plan with an Adjust, Prescriber or Not advised line cannot be finalised without a named professional.

### Step 5: Explain it

The structured plan becomes simple instructions built from fixed message templates in Arabic and English, reviewed by native speakers. No AI writes or rephrases dosing text. Optional extra for the chair's interests: a genotype field (for example CYP2C9) that raises the sulfonylurea risk flag. Check the evidence before presenting it.

## Pharmacist console

The pharmacist approves a plan in one screen, aiming for under three minutes per patient, and then watches the patients whose plans may not be holding. It is a web page in the same project as the patient app and runs on any pharmacy computer.

### 1. Review queue

- New plans sorted by risk: high-risk and "unconfirmed medicine" cases first.
- Each case shows the risk score and its factors, the box photos next to what was read from them, and the draft plan with each line's label and source rule.
- Actions on each line: approve, edit the time or dose, add a note, or send to a prescriber. Then one final "Approve plan" with the pharmacist's name and licence number.
- Every edit is logged, which also shows where the engine and the pharmacist disagree.

### 2. Monitoring board (during Ramadan)

- Missed doses, wrong-box pickups from the tags, logged low or high glucose, "I broke my fast" events, and band alerts (low heart rate, low-sugar warning, wearing-off, falls, seizures, SOS), each with a time stamp.
- A traffic light per patient: green (on track), amber (check in), red (contact today).
- One tap to message or call the patient, or to change the plan. Every change creates a new version the patient must accept, and the tags update automatically.

### 3. Who gets alerts first

- Alerts go first to the patient and the caregiver, with a clear next step ("check your glucose", "contact your pharmacist").
- Red alerts reach the pharmacist at once; amber and green arrive in a daily summary.
- No alert ever tells a patient to skip or stop a medicine. The pharmacist decides any change.

### 4. Reports

- After Ramadan, a short summary per patient that the doctor can see.
- Pharmacy-level figures: plans approved, time per review, alerts handled. These show the pharmacy the value of its subscription.

### Doctor link (later)

When a line needs a prescriber, the console creates a short referral note the patient can show their doctor. Linking directly to HMC or PHCC records is a later step.

## Reflow Band hardware

The band is a light wrist pod with no screen and no button: a heart-rate sensor, a motion sensor, a sweat (skin-conductance) sensor and a vibration motor, linked to the phone over Bluetooth. Its job is to check live whether the fasting plan is holding. It does not measure glucose; it notices the body's warning signs and tells the patient to check.

| Part | Suggested component | What it is for | Approx. cost (QAR) |
|---|---|---|---|
| Microcontroller + Bluetooth | Seeed XIAO ESP32-S3. The firmware supports only this board. | Thumbnail-sized, Bluetooth LE, battery charging on board | 35–45 |
| Motion sensor (IMU) | LSM6DSO, 6-axis. The SOS code reads its tap interrupts. | Tremor, slowness, falls, seizure shaking, sleep/wake, 3-tap SOS (three single taps counted by the firmware) | 20–40 |
| Heart rate (PPG) | MAX30101 breakout, with a green LED for the wrist (team decision, 20 Nov; the MAX30102 has red and infrared only) | Heart rate and heart-rate changes | Not checked; costs more than the MAX30102 |
| Sweat sensor (EDA) | Two small stainless-steel snaps on the strap + a tiny op-amp circuit (e.g. MCP6001) | Sweating: a key sign of low blood sugar and of some seizures | 30–50 |
| Vibration alert | 10 mm coin vibration motor + transistor driver | Silent dose-time and alert buzzes, including at night | 5–10 |
| Power | Flat 3.7 V LiPo with a protection circuit, 150–250 mAh | At least 1 hour per charge (team decision, 20 Nov); only a few grams | 20–30 |
| Case and strap | 3D-printed case with a flexible TPU back plate + soft 20 or 22 mm silicone strap | Comfortable, holds the sensors gently against the skin | 20–30 |

Roughly QAR 150–230 in parts per band (approximate; check local prices). The MAX30101 costs more than the MAX30102 that this estimate assumed.

### Comfort and weight

- Targets: under about 14 mm tall and under about 35 g, similar to a light smartwatch.
- Layout: heart-rate sensor at the bottom touching the skin, the board above it, the battery on top.
- Rounded edges and a slightly domed back so the sensor presses gently on the skin. Test on several wrist sizes.
- Charging: USB-C on the XIAO board, once a day, for example during iftar.
- Safety: a protected LiPo cell, no exposed battery contacts, smooth stainless snaps. The band only measures and alerts; it never doses or treats.

### How the band talks without a screen

- 2 short buzzes: time for your dose (at the same moment as the app notification and the tag lights).
- 1 long buzz: check the app ("check your glucose" or "contact your pharmacist").
- 3 taps on the band: SOS to the caregiver, detected by the motion sensor.
- Alerts are acknowledged in the app, and the band sleeps on its own when idle.

## Band firmware and detection modes

The band's processor turns raw sensor signals into features and events, and the app chooses which detection modes to run from the patient's medicine list. A patient on levodopa gets wearing-off tracking, one on insulin gets the low-sugar warning, and a patient with both gets both.

### Firmware structure (FreeRTOS tasks)

- Sampling: motion sensor at 52 Hz and heart rate at 50–100 Hz, both read from the sensors' FIFO buffers; skin conductance at 8 Hz.
- Features: 256-sample windows (about 5 s at 52 Hz), Hann window, FFT with Espressif's esp-dsp library, 50% overlap, about 0.2 Hz resolution.
- Detection: the mode rules below produce events with a confidence value. Tap detection uses the motion sensor's built-in tap interrupt.
- Bluetooth: the web app connects through Web Bluetooth in Chrome on Android. The band sends one-minute summaries and immediate events, and stores up to 48 h of events in flash when the phone is out of range.
- Power: light sleep between FIFO reads, and the heart-rate sensor duty-cycled when the patient isn't moving.

### Detection modes

| Mode | Linked medicine | Signals | Logic, version 1 (rules with a personal baseline) | Output |
|---|---|---|---|---|
| Heart rate too low | Beta-blockers (e.g. bisoprolol) moved to iftar | Heart rate, motion | Resting heart rate below the patient's baseline and a set floor for several minutes while still | Patient: "Contact your pharmacist"; pharmacist: review timing |
| Low-sugar warning | Insulin, sulfonylureas | Heart rate, sweat, motion | At rest: heart rate rising above baseline, more skin-conductance responses and more fine 8–12 Hz tremor, combined into one score | "Check your glucose now" + long buzz. A warning only, never a glucose value |
| Parkinson's wearing-off | Levodopa compressed into the night | Motion | Rest-tremor band power (about 3.5–7.5 Hz) as a share of total power, plus reduced movement while the wrist is still, plotted against hours since the last dose (dose time from the tag pickup) | "Wearing-off" curve; amber alert when it rises at the same hours on 2 or more days |
| Fall detection | Blood-pressure medicines, dehydration, low blood sugar (dizziness) | Motion | Free fall, then impact, then stillness | Caregiver alert with the time |
| Convulsive seizure | Antiepileptics moved or missed | Motion, sweat | Sustained, high-energy rhythmic arm movement for more than about 10 s, then a rise in skin conductance | Caregiver alert with the time |
| Sleep and daily context | All patients; antiepileptics (short sleep) | Motion, heart rate | Sleep and wake times, activity level, resting heart rate; sets each person's baseline | Suhoor reminder fits the real wake time; short-sleep warning for epilepsy patients |
| SOS | All patients | Motion (taps) | Three taps on the band | Caregiver alert |
| Dose-time buzz | All patients | Vibration motor | Dose times written to the band by the app | 2 short buzzes with the app notification and tag lights |

The band never tells a patient to skip or stop a medicine. It prompts a check, contacts the caregiver, or flags the plan for the pharmacist, who decides any change.

### From rules to machine learning (roadmap)

Version 1 uses explainable rules and a 2–3 day personal baseline, so judges and pharmacists can follow the logic. Every confirmed event is saved as a labelled example. With enough data, a small on-band model (TensorFlow Lite Micro or Edge Impulse) can be trained and compared with the rules.

### Bluetooth interface (custom GATT service)

- Summary (notify): one record per minute with tremor minutes, heart rate, skin-conductance response count, activity and battery level.
- Event (indicate, so delivery is confirmed): type, time, confidence and a short feature snapshot.
- Config (write): active modes, dose times, thresholds and time sync from the phone.
- Raw stream (notify, off by default): for recordings and validation only.

### How to say it in the pitch

Wrist tremor and heart rate are well established. Detecting low blood sugar from wrist signals is still research, so it is presented as an early warning that prompts a glucose check: "Reflow Band doesn't measure glucose. It notices the body's warning signs of a low (sweating, a racing heart, a shaky hand) and tells the patient to check before it becomes dangerous."

## Reflow Tags hardware

Each medicine box slides into a small tag holder with an e-ink screen, an LED, a motion sensor and a buzzer. The tags connect to the backend over Wi-Fi. They put the approved plan on the box itself, where the patient is when they take the pill.

### What the tags do

- The screen shows that box's Ramadan plan, for example "Iftar: 2 tablets", in Arabic or English. E-ink keeps the text visible even without power.
- At dose time, only the boxes for that slot light up, so a patient with several boxes sees exactly which ones to take now.
- Picking up the wrong box at the wrong time makes it buzz: "Not now: this one is for Suhoor."
- Picking up the right box logs the dose in the app and the console, and gives the band the real dose time.
- When the pharmacist changes the plan, the tag updates by itself.
- Insulin is one more tag, clipped to the pen.

| Part | Suggested component | What it is for |
|---|---|---|
| Microcontroller + Wi-Fi | ESP32-C3 SuperMini | Small, cheap, Wi-Fi to the backend |
| Screen | 1.54" e-paper module, 200 × 200, the same model on every tag | Slot and dose; stays visible without power |
| Light | LED (or one WS2812 RGB LED) | "Take this box now" |
| Motion sensor | Accelerometer: LIS3DH on every tag (MPU6050 or ADXL345 only if no shop has it) | Knows when the box is picked up |
| Buzzer | Small 3 V buzzer | "Not now" warning |
| Power and holder | USB power for the demo table; 3D-printed holder the box slides into | Simple and reliable on stage |

### Build notes

- E-paper libraries can't shape Arabic text, so the server draws each tag's screen as an image and sends the bitmap.
- Build one design and copy it: one tag per demo box (5) plus a spare. If the team is behind by day 3, cut to 2 tags; the demo still works.
- If a judge asks "isn't this a reminder device?": "A reminder follows a fixed schedule. Reflow Tags show a schedule that changed for fasting and was approved by a pharmacist, and they stop the wrong medicine at the wrong time."

## How the app, band and tags work together

- At iftar: the app notification fires, the band gives 2 short buzzes, and the iftar boxes light up, all at the same moment.
- At suhoor: the band knows when the patient actually woke up, so the suhoor reminder fits their real wake time, and the suhoor-deadline warning protects the last chance to take the dose.
- After each dose: the tag pickup records the real dose time, so the band compares its signals with the real dose, not the planned one ("3 h after the suhoor levodopa dose").
- When something looks wrong: band and tag events reach the console, the patient and caregiver are told what to do, and the pharmacist reviews the timing.

## Tech stack, data and ethics

Use standard, well-known tools so the team can build quickly with AI coding help.

| Layer | Choice | Notes |
|---|---|---|
| Patient app | Web app (PWA), Next.js / React | One codebase with the console; installs to the Android home screen; Arabic right-to-left; camera, barcode reading and Web Bluetooth in Chrome on Android |
| Pharmacist console | Same Next.js project (a /console page) | Works on any pharmacy computer |
| Backend and database | Supabase (PostgreSQL + realtime) or Firebase | Pushes updates instantly between the phone, the console and the tags |
| Rules | YAML files, one per drug class, with unit tests | Every rule has an id, version, source and reviewer |
| AI | Vision-language model API for box reading, called from the server | No AI-written dosing text; patient messages come from templates |
| Barcode / QR | Chrome's built-in barcode reader, ZXing as fallback | Fast path when a code is visible on the box |
| Prayer times | Qatar's official timetable, or a calculation library set to match it | Check the calculation method against the official times |
| Notifications | Firebase Cloud Messaging (web push) | Countdown alerts, suhoor deadline, caregiver alerts |
| Hosting | HTTPS deployment (e.g. Vercel) for the hackathon; a Qatar cloud region for real use | The camera and Web Bluetooth only work over HTTPS |
| Band firmware | Arduino or ESP-IDF with FreeRTOS + esp-dsp | Runs on the XIAO ESP32-S3 only |
| Tag firmware | Arduino on ESP32-C3 with an e-paper library | Wi-Fi to the backend |

### Core data model

- Patient: language, city, conditions, caregiver link, consent records.
- Medicine: product id, active ingredient, strength, form, frequency, photo, match confidence, linked tag.
- RiskAssessment: score, each factor's points, category.
- Plan: version, status (draft, approved, active, ended), approving pharmacist.
- PlanLine: medicine, slot (suhoor, iftar, night), dose, label (Move, Adjust, Prescriber, Not advised), rule id.
- Rule: id, drug class, logic, source, reviewer, version.
- DoseLog, BandSummary, BandEvent, TagEvent, Alert: with time stamps and links to the plan version they relate to.

### Privacy

- TLS for all traffic, encryption at rest, and role-based access (patient, caregiver, pharmacist, admin).
- An audit log of who viewed or changed each plan.
- Clear consent screens in Arabic and English, collecting only the data needed. Box photos are deleted after reading unless the patient keeps them.

### Ethics by design

- A named pharmacist approves every plan. Reflow is decision support for the pharmacist, not a replacement.
- Fixed templates for every dosing instruction; no AI-written text.
- Religious wording cites a recognised authority and is reviewed by a scholar, especially the "break your fast" messages.
- A safer path for high-risk patients who fast anyway, instead of only saying no.
- Alerts never tell a patient to skip or stop a medicine; they go to the patient and caregiver first, and red alerts to the pharmacist.
- The band is an early warning, not a diagnosis. It never claims to measure glucose.
- Safety is always free: nothing safety-related sits behind a payment.

## Evidence for the pitch (if time allows)

Small, real numbers beat big promises. These three can be done during the build week:

- Plan check: 10–20 realistic medicine lists; a pharmacist or pharmacy student checks Reflow's plans line by line. Report the share of lines in agreement and any dangerous errors.
- Box-reading accuracy: photograph 30 different boxes and report how many were identified correctly by barcode, by the AI and overall, and how often a wrong match was caught at the confirmation step.
- Band checks: heart rate against a finger pulse oximeter, and tremor frequency on the vibration rig (a small motor with an off-centre weight at a known speed, 3–12 Hz). Report the error.

Larger studies (a blind comparison with several pharmacists, and a Ramadan pilot with partner pharmacies) belong in the implementation plan as next steps.

### Questions judges will ask, and what answers them

- "Is it safe?" → the plan check, the four labels, and a pharmacist approving every plan.
- "Does the box reading work?" → the 30-box accuracy figure, plus the barcode cross-check.
- "Is the band's live data real?" → band vs. oximeter, live on stage.

## Competition and business model

Reflow is the only product found so far that re-plans a patient's full medicine list for fasting, has a pharmacist approve it, helps the patient take it, and checks live that it is working. In the pitch, competitors are described by category, not by name.

| Category | What they do | Gap Reflow fills |
|---|---|---|
| Medication reminder and adherence apps or dispensers | Remind or dispense on a fixed schedule | Don't rebuild the schedule for fasting; no pharmacist approval; don't check the body |
| Diabetes apps with a Ramadan mode | Diabetes screening, coaching, food guidance | Diabetes only; don't re-plan all medicines |
| DaR Alliance tools (risk calculator, nutrition) | Clinician risk scoring for diabetes | Diabetes only; no full medicine plan |
| Parkinson's wearables (e.g. the PKG watch) | Measure motor fluctuations against levodopa doses | Parkinson's only; not linked to fasting re-planning or a pharmacist workflow |
| Seizure wearables | Detect convulsive seizures | Not linked to medicine timing or fasting |

Search the app stores for any newer product before finalising this table.

### Q&A preparation only: do not present unless asked

- "How is this different from PillPal?" → "PillPal helps you follow a schedule. Reflow rebuilds the schedule when fasting changes it, has a pharmacist approve it, and checks live that it's working."
- "Why wouldn't an existing app just add a Ramadan mode?" → A Ramadan mode is a screen. Reflow is a pharmacist-validated rules library for fasting across all drug classes, a pharmacy workflow, hardware that puts the plan on the boxes and checks the body, and a dataset of plans, pharmacist edits and band signals collected every Ramadan.

### How Reflow makes money

Patients never pay for safety. Families pay for peace of mind, and pharmacies pay for the workflow.

| Who pays | What | Model |
|---|---|---|
| Patients | App, pharmacist-approved plan, reminders and countdown, "break your fast" screen | Free. This is what brings patients and pharmacies on board |
| Families (optional premium) | Caregiver dashboard, alerts on their phone, several family members, history and reports | Monthly, or a cheaper "Ramadan pass" for the season |
| Hardware buyers | Reflow Band, Tag pack (4 tags), or a Reflow Care Kit (band + tags) at a bundle price | One-time purchase at pharmacies or online; works fully with the free app |
| Pharmacies | Pharmacist console: review queue, monitoring board, reports | Monthly fee per branch + a small fee per approved plan; the pharmacy can charge for a "Ramadan medicine review" service |
| Health system (later) | PHCC, HMC, insurers | Licences for pre-Ramadan reviews across a whole population |

- Steady income all year comes from pharmacies, because they use the console beyond Ramadan (shift workers, travel, voluntary fasts).
- The person who pays for premium is usually the adult son or daughter looking after a parent.
- Prices: ask a few pharmacies and families what they would pay and put the real answers on the slide; otherwise label prices clearly as assumptions.

## Using it all year

"Your day flipped, your medicine didn't." Ramadan is the biggest and hardest case of that problem, which is why Reflow starts there. The same engine and the same pharmacist approval work whenever a patient's eating and sleeping window shifts:

- Shift workers: nurses, security staff and industrial workers on rotating nights. It happens every week, and it includes patients of every background in Qatar.
- Voluntary fasts: Shawwal, Mondays and Thursdays. The same patients keep using Reflow after Ramadan.
- Travel, Umrah and Hajj: time zones and changed routines.
- Fasting before a procedure (roadmap): some medicines must be held before surgery; this needs a hospital partner and its own rules library.

Before and after Ramadan, the preparation mode and the switch back to normal timing also run on the same engine.

### Pitch lines

- Slide title: "Ramadan is our launch, not our limit."
- "Fasting is the hardest test for a medication schedule. If Reflow can handle Ramadan, it can handle a night shift."
- 20-second version: "We built Reflow for Ramadan first, because it's when the most patients change their medicine times at once, and the hardest test of any schedule. But the problem isn't only Ramadan. A nurse on night shifts, a pilgrim at Umrah, a patient fasting on Mondays and Thursdays: their day flips too. Same engine, same pharmacist approval. Ramadan is our launch, not our limit."

Place it right after the demo, or as the first point on the business slide. Growth path: Qatar first, then the other GCC countries, then large Muslim populations (Malaysia, Indonesia, Pakistan, Egypt) and pharmacies serving Muslim communities in the UK and Europe.

## Demo script and pitch

### The demo patient: Abu Khalid, 62

Type 2 diabetes for 15 years, a bad low-sugar episode last Ramadan, mild kidney problems, high blood pressure and Parkinson's. A pharmacist would score him high risk. Reflow says "Fasting not advised. Pharmacist decides." He insists, as many patients do, so the pharmacist approves a safer plan.

| Medicine | Plan line | What it shows in the demo |
|---|---|---|
| Insulin glargine (basal) | Adjust: reduced, at iftar | Low-sugar warning |
| Gliclazide MR | Adjust: at iftar | Low-sugar warning |
| Metformin 500 mg, 3 times daily | Move: 2 at iftar, 1 at suhoor | Tags: lighting up, wrong-box buzz |
| Bisoprolol | Move: to iftar | Heart rate too low |
| Levodopa, 4 times daily | Prescriber | Parkinson's wearing-off (vibration rig) |

### On the table

- An Android phone with the installed web app, mirrored to the projector (scrcpy over USB).
- The pharmacist console on a PC, side by side with the phone.
- The band on a teammate's wrist, with a finger pulse oximeter on the other hand.
- 5 real medicine boxes in their tags, and the vibration rig.
- Your own mobile hotspot for the phone, PC and tags; never the venue Wi-Fi.
- A hidden "demo clock" to jump to "5 min before iftar", and a hidden "reset demo" button.

### Live demo (about 2–2.5 minutes)

- Scan: photograph Abu Khalid's boxes. The AI reads each one, the barcode cross-checks it, and he confirms.
- Risk: answer the questions. The IDF-DAR score shows high risk: "Fasting not advised. Pharmacist decides." He chooses to fast, so a safer plan is drafted.
- Pharmacist: on the console, the insulin line is "Adjust" and levodopa is "Prescriber". The pharmacist reduces the insulin dose and approves with their name and licence number.
- Plan lands: the phone shows the approved day view and the countdown in Arabic, and the tags redraw with the new doses.
- Iftar: jump the demo clock to 5 min before iftar. The countdown hits zero, the notification fires, the band buzzes twice, and the iftar boxes light up.
- Wrong box: pick up the suhoor box; it buzzes "Not now". Pick up the right one; the app and console show "Taken 18:05".
- Live data: the screen shows "Band: 78 · Oximeter: 77".
- Check: run the vibration rig at a tremor frequency. The spectrum spikes, the app links it to "3 h after the suhoor levodopa dose", and the console turns Abu Khalid amber: "Plan may not be holding: review timing."
- Close: "Your Ramadan plan was written from last month's tests. Reflow checks it every minute."

Show the extra screens after the main flow or in Q&A: caregiver mode, the "break your fast" screen, the monitoring board, fall and SOS alerts, the low heart-rate alert, and the shift-worker example. Keep a recorded video of the whole demo in case the live one fails.

### Pitch structure

| Slide | Content |
|---|---|
| 1. Problem | 78.7% of people with type 2 diabetes fasted in the EPIDIAR study, few get their doses adjusted, and the hardest cases go beyond diabetes |
| 2. Who suffers | Abu Khalid's story: five medicines, high risk, fasting anyway |
| 3. Solution | Plan → Take → Check: app and pharmacist, tags, band |
| 4. Live demo | As above |
| 5. How it's safe | Fixed rules, the four labels, pharmacist sign-off, templates, no religious rulings of our own, alerts that never say "skip it" |
| 6. Evidence | Plan check, box-reading accuracy, band vs. oximeter and rig results |
| 7. All year | "Ramadan is our launch, not our limit": shift workers, voluntary fasts, travel |
| 8. Competition | The category table, no competitor names |
| 9. Business | Free for patients, family premium, hardware, pharmacy subscription |
| 10. Implementation plan | What is built; next steps: partner pharmacies, a Ramadan 2027 pilot, the roadmap |
| 11. Team and ask | Who built what, and what you need (pilot partners, funding, mentoring) |

### Prepare answers for these questions

- What happens if the AI misreads a medicine?
- Who is responsible for the plan? (The approving pharmacist; Reflow is decision support.)
- How is this different from the DaR Alliance tools?
- Can the band measure glucose? (No: it notices the warning signs and prompts a check.)
- Is the band's live data real? (Band vs. oximeter on stage.)
- Isn't the tag just a reminder device?
- Who pays, and how much?
- Isn't it only useful one month a year?
- How is it different from PillPal? (Only if asked; see Q&A preparation.)

## Team, risks and build plan

The team is 5 people, all able to work on hardware (the hackathon allows teams of 2–6). Work areas, to assign however suits the team:

| Work area | Owns |
|---|---|
| Patient app + console | Web app screens, countdown and notifications, pharmacist console, live sync, Arabic/English |
| Rules engine + data | Demo drug database, IDF-DAR score, rules for the demo drug classes, plan labels, message templates |
| Reflow Band | Electronics, case, firmware, signal processing, detection modes, Web Bluetooth link, vibration rig |
| Reflow Tags | Tag electronics and holder, e-ink screens, pickup detection, Wi-Fi link |
| Integration, demo and pitch | Connecting everything, demo clock and reset, rehearsals, backup video, deck, business numbers |

Priority if time runs short: the band is the main device and the tags are supporting.

### Main risks and how to handle them

| Risk | Effect | How to handle it |
|---|---|---|
| A rule gives an unsafe plan | Patient harm; you lose the judges' trust | Pharmacist approval on every plan, the plan check, conservative escalation when unsure |
| A medicine is misread from a photo | Wrong plan | Barcode cross-check, patient confirmation, low-confidence cases sent to the pharmacist |
| Band false alarms | Patients stop trusting alerts | Personal baselines, rest-only detection, amber alerts reviewed before they escalate |
| Overclaiming glucose detection | Credibility with clinical judges | Always say the band notices warning signs and prompts a check; it doesn't measure glucose |
| Seen as just a reminder app or device | Lower originality score | Plan → Take → Check: the re-planned schedule, pharmacist approval, and the live band |
| Live demo fails | A weak pitch | Own hotspot, HTTPS deployment, demo clock and reset button, recorded backup video, spare band and tag |
| Too much scope for 5 days | Half-finished parts | Build in the order below; each day must work end to end; cut to 2 tags if behind by day 3 |

### Build plan: 5 days before the hackathon

| Day | Done when |
|---|---|
| Day 1 (Sat 21 Nov) | The full flow works end to end with fake data: scan → console → approve → schedule. Parts bought |
| Day 2 (Sun 22 Nov) | Real rules engine for the demo drugs, real app and console screens, countdown |
| Day 3 (Mon 23 Nov) | Band sending heart rate and tremor to the app; tags showing doses and detecting pickups; alerts reaching the console |
| Day 4 (Tue 24 Nov) | Polish, Arabic, all band modes and tag features, the evidence numbers |
| Day 5 (Wed 25 Nov) | Pitch deck, full rehearsals, backup video recorded |
| Hackathon (26–28 Nov) | Fixes and polish only; no new features |

### Roadmap (after the hackathon)

- More languages (Urdu, Hindi, Bengali and others).
- Links to certified glucose meters and CGMs, so the band's warnings are confirmed with a real reading.
- A custom PCB for a smaller band, and on-band machine-learning models.
- Fasting before a procedure, with a hospital partner.
- Health-system contracts and GCC expansion.

## Shopping list (buy in Qatar)

- Buy from shops that have the parts in stock locally; listings that ship from abroad can take longer than 5 days.
- Buy spares: two of every sensor and one or two extra boards.
- Phone the shops to confirm stock before you go. Both local shops below are closed on Friday, so shop on Saturday 21 Nov (Day 1) at the latest.

| Shop | Where | Phone | Hours |
|---|---|---|---|
| Voltaat | Duhail, near Landmark Mall | +974 5034 8228 | Saturday to Thursday, 10am to 7pm |
| SMARTQAT | Gulf Market, Gharrafa, 1st floor, office 112 | +974 5994 8356 | Sunday to Thursday 7am to 3pm, Saturday 8am to 3pm |

The MAX30101, the LSM6DSO, the XIAO ESP32-S3, and the ESP32-C3 SuperMini are the parts least likely to be in stock locally. Ask about them first. Besomi in the UAE lists the XIAO ESP32-S3 Sense and the SparkFun MAX30101 board, but its delivery terms for Qatar are not confirmed.

### Band (parts for 2 bands)

- 2× Seeed XIAO ESP32-S3. The firmware supports only this board. If no shop has it, buy any ESP32-S3 dev board for a breadboard band on Days 2 and 3.
- 2× LSM6DSO 6-axis motion sensor breakout. If no shop has it, buy any IMU breakout for the breadboard band and tell lane C.
- 2× MAX30101 heart-rate breakout, not the MAX30102. The SparkFun board routes the sensor through a MAX32664 hub chip, so check that its green channel can be read before you choose it. If no shop has a MAX30101 by Saturday, ask the team before you buy a MAX30102.
- 4× stainless-steel snaps + 2× small op-amp (MCP6001 or similar) + resistors
- 2× 10 mm coin vibration motor + small transistor
- 2× flat LiPo with a protection circuit, 150–250 mAh
- Silicone strap (20 or 22 mm), thin silicone wire, TPU and PETG filament

### Tags (5 tags + 1 spare)

- 6× ESP32-C3 SuperMini
- 6× 1.54" e-paper module, 200 × 200, all the same model. Write down the driver IC from the listing, for example SSD1681, and tell lane C.
- 6× LED (or WS2812 RGB LED)
- 6× small buzzer
- 6× LIS3DH accelerometer, all the same. Buy MPU6050 or ADXL345 only if no shop has the LIS3DH, and then buy one type for all six.
- USB cables and a multi-port USB charger for the demo table

### Tools and wiring

- Soldering iron, solder, flux, and desoldering wick
- Perfboard, pin headers, and thin wire for the bands and the tags
- Breadboard and jumper wires for the first band and tag

### For the demo

- Finger pulse oximeter (from any pharmacy)
- Small DC motor + off-centre weight + driver for the vibration rig
- A way to measure the rig's true speed: a hall sensor with a small magnet, a tachometer, or a phone accelerometer app. The team chooses one for U37.
- 5 real medicine boxes for Abu Khalid's medicines

## Required outputs for the organizers

From the registration conditions, the team must submit by the organizers' deadlines:

- A prototype or demo link
- A pitch deck
- A team profile
- A market rationale
- An implementation plan
- A business case, presented in the pitch (Launchpad track)
