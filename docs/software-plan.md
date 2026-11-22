# Reflow software plan

This plan splits the software work of Reflow into 41 units. A unit is one change that ends in a check you can run. `docs/project-brief.md` holds the product, the clinical rules, the hardware, and the demo script, in the team's words. `docs/brief-review.md` checks the brief's facts and lists what this plan changed. `docs/verified-facts.md` holds every fact someone confirmed from a real source in a session. This file says how to build the software side, who builds which part, and in what order.

Reflow has five parts. The patient app and the pharmacist console are one Next.js web app. The backend is Supabase. The Reflow Band talks to the patient app over Bluetooth. The Reflow Tags talk to the backend over Wi-Fi.

## How to read this

- Each unit has an id, a lane, the units it depends on, the skills to load, its inputs, what to build, and a check.
- Every input carries a status tag. `AGENTS.md` defines the five tags and what to do for each one.
- Mark a unit done only when its check passes. Paste the check output in the pull request.
- Units in different lanes run in parallel. A unit may start on a branch stacked on an open dependency. It merges only after the dependency merges. `AGENTS.md` rule 12 says how.
- Build every band and tag unit against the simulators first. The boards arrive on Day 1 at the earliest, and they get soldered after that.
- A line marked HUMAN TASK is work for a person. An agent does not attempt it. A unit merges when its agent check passes. The HUMAN TASK closes later, when a person writes `HUMAN DONE` on the pull request with the evidence.
- The brief says the team has 5 people. This plan has 3 builders and 1 reviewer. The reviewer is Claude, running on the repo owner's computer.
- This is a hackathon prototype with fictional patients. Every safety rule below still applies, because the demo shows how the real product behaves.
- Every unit with a screen follows "Design", and its pull request holds the screenshots that rule 9 of "Design" asks for.

## Decisions that shape every unit

| Decision | Choice | Reason |
|---|---|---|
| One web project | Next.js with the App Router, React, and TypeScript, in `web/`. The patient app lives under `/`, the console under `/console`. | The brief asks for one codebase with the console. One build and one deploy. |
| Deploy from Day 1 | U01 connects the repo to Vercel. Every merge to `main` deploys to one production URL over HTTPS. | The camera, Web Bluetooth, and the service worker need HTTPS. Phone checks on Day 1 to Day 3 need a real URL. |
| Backend | Supabase: Postgres, Auth, Realtime, Storage, and Cron. | Postgres row-level security enforces the four roles in one place. Realtime pushes plan changes to the phone and the console. The brief lists Supabase first. |
| Writes that matter go through functions | Approving, editing, accepting, and activating a plan are Postgres functions that check the caller's role and pharmacy. No client writes those tables directly. | The brief: "A named pharmacist approves every plan." A hidden button is not a permission. |
| AI never decides | Code under `web/lib/engine/` is pure TypeScript. ESLint's `import/no-restricted-paths` bans imports from `web/lib/ai/` and any network package, and `no-restricted-globals` bans `fetch`, `XMLHttpRequest`, and `WebSocket` there. A permanent test lints a forbidden snippet and expects the error. | The brief: "The AI reads, but never decides." The rule makes the boundary a CI failure. |
| Rules | One YAML file per drug class in `rules/`. A prebuild script checks each file against a schema and compiles it to JSON in `web/generated/`. | The brief asks for YAML rules with an id, a version, a source, and a reviewer. Next.js does not load YAML or files outside `web/` without help. |
| Unsigned rules | A rule with `reviewer: null` can produce an approvable plan line only for a patient marked fake. For any other patient, the console blocks approval. | The brief: every rule "must be checked against IDF-DAR 2026 and pharmacy references before it is used." The demo can run on draft rules. A real patient cannot. |
| Patient text | Every dosing, alert, and safety string comes from a template file in `shared/templates/<lang>/<feature>.json`. The `Message` component takes a template id and typed parameters: numbers, slot ids, medicine ids, and times. No parameter is free text. Pharmacist notes stay in the console. | The brief: "No AI-written dosing text." One file per feature lets lanes edit templates in parallel. |
| Only the accepted plan runs | The countdown, reminders, tags, and band read only the active version, which the patient accepted. A draft shows "waiting for pharmacist" and a list of medicines, with no time and no dose. | The brief: "Every change creates a new version the patient must accept." No plan reaches the patient before a pharmacist approves it. |
| One clock | The server's time is the reference. `web/lib/clock/` estimates the phone's skew from `/api/clock` and adds the demo offset. The tags do the same. The phone writes skew-corrected time to the band. Every time is stored in UTC and shown in `Asia/Qatar`. | A phone's own clock can be seconds off. The demo jumps to 5 minutes before iftar, and every device must jump together. |
| Devices fire on their own clocks | The band and each tag hold the dose times and fire by their own corrected clock. The network carries the schedule, not the trigger. | A buzz or a light that waits for a message on a hotspot arrives late. |
| Tag link | Each tag polls `GET /api/tags/<id>` over HTTPS every 5 seconds [DEFAULT D4], with keep-alive and an ETag. Pickups go to `POST /api/tags/<id>/events`. | Vercel functions do not hold open sockets. The tags fire on their own clocks, so a faster poll buys nothing. Keep-alive avoids a TLS handshake per poll. |
| Band link | Web Bluetooth in Chrome on Android, with the custom GATT service in the brief. Each notification fits in 20 bytes. The app relays summaries and events to Supabase. | Chrome on Android may keep the default MTU, which leaves 20 bytes per notification. |
| Wearing-off runs in the app | The band sends the tremor share per minute. The app computes the wearing-off curve against the real dose times from `DoseLog`. | The brief compares signals "with the real dose, not the planned one". The real dose time lives in the database, not on the band. |
| Push | Web Push with VAPID keys from a Next.js route, sent with high urgency. While the app is open, the app shows the dose notification at the countdown's zero. During the demo, the app holds a screen wake lock. | Chrome on Android delivers Web Push through FCM already, so a Firebase account adds nothing. A push from a per-minute job can land up to a minute late. A local notification at zero does not. |
| Firmware | PlatformIO with the Arduino framework, in `firmware/`, with the platform version pinned. The band uses a Seeed XIAO ESP32-S3, the tags an ESP32-C3 SuperMini. Signal processing, detection, and the tag's due-window logic live in plain C++ libraries with no Arduino include. | One build tool for both boards and for host tests. `pio test -e native` runs the detection code on a laptop and in CI. |
| FFT | A small radix-2 FFT in `reflow_dsp`, not esp-dsp. | esp-dsp runs only on the ESP32, so host tests could not cover it. A 256-point FFT every 2.5 seconds is light work for the ESP32-S3. |
| Thresholds | Every band threshold lives in `shared/band-thresholds.json`. A script writes `firmware/lib/reflow_dsp/thresholds.h` from it, and CI fails if the two differ. | One file holds each number. |
| Fake data | Seed data lives in `supabase/seed/`. Every fake row and JSON file is marked fake. Demo controls act only on rows of the demo pharmacy. Any screen that shows simulated band or tag data says "simulated". | Judges ask whether the live data is real. The answer must be visible. |
| Stack | Next.js, React, TypeScript, Vitest with Testing Library, Playwright, zod, Supabase JS, `@anthropic-ai/sdk`, `@zxing/library`, `web-push`, a prayer-time library chosen in U07, and a server canvas library chosen in U27. The UI packages in "Design". A hand-written service worker and `app/manifest.ts`, with no PWA package. PlatformIO with the Arduino framework. | Common tools that AI agents know well. Any other package needs a reason in the pull request. |
| UI kit | Tailwind CSS 4 and shadcn/ui, with the rest of the UI packages in "Design". U05 sets them up once. Every later screen uses them. | Judges see the screens first. One kit and one set of tokens keep 14 screen units built by 3 people looking like one product. |
| Team document | A unit may use text and values from `docs/project-brief.md` with that file as the source. A clinical value from the brief carries the tag CLINICAL DRAFT until a named reviewer confirms it. | The brief says of its own drug table: "Every rule in this table is a draft." |

## The clock

Today is Friday 20 November 2026. The build runs for 5 days, Saturday 21 November to Wednesday 25 November. The hackathon runs from Thursday 26 November to Saturday 28 November, and the brief allows only fixes and polish there.

| Day | "Done when" from the brief | Units |
|---|---|---|
| Fri 20 Nov, today | Not in the brief. | HUMAN TASK: confirm local stock of every band and tag part by phone or online, using the brief's shopping list. Order online today what no local shop has. The local shops in the shopping list are closed on Friday. |
| Day 1, Sat 21 Nov | The full flow works end to end with fake data: scan, console, approve, schedule. Parts bought. | Lane A: U01, U02, U03, U05, U04, U06, U17, U20. Lane B: U08, U12, U13, U18, U19. Lane C: U27, U31, U30. HUMAN TASK: buy the parts in the morning, then start printing the band case and the tag holders. |
| Day 2, Sun 22 Nov | Real rules engine for the demo drugs, real app and console screens, countdown. | Lane A: U21, U22, U23, U28. Lane B: U07, U09, U10, U11, U14, U15. Lane C: U32, U33, U29. HUMAN TASK: solder and flash the first band and the first tag. |
| Day 3, Mon 23 Nov | Band sending heart rate and tremor to the app. Tags showing doses and detecting pickups. Alerts reaching the console. | Lane A: U24. Lane B: U16 if time allows. Lane C: U34, U35, U36, and U29 on the real tag. HUMAN TASK: solder the remaining tags. |
| Day 4, Tue 24 Nov | Polish, Arabic, all band modes and tag features, the evidence numbers. | Lane A: U40, then cut units. Lane B: U39. Lane C: U37, U38. HUMAN TASK: Arabic review, rule review, rig and oximeter readings. Feature freeze at 22:00 [DEFAULT]. |
| Day 5, Wed 25 Nov | Pitch deck, full rehearsals, backup video recorded. | Lane A: U40 rehearsals. Lane C: U41. HUMAN TASK: deck, rehearsals, video. |

- The longest chain is U01, U02, U03, U17, U18, U19, U20, U21, U22, U24, U40. It holds 11 units, and the first 7 must land on Day 1 for the brief's Day 1 line. Each merge waits for one review. If the review queue is the limit, U21 moves to the morning of Day 2, and the "schedule" part of the Day 1 line moves with it.
- The band chain is U30, U33, U34, U38, U40. It needs a soldered band by the end of Day 2. If the XIAO or an IMU is not in stock locally, use any ESP32-S3 dev board with any IMU breakout on a breadboard for Days 2 and 3. The `band` environment selects the board with a build flag. The MAX30101 has no such stand-in: if no shop has it by Saturday, the team chooses between waiting for a delivery and the MAX30102, which has no green LED. See "Open questions".
- The demo does not happen in Ramadan. The demo clock moves every device to a day of Ramadan 2027 [D13].

## What the team must supply

Each row is NEEDS HUMAN. The unit leaves the field `null` with a `reason` and builds everything else. The app shows the reason where the value would be.

| Input | Needed by | Until it arrives |
|---|---|---|
| The GitHub accounts of Yahia and Abdullah | U01 | Only Salih's account, `SalihAwesome`, is on the repo. |
| The 5 demo boxes for Abu Khalid's medicines, and 30 boxes for the accuracy count, each photographed from the front on a plain background | U08, U09, U10, U39 | U08 holds the five demo drugs with `photo: null`. |
| The official Ramadan 2027 timetable for Doha, from Awqaf | U07 | U07 computes times with the library and marks every day "not checked against the official timetable". |
| The day of Ramadan 2027 that the demo uses | U06, U07 | U06 uses the date in `fake-window.json` with `"status": "default"`. |
| A pharmacist or pharmacy student who signs each rule, the risk table, and the break-the-fast thresholds | U12, U13, U15, U22 | Every clinical value stays CLINICAL DRAFT. Only fake patients get approvable plans. |
| Whether basal insulin is "Adjust" as in the demo table, or "Adjust + Prescriber" as in the rule table | U13, U15 | The brief says both. The rule uses "Adjust + Prescriber", the stricter one. |
| A native Arabic speaker who reviews every template | U14 | Each Arabic template has `reviewedBy: null`, and U14's check lists the open ones. |
| The text and the citation of the religious guidance on breaking the fast, glucose checks, inhalers, and injections, from Awqaf or another recognised authority, and the scholar who reviews it | U19, U22 | The IDF-DAR 2026 guidance per risk level in `docs/verified-facts.md` covers whether to fast. Each other topic shows "Religious guidance: ask a scholar", with no ruling of its own. A scholar reviews both before they show. |
| Which band board, band IMU, tag accelerometer, and e-paper panel with its driver IC were bought | U27, U29, U33 | The band assumes the XIAO ESP32-S3 with an LSM6DSO. The tags assume an LIS3DH and a 1.54 inch 200 by 200 panel. Each driver sits behind a build flag. |
| How the vibration rig's true frequency is measured: a tachometer, a hall sensor, or a phone accelerometer app | U37 | U37 builds the rig and leaves the reference column empty. |
| Whether the demo may show one earlier day of band history, recorded on the rig and labelled "recorded earlier" | U36, U40 | The wearing-off rule needs a rise "at the same hours on 2 or more days". With one day, the console stays green, and the demo's amber step does not happen. |
| The Anthropic API key, the Supabase project, the Vercel account, and the field hotspot's name and password | U01, U03, U10, U29 | HUMAN TASK. Keys go in Vercel's settings, `.env.local`, and `firmware/**/secrets.h`, which git ignores. |

## Defaults

The plan chose these values. None has a clinical or scientific source. Each one goes into its data file with `"status": "default"`, and the app never presents it as measured or cited.

| Id | Default | Stored in |
|---|---|---|
| D1 | Slot times. Iftar is the maghrib time. Suhoor is the patient's suhoor meal time from the profile, and 45 minutes before fajr when the patient gives none. Night is 3 hours after iftar. | `shared/slots.json` |
| D2 | The suhoor deadline warning fires 20 minutes before fajr, and only when the active plan has a suhoor dose that is not yet taken. The 20 minutes come from the brief's example text. | `shared/slots.json` |
| D3 | A dose is due from its slot time until 2 hours later. A suhoor dose is due until fajr. Outside that window, a pickup is "not now". | `shared/slots.json` |
| D4 | A tag polls every 5 seconds. Its light stays on until the box is picked up or the due window ends. | `shared/tag-protocol.json` |
| D5 | At a dose moment, the app notification, the band buzz, and the tag lights fire within 1 second of each other, measured on video. | U38 |
| D6 | The plan check warns when more than 6 tablets land in one slot. | `shared/plan-check.json` |
| D7 | Box reading. Each of brand, active ingredient, strength, and dosage form needs a confidence of at least 0.85. A fuzzy match needs a similarity of at least 0.9 after the names are folded to lower case and stripped of spaces and punctuation. A barcode and an AI reading that differ in product, strength, or release type make the medicine "unconfirmed", and so does any value below these limits. | `shared/box-reading.json` |
| D8 | A demo band builds its baseline from 5 minutes at rest and labels it "short baseline". A short baseline never counts as the brief's 2 to 3 day baseline. | `shared/band-thresholds.json` |
| D9 | The first value of every band threshold. U32 sets each one and states how. Change a threshold only with a recording that justifies it, never to make a check pass. | `shared/band-thresholds.json` |
| D10 | Alert level per event. Red: SOS, fall, convulsive seizure, a logged glucose outside the break-the-fast thresholds, "I broke my fast" with such a glucose value. Amber: low-sugar warning, heart rate too low, wearing-off, missed dose, "I broke my fast" with no glucose value. Green: wrong-box pickup, dose taken late. | `shared/event-types.json` |
| D11 | Traffic light. Red while the patient has an open red alert. Amber while the patient has an open amber alert. Green otherwise. Only a pharmacist closes a red or amber alert. | `shared/event-types.json` |
| D12 | Each photo is shrunk to 1,000 px wide, as the brief says, and sent as JPEG at quality 0.8. | `shared/box-reading.json` |
| D13 | The demo runs in Doha on one day of Ramadan 2027 that the team names. Only Doha has a timetable. | `shared/demo.json` |
| D14 | The box-reading model is `claude-sonnet-5-5`, called with a JSON schema for its output. U10 confirms the call shape with the `claude-api` skill. | `shared/box-reading.json` |
| D15 | The band sends one summary per minute. The raw stream is off unless the console turns it on for a recording. The band stores up to 48 hours of events, as the brief says. | `shared/band-protocol.json` |
| D16 | Demo accounts sign in with an email and a password from the seed. The real product would use phone sign-in. | `supabase/seed/` |
| D17 | A medicine whose identity, strength, or frequency is not confirmed gets an "unscheduled, pharmacist decides" line, with no slot, no dose, and no label. The plan cannot be approved until the pharmacist resolves it. A strength or frequency that the patient typed shows as "patient-entered" until the pharmacist confirms it. | `web/lib/engine/` |
| D18 | Band mode per medicine class. Beta-blocker: heart rate too low. Insulin and sulfonylureas: low-sugar warning. Levodopa: wearing-off. Antiepileptics: convulsive seizure and the short-sleep warning. Every patient: sleep, SOS, fall, and the dose buzz. The brief ties some modes to a change, such as a beta-blocker "moved to iftar". This plan turns them on for the whole class, and the console says so. | `shared/band-modes.json` |
| D19 | A box photo stays until the pharmacist approves the plan, then is deleted unless the patient chose to keep it. | `supabase/` |
| D20 | One `DoseLog` per scheduled dose. The first pickup inside the due window sets the inferred time. The patient's "taken" or "not taken" overrides it. | `web/lib/engine/` |
| D21 | Push messages go with high urgency and a time to live of 10 minutes. | `shared/notifications.json` |
| D22 | IDF-DAR edge cases that the paper leaves open. A value on a shared band edge, such as eGFR 45, takes the band with more points. A total of 3.25 counts as moderate, and a total below 0, possible with CGM, counts as low. The first two choices are the more cautious reading. A pharmacist confirms them. | `shared/clinical/idf-dar.json` |
| D23 | Abu Khalid's answers for the demo, a fictional profile built from the brief's story: type 2 diabetes (0), 15 years (0.5), standard basal insulin Glargine 100 and gliclazide MR (1 + 0.5), hypoglycemia less than once a week (0.5), A1c 7.5 to 9% (0.5), glucose monitoring suboptimal (1), no macrovascular disease (0), eGFR 45 to 60 for "mild kidney problems" (2), no other microvascular complication (0), normal cognition and no frailty (0), low-intensity labour (0), no fasting-focused education (1), fasting under 16 hours (0). The total is 7.0, high risk. | `supabase/seed/` |

## Design

Reflow must look like a finished product in the demo. Many patients are older, read Arabic first, and use the app on a phone. The pharmacist uses the console on a laptop and reviews many cases in a row. The patient screens use large type, one main action per screen, and plain words. The console shows more on one screen.

### UI packages

Each package below existed on npm on 21 November 2026, as `docs/verified-facts.md` records. Read the installed version and its real exports before you call it.

| Package | Use it for |
|---|---|
| `tailwindcss` 4 and `@tailwindcss/postcss` | All styling. The tokens live in one `@theme` block in `web/app/globals.css`. |
| shadcn/ui, through the `shadcn` CLI | Buttons, dialogs, sheets, tabs, forms, and other parts. The CLI copies each component into `web/components/ui/`. Restyle those files with the tokens. Do not leave them in the default shadcn look. |
| `clsx`, `tailwind-merge`, and `class-variance-authority` | One `cn()` helper, and typed variants for components that have them. shadcn installs these. |
| `lucide-react` | Every icon. No other icon set. |
| `motion` | Enter and exit animations, layout changes, and the dose moment. Use plain CSS transitions for hover and fades. |
| `sonner` | Short confirmations, such as "Plan saved". |
| `recharts` | Every chart: the heart-rate and tremor trend, the wearing-off curve, and the console figures. |
| `@number-flow/react` | The countdown digits on screen 6. |

### Design rules

1. U05 writes `web/DESIGN.md` and the tokens. No later unit adds a color, a font size, a radius, or a shadow of its own. A unit that needs a new token adds it to `DESIGN.md` and `globals.css` in the same pull request and says why.
2. No arbitrary Tailwind values, such as `text-[13px]` or `bg-[#1a2b3c]`. A test in U05 fails on them anywhere in `web/app/` and `web/components/`.
3. Arabic mirrors the layout. Use logical classes only: `ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`, `text-start`, `text-end`. A test in U05 fails on `ml-`, `mr-`, `pl-`, `pr-`, `left-`, `right-`, `text-left`, and `text-right`. Arrows and chevrons flip in Arabic.
4. A label, an alert level, or a traffic-light state never relies on color alone. Each one also has its word and its icon.
5. A safety alert is never only a toast. A red or amber alert is a screen or a banner that stays until the patient acknowledges it. Sonner is for confirmations only.
6. Every animation has a purpose: it shows where something came from, what changed, or that the dose moment arrived. Under `prefers-reduced-motion`, motion becomes a fade or nothing. Load `animate` before you add one.
7. Patient screens use a body size of at least 18 px and tap targets of at least 48 by 48 px [DEFAULT]. U05 writes both into `DESIGN.md`, marked as plan defaults with no cited source.
8. Every screen has a loading state, an empty state, and an error state, and the error state says what the patient can do next, from a template.
9. Before you open the pull request, run the `impeccable` critique on each screen you built and fix what it finds. Then take screenshots with the `run` skill at 412 by 915 px [DEFAULT], in English and in Arabic, and paste them in the pull request. The console screens also get one screenshot at 1440 by 900 px.

## Skills

Load the skills a unit names before you write code. If your tool cannot load a skill, say so in the pull request and continue. Do not imitate a skill from memory.

| Skill | Use it for | Units |
|---|---|---|
| `pstack:tdd` | Write the unit's check as a failing test first. | Every unit with code |
| `pstack:typescript-best-practices` | All TypeScript. | Every unit under `web/` |
| `coding-skills:parse-dont-validate` | Loaders and parsers that return a typed value or a typed error. | U02, U08, U09, U10, U13, U30 |
| `coding-skills:clocks-and-time` | UTC, `Asia/Qatar`, the demo offset, skew, and device clocks. | U06, U07, U21, U23, U28, U29, U30, U34, U38 |
| `coding-skills:unicode-pitfalls` | Arabic text, right-to-left layout, and name matching. | U05, U11, U14, U27 |
| `coding-skills:floating-point` | FFT, band power, and thresholds. | U31, U32 |
| `backend-design:data-modeling-discipline` and `backend-design:migration-safety` | The schema and every migration. | U03, U04, and any unit that adds a migration |
| `backend-design:auth-and-authorization` and `backend-design:security-discipline` | Roles, row-level security, plan functions, device tokens, secrets. | U03, U04, U10, U20, U28 |
| `backend-design:idempotency-and-side-effects` | Events that a device may send twice. | U24, U28, U35 |
| `claude-api` | The box-reading call. | U10 |
| `impeccable` | The design of every screen, and the critique before each pull request. | U05, U06, U17 to U22, U24 to U26, U35, U36, U40 |
| `design-taste-frontend` | The look of the app shell, the patient screens, and the console. | U05, U20, U21, U24 |
| `frontend-design:frontend-design` | Turning the tokens into finished screens that do not look like a template. | U05, U17 to U22, U24, U35 |
| `mobile-native` | The installed web app on Android: safe areas, tap feedback, no zoom on inputs, the 100vh bug. | U05, U17, U18, U21, U22, U35 |
| `animate` | Every animation: what moves, its curve, and its length. | U05, U21, U22, U24, U35, U40 |
| `ask-sonner` | Setting up the toasts once. | U05 |
| `dataviz` | Every chart and the traffic light. | U24, U26, U35, U36 |
| `break-ui` | Stress the screens with long names, Arabic text, and missing values. | U18, U20, U21, U24 |
| `emil-design-eng` | The last polish on the screens the demo shows. | U21, U40 |
| `run` | Start the app and see the change work. | Every unit with a screen |
| `pstack:technical-writing` and `pstack:unslop` | Every document and every pull request text. | U02, U30, U39, U41 |
| `pstack:interrogate` | A second opinion from other models on a risky unit. | U11, U12, U15, U20, U32 |
| `security-review` | A security pass before merge. | U03, U10, U20, U28 |
| `pstack:fix-ci` | A failing workflow. | U01, and any unit whose workflow fails |
| `commit-commands:commit-push-pr` | One branch and one pull request per unit. | Every unit |
| `code-review` | Review the diff before the pull request opens. | Every unit |
| `codex-delegate` and `claude-delegate` | Hand a whole unit to another agent, then review its diff. | Any unit |

## Unit map

```mermaid
graph LR
  U01 --> U02 --> U03 --> U04
  U01 --> U05
  U02 --> U06
  U03 --> U06
  U02 --> U07
  U02 --> U08
  U08 --> U09
  U08 --> U10
  U04 --> U11
  U09 --> U11
  U10 --> U11
  U02 --> U12
  U08 --> U13
  U13 --> U14
  U07 --> U15
  U12 --> U15
  U13 --> U15
  U15 --> U16
  U03 --> U17
  U05 --> U17
  U17 --> U18 --> U19 --> U20 --> U21
  U06 --> U21
  U14 --> U22
  U21 --> U22
  U21 --> U23
  U20 --> U24
  U22 --> U24
  U23 --> U24
  U24 --> U25
  U21 --> U26
  U01 --> U27
  U03 --> U28
  U06 --> U28
  U27 --> U28
  U02 --> U29
  U02 --> U30
  U01 --> U31
  U30 --> U32
  U31 --> U32
  U30 --> U33
  U31 --> U33
  U32 --> U34
  U33 --> U34
  U03 --> U35
  U05 --> U35
  U06 --> U35
  U30 --> U35
  U21 --> U36
  U35 --> U36
  U34 --> U37
  U23 --> U38
  U28 --> U38
  U29 --> U38
  U34 --> U38
  U35 --> U38
  U11 --> U39
  U15 --> U39
  U24 --> U40
  U36 --> U40
  U38 --> U40
  U39 --> U40
  U37 --> U41
  U39 --> U41
```

| Track | Units | Brief section |
|---|---|---|
| Foundation | U01 to U06 | System architecture, Tech stack |
| Plan: medicines and rules | U07 to U16 | AI medicine identification, Fasting rules engine |
| Patient app and console | U17 to U26 | Patient app, Pharmacist console |
| Take: tags | U27 to U29 | Reflow Tags hardware |
| Check: band | U30 to U37 | Reflow Band hardware, Band firmware |
| Integration and demo | U38 to U41 | How the app, band and tags work together, Evidence, Demo script, Required outputs |

## Who does what

Three people share the units. Each person runs an AI agent of their own. Claude, the reviewer, reviews and merges every pull request. `AGENTS.md` holds the review loop.

| Lane | Owner | Units, in order | Cut first if behind | Waits on another lane for |
|---|---|---|---|---|
| A. App, console, and demo | Yahia | U01, U02, U03, U05, U04, U06, U17, U20, U21, U22, U23, U28, U24, U40 | U26, then U25 | U19 from lane B, before U20. U14 from lane B, before U22. U27 from lane C, before U28. U36 and U38 from lane C, and U39 from lane B, before U40. |
| B. Medicines, rules, and AI | Salih | U08, U12, U13, U18, U19, U07, U09, U10, U11, U14, U15, U39, U16 | U16 | U02 from lane A, before anything. U17 from lane A, before U18. U04 from lane A, before U11. |
| C. Band, tags, and evidence | Abdullah | U27, U31, U30, U32, U33, U29, U34, U35, U36, U37, U38, U41 | Cut to 2 tags, then U37's heart-rate check | U01 and U02 from lane A, before anything. U03, U05, and U06 from lane A, before U35. U21 from lane A, before U36. U23 and U28 from lane A, before U38. U39 from lane B, before U41. |

- Lane A starts alone. Nothing else can start until U01 merges, and most units wait for U02. Lane A opens U02 within hours of U01.
- Lane C also owns the HUMAN TASKS of the hardware: soldering, printing, and flashing. Lanes A and B help with soldering on Day 3 once their Day 2 units merge. The brief says everyone can work on hardware.
- When a lane waits on another lane, its owner takes the next unit in the lane that has no open dependency, or stacks the next unit on the open one. If there is none, the owner takes a cut unit or a HUMAN TASK, and tells the team.
- Nobody edits a file that another lane's open pull request edits. Templates live in one file per feature for this reason.

## Foundation

### U01. Scaffold the repo, the workflow, and the deploy

**Lane.** A. **Depends on.** None.

**Skills.** `pstack:tdd`, `pstack:fix-ci`, `commit-commands:commit-push-pr`.

**Build.**
- [ ] HUMAN TASK. Add Yahia and Abdullah as collaborators, and protect `main` so that a merge needs the workflow to pass.
- [ ] Create `web/` with Next.js, React, TypeScript, Vitest, Testing Library, and ESLint run directly, not through `next lint`. Read the installed version of each package before you call it.
- [ ] Make `npm test` run Vitest once and exit. It must not start watch mode.
- [ ] Create `rules/`, `shared/`, `shared/templates/en/`, `shared/templates/ar/`, `supabase/`, and `tools/`. Write a prebuild script that validates `rules/*.yaml` and copies the compiled rules and the shared JSON into `web/generated/`. Set `turbopack.root` and `outputFileTracingRoot` if the build needs files outside `web/`.
- [ ] Create `firmware/platformio.ini` with environments `band`, `tag`, `rig`, and `native`. Pin the platform version and the board ids, and record them in `docs/verified-facts.md`. Add `firmware/lib/reflow_dsp/` with one trivial test.
- [ ] Add `.gitignore` entries for `node_modules/`, `.next/`, `web/generated/`, `.env*.local`, `firmware/.pio/`, and `firmware/**/secrets.h`.
- [ ] Add `.github/workflows/ci.yml` with three jobs: `web` runs `npm ci`, `npm run lint`, `npm test`, and `npm run build`. `firmware` runs `pio test -e native` and `pio run -e band -e tag -e rig`, with `~/.platformio` cached. `db` runs `supabase start` without the services the tests do not need, then the policy tests. Each job skips with success when its folder did not change, so required checks never stay pending.
- [ ] Add the engine boundary rules from "Decisions" and a permanent test that lints a forbidden snippet in `web/lib/engine/` and expects each error.
- [ ] HUMAN TASK. Connect the repo to Vercel with `web/` as the root, so every merge to `main` deploys to production. Record the URL in `AGENTS.md`.
- [ ] Write the "Commands" section of `AGENTS.md`. Include how to get a host C++ compiler on Windows for `pio test -e native`, such as MinGW-w64 or WSL.

**Check.** The workflow passes on a pull request that holds one trivial test in `web/` and one in `firmware/`. The boundary test passes. After the HUMAN TASK, the production URL serves the placeholder page over HTTPS.

### U02. Write the shared contracts and the stubs

**Lane.** A. **Depends on.** U01.

**Skills.** `coding-skills:parse-dont-validate`, `pstack:technical-writing`, `pstack:unslop`, `pstack:tdd`.

**Inputs.**
- The core data model, the four labels, the three slots, and the event types in the brief.
- Defaults D1, D3, D4, D10, D11, D15, D18, D21.

**Build.**
- [ ] Create `shared/slots.json`, `shared/labels.json`, `shared/event-types.json`, `shared/band-modes.json`, `shared/notifications.json`, and `shared/tag-protocol.json`, with every default marked `"status": "default"`.
- [ ] Write a zod schema and a loader for each file in `web/lib/contracts/`. A loader fails on an unknown field, on a default with no `status`, and on a `null` with no `reason`.
- [ ] Write the TypeScript types of the data model: `Patient`, `Medicine`, `Confirmation`, `RiskAssessment`, `Plan`, `PlanVersion`, `PlanLine`, `Rule`, `DoseLog`, `BandSummary`, `BandEvent`, `TagEvent`, `Alert`. Each event links to a plan version. A `PlanLine` is scheduled, unscheduled, or waiting for a prescriber.
- [ ] Write three interfaces with a stub each: `readBox(photo, barcode)` in `web/lib/reading/`, and `fastingWindow(city, date)` and `draftPlan(patient, medicines, window)` in `web/lib/engine/`. Each stub returns a fixed result from `supabase/seed/fake-reading.json`, `fake-window.json`, or `fake-plan.json`, each marked fake. U11, U07, and U15 replace them. No screen imports a stub directly.
- [ ] Write the `Message` component and `renderTemplate(id, params, lang)`, with the typed parameters from "Decisions". The template loader merges every file under `shared/templates/<lang>/`.
- [ ] Write `docs/tag-protocol.md` with the tag's poll response, the ETag rule, and the event body.

**Check.** A test loads every shared file. Tests prove that an unknown field fails to load, that a `null` with no `reason` fails, and that `Message` rejects an id no template file holds. A type test proves that no `Message` parameter accepts a free string.

### U03. Build the schema, the roles, and the plan functions

**Lane.** A. **Depends on.** U02.

**Skills.** `backend-design:data-modeling-discipline`, `backend-design:migration-safety`, `backend-design:auth-and-authorization`, `backend-design:security-discipline`, `security-review`, `pstack:tdd`.

**Inputs.**
- The core data model, the privacy section, and the four roles in the brief: patient, caregiver, pharmacist, admin.
- Whether Supabase encrypts data at rest on the project's plan [UNVERIFIED]. Confirm it in Supabase's documentation and record it.

**Build.**
- [ ] Write the migrations in `supabase/migrations/` for every type in U02, plus `pharmacies`, `caregiver_links`, `plan_edits`, `audit_log`, `push_subscriptions`, `tags`, `tag_bindings`, and `demo_state`.
- [ ] A plan has versions. A version is draft, approved, active, or ended. Only one version per plan is active, and only after the patient accepts it.
- [ ] Turn on row-level security on every table. A patient reads their own rows. A caregiver reads the rows of a linked patient. A pharmacist reads the rows of patients who chose their pharmacy. An admin reads everything.
- [ ] No role writes `plans`, `plan_versions`, or `plan_lines` directly. Write the functions `approve_plan_version`, `edit_plan_line`, and `accept_plan_version`. Each checks the caller's role, the patient's pharmacy, and the exact version id. U20 and U21 call them.
- [ ] The console reads a plan only through `view_plan`, which writes an audit row. A trigger writes an audit row on every change to a plan table.

**Check.** Policy tests prove that one patient cannot read another patient's plan, that a patient and a caregiver cannot call `approve_plan_version`, that a pharmacist of another pharmacy cannot approve, that a direct insert into `plan_lines` fails for every role, and that `view_plan` and every edit add an audit row.

### U04. Build storage, the seed, and the demo reset

**Lane.** A. **Depends on.** U03.

**Skills.** `backend-design:security-discipline`, `pstack:tdd`.

**Inputs.** Demo sign-in [DEFAULT D16]. Photo retention [DEFAULT D19].

**Build.**
- [ ] Make the box-photo bucket private. Write `deleteUnkeptPhotos(planVersionId)`, which deletes the photos of an approved plan unless the patient kept them. U20 calls it.
- [ ] Write `supabase/seed/` with the demo pharmacy, one pharmacist, one caregiver linked to the demo patient, and the demo patient Abu Khalid. Mark every row fake.
- [ ] Write `reset_demo()`, an admin-only SQL function that deletes and reloads the rows of the demo pharmacy only.

**Check.** A test proves that `deleteUnkeptPhotos` keeps a kept photo and deletes the rest. A test adds a non-demo patient, runs `reset_demo()`, and finds that patient's rows unchanged. A test proves that a pharmacist cannot call `reset_demo()`.

### U05. Build the app shell, the languages, and the design tokens

**Lane.** A. **Depends on.** U01.

**Skills.** `impeccable`, `design-taste-frontend`, `frontend-design:frontend-design`, `mobile-native`, `animate`, `ask-sonner`, `coding-skills:unicode-pitfalls`, `pstack:typescript-best-practices`, `run`.

**Inputs.** The UI packages and the design rules in "Design".

**Build.**
- [ ] Choose the look with `design-taste-frontend` and `impeccable`: calm, clear, and readable for an older patient at iftar. Write it in `web/DESIGN.md` with the type scale, the spacing scale, the radii, the shadows, and the color tokens, in light mode. Include one color each for the four labels, the unscheduled state, the three traffic-light states, and the "fake" and "simulated" tags. Write rule 7 of "Design" there, marked as a plan default.
- [ ] Set up Tailwind CSS 4 and shadcn/ui. Write the tokens in one `@theme` block in `web/app/globals.css`. Restyle each shadcn component you add with the tokens.
- [ ] Add `lucide-react`, `motion`, `sonner`, `recharts`, and `@number-flow/react`. Mount one `Toaster`. Write one `cn()` helper.
- [ ] Make the app installable: `app/manifest.ts`, icons, a hand-written `public/sw.js`, and full-screen display on Android.
- [ ] Add Arabic and English with `dir="rtl"` for Arabic. Choose a font that covers both scripts, load it with `next/font` so that it ships with the build, and name it in `DESIGN.md`.
- [ ] Build the app shell: the header, the bottom navigation of the patient app, the console's side navigation, and the "fake" and "simulated" tags. Build one sample screen, the home screen with fake data, to show the look.
- [ ] Add one placeholder route per screen: the eight patient screens in the brief and `/console`.

**Check.** A test renders each route in both languages and finds its heading. A test finds `dir="rtl"` on the Arabic pages. A test computes the contrast of the text color on the background color and finds at least 4.5 to 1. A test fails on an arbitrary Tailwind value and on a physical direction class, by rules 2 and 3 of "Design", and passes on the current code. The pull request holds the screenshots of the sample screen by rule 9. HUMAN TASK: install the app from the production URL on the Android phone, and paste the Installability section of Chrome DevTools, Application, Manifest, with a screenshot of the installed app.

### U06. Build one clock and the demo clock

**Lane.** A. **Depends on.** U02, U03.

**Skills.** `coding-skills:clocks-and-time`, `impeccable`, `run`, `pstack:tdd`.

**Inputs.** The demo date [DEFAULT D13], taken from `fake-window.json` until U07 merges. The hidden demo controls in the brief: jump to "5 min before iftar", and "reset demo".

**Build.**
- [ ] Write `GET /api/clock`, which returns the server time and the demo offset.
- [ ] Write `now()` in `web/lib/clock/`. It estimates the phone's skew from `/api/clock` with the round-trip time, then returns server time plus the demo offset. A lint rule bans `Date.now()` and `new Date()` with no argument outside `clock/`.
- [ ] Write `/console/demo`, open to the admin role only, with "jump to N minutes before iftar", "jump to N minutes before suhoor", and "reset demo". Reset calls `reset_demo()` and sets the offset to 0, without a page reload. The offset applies only to accounts of the demo pharmacy.
- [ ] Push a change of offset to every open page through Realtime.

**Check.** A test with a fake server clock 7 seconds ahead of the phone finds `now()` within 100 ms of the server. A test runs "jump to 5 minutes before iftar" and finds `now()` 300 seconds before that day's maghrib in `fake-window.json`, within 1 second. A test proves that a patient account cannot open the demo panel, and that the offset does not apply to a non-demo account.

## Plan: medicines and rules

### U07. Compute the fasting window from prayer times

**Lane.** B. **Depends on.** U02.

**Skills.** `coding-skills:clocks-and-time`, `pstack:tdd`.

**Inputs.**
- The brief's Step 2: the window for doses runs from maghrib to the next fajr, "about 11 hours" in Doha in early Ramadan 2027.
- A prayer-time library and its calculation method for Qatar [UNVERIFIED]. Read the installed library's exports. Do not trust a method name from memory.
- The Awqaf Ramadan 2027 timetable for Doha [NEEDS HUMAN].
- The dates of Ramadan 2027 [UNVERIFIED]. Take them from the Awqaf calendar and cite the page.

**Build.**
- [ ] Write the real `fastingWindow(city, date)` behind the U02 interface. It returns fajr, maghrib, the next fajr, the fasting length, and the dose window. It reads `shared/timetables/doha-ramadan-2027.json`, which a script fills from the library.
- [ ] When the official timetable arrives, store it beside the computed one, choose the library method with the smallest gap, and record the largest gap in `docs/verified-facts.md`. Until then, mark every day "not checked against the official timetable".
- [ ] Support a window that the patient gives, for a night shift. The brief says the window then comes from the patient's own sleep and meal times.
- [ ] Doha is the only city. The profile screen offers no other.

**Check.** For the first day of Ramadan 2027, a test finds a dose window from maghrib to the next fajr of 11 to 12 hours, and a fasting length from fajr to maghrib of 12 to 13 hours. `docs/brief-review.md` gives the estimate behind both ranges. When the official timetable is in, a test finds every computed time within 2 minutes of it [DEFAULT]. Paste the largest gap.

### U08. Build the demo drug database

**Lane.** B. **Depends on.** U02.

**Skills.** `coding-skills:parse-dont-validate`, `pstack:tdd`.

**Inputs.**
- The fields the brief lists: active ingredient, ATC class, release type, usual frequency, and storage. Add brand, strength, form, GTIN, photo, and special-handling flags.
- The five demo medicines in the brief's demo table: insulin glargine, gliclazide MR, metformin 500 mg, bisoprolol, and levodopa.
- The real boxes [NEEDS HUMAN]. The brand, strength, and GTIN of each come from the box in hand.
- The ATC code of each ingredient [UNVERIFIED]. Take each from the WHO ATC index page you open, and cite it.

**Build.**
- [ ] Write `shared/drugs.json` with one entry per demo box, and a zod schema. An entry whose GTIN or photo is not in yet has `null` and a reason.
- [ ] Flag each item that needs special handling, from the brief's list: extended-release forms, insulin pens, inhalers, patches, eye drops, and injections. An extended-release entry carries `noSplit: true`.
- [ ] Add the 30 evidence boxes when the team photographs them. Each one carries `"evidence": true`.

**Check.** A test loads the file and finds the five demo medicines, each with an ATC code and a source. A test fails on an entry with a strength but no unit. A test finds gliclazide MR with `noSplit: true`.

### U09. Read barcodes and QR codes

**Lane.** B. **Depends on.** U08.

**Skills.** `coding-skills:parse-dont-validate`, `mobile-native`, `pstack:tdd`.

**Inputs.**
- The brief: Chrome's built-in barcode reader first, the ZXing library as a fallback.
- The formats that `BarcodeDetector` supports on the demo phone [UNVERIFIED]. Call `BarcodeDetector.getSupportedFormats()` on the phone and record the answer.
- Which codes the demo boxes carry: GS1 DataMatrix, EAN-13, or QR [NEEDS HUMAN].

**Build.**
- [ ] Write `readCode(image)` in `web/lib/reading/barcode.ts`. Use `BarcodeDetector` when it exists, and `@zxing/library` otherwise.
- [ ] Parse a GS1 code and take the GTIN from application identifier `01`. Return a typed result or a typed "no code".
- [ ] Look the GTIN up in `shared/drugs.json`.

**Check.** A Node test decodes each saved photo in `data/boxes/` with `@zxing/library` and finds the GTIN that `shared/drugs.json` holds. A test parses a GS1 string with a GTIN and an expiry, and returns the GTIN.

### U10. Read the box with the AI, on the server

**Lane.** B. **Depends on.** U08.

**Skills.** `claude-api`, `coding-skills:parse-dont-validate`, `backend-design:security-discipline`, `security-review`, `pstack:tdd`.

**Inputs.**
- The brief: brand name, active ingredient, strength, and dosage form, as strict JSON with a confidence per field, and "unreadable" allowed.
- The model and the call shape [DEFAULT D14]. Load `claude-api` and use what it says. Do not write the request from memory.
- The photo size [DEFAULT D12].

**Build.**
- [ ] Write `POST /api/read-box`. It takes a photo, calls the model with a JSON schema, and parses the reply with zod. A reply that does not parse becomes "unreadable". Set the route's `maxDuration`.
- [ ] Read the API key only in `web/lib/ai/`, which imports `server-only`.
- [ ] Shrink the photo in the browser before upload, by D12. Tell the patient to photograph the front of the box, not the pharmacy sticker.
- [ ] Log every extraction with its confidence per field, the model name, and the time.
- [ ] The model returns the box's printed strength only, never a dose.

**Check.** A test with a recorded reply proves the parse. A test proves that a reply with a missing field becomes "unreadable". CI builds with the fake key `REFLOW_SENTINEL_KEY_0000`, and a test searches `web/.next/static/` and finds neither that string nor an import of `web/lib/ai/`. A run on the five demo photos prints each result. Paste it.

### U11. Match, cross-check, and record the confirmation

**Lane.** B. **Depends on.** U04, U09, U10.

**Skills.** `coding-skills:unicode-pitfalls`, `pstack:interrogate`, `pstack:tdd`.

**Inputs.** The brief's identification steps 3 and 4. The thresholds [DEFAULT D7].

**Build.**
- [ ] Write the real `readBox` behind the U02 interface. Barcode first, then the AI reading, then the match to `shared/drugs.json`, by D7.
- [ ] Save the patient's answer to "Is this your medicine?" as a `Confirmation` row on the server, with the exact product id. The engine plans only a medicine with a confirmation row and a matched, confirmed product. The rule holds for scanned, manual, and cached results alike.
- [ ] An unconfirmed medicine reaches the pharmacist with its photo and readings, and gets the D17 line.
- [ ] Never fill a missing strength or frequency. Ask the patient, mark the answer "patient-entered", and flag it for the pharmacist.

**Check.** Table tests cover: barcode and AI agree, a different product, the same brand with a different strength, the same brand with a different release type, barcode only, AI only with high confidence, AI only with low confidence, and "unreadable". Each disagreement or low confidence returns "unconfirmed". A test calls `draftPlan` with a medicine that has no confirmation row and finds the D17 line. HUMAN TASK: scan each demo box on the phone and paste the results.

### U12. Score the risk and check the red flags

**Lane.** B. **Depends on.** U02.

**Skills.** `pstack:interrogate`, `pstack:tdd`.

**Inputs.**
- The IDF-DAR 2026 point table, categories, and guidance per risk level [VERIFIED], in `docs/verified-facts.md`. The brief's Step 1 summarizes them. Never use the 2021 points. The source PDF is in `docs/sources/`.
- The edge cases [DEFAULT D22] and Abu Khalid's answers [DEFAULT D23].
- The red-flag list in the brief [CLINICAL DRAFT].

**Build.**
- [ ] Write `shared/clinical/idf-dar.json` from the table in `docs/verified-facts.md`: the version, every element, its answers, and its points, each with the page it came from. Element 4 takes several answers and adds them. Every other element takes one.
- [ ] Write `riskScore(answers)` in `web/lib/engine/`. It returns the total, each factor's points, and the category. When a factor is missing, the category is "incomplete", and the case goes to the pharmacist like a high score. A partial total never yields "low".
- [ ] Write `redFlags(patient, medicines)`. A red flag opens a review case with no draft. The pharmacist starts the draft from the console.
- [ ] Write the 8 to 12 health questions in `shared/clinical/questions.json`, each with a template id.

**Check.** A test scores Abu Khalid with the D23 answers and finds 7.0 and "high". Tests find low at 3, moderate at 3.25 and 3.5, moderate at 6, and high at 6.25. A test scores a patient on CGM with nothing else and finds -0.5 and "low". A test proves that a JSON value differing from `docs/verified-facts.md` fails. A test proves that a missing HbA1c gives "incomplete", even when the partial total is 1. A test proves that a red flag yields no draft plan. Each expected value cites the page of the source.

### U13. Write the rules for the five demo drug classes

**Lane.** B. **Depends on.** U08.

**Skills.** `coding-skills:parse-dont-validate`, `pstack:tdd`.

**Inputs.** The draft rule table in the brief's Step 3, for basal insulin, sulfonylureas, metformin, beta-blockers, and levodopa [CLINICAL DRAFT]. The four labels: Move, Adjust, Prescriber, Not advised.

**Build.**
- [ ] Write a JSON schema for a rule, and one YAML file per class in `rules/`. Each rule has `id`, `version`, `drugClass`, `atcPrefixes`, `slots`, `minGapHours`, `food`, `labels`, `warnings`, `escalate`, `templateIds`, `source`, `status: clinical-draft`, and `reviewer: null` with a reason.
- [ ] Copy each rule from the brief's words. Where the brief gives no number, such as how much to reduce a dose, write no number. The line becomes Adjust or Prescriber, and the pharmacist sets the dose.
- [ ] Flag glibenclamide as higher risk, as the brief says.
- [ ] Write `rules/interactions.yaml` for pairs that must be spaced apart. Add a pair only with a source you opened. An empty file is a valid result.

**Check.** A test loads every rule file and fails on a missing field, a missing source, or an unknown label. A test proves that no rule holds a dose number the brief does not give. HUMAN TASK: the reviewing pharmacist reads each rule and writes their name in `reviewer`.

### U14. Write the fixed message templates

**Lane.** B. **Depends on.** U13.

**Skills.** `coding-skills:unicode-pitfalls`, `pstack:tdd`.

**Inputs.**
- The patient-facing lines in the brief: the plan lines, the countdown, the suhoor deadline warning, the alerts and their next steps, "pharmacist decides", "Fasting not advised", "waiting for your doctor", and the "break your fast" screen.
- A native Arabic reviewer [NEEDS HUMAN].

**Build.**
- [ ] Write every template in `shared/templates/en/<feature>.json` and `ar/<feature>.json`, with the same ids and parameters in both. Each template has `reviewedBy`.
- [ ] Give every rule's `templateIds` a template in both languages.
- [ ] No template tells the patient to skip, stop, reduce, or pause a medicine. The brief says only the pharmacist decides a change.

**Check.** A test finds every id in both languages with the same parameters. A test finds a template for every `templateIds` entry in `rules/`. A test fails if any English template holds "skip", "stop", "reduce", "pause", "don't take", or "do not take". The check lists every template with `reviewedBy: null` in either language. Paste the list. HUMAN TASK: the Arabic reviewer also checks each Arabic template for the same meaning.

### U15. Build the plan engine and the whole-plan check

**Lane.** B. **Depends on.** U07, U12, U13.

**Skills.** `pstack:interrogate`, `pstack:tdd`, `pstack:typescript-best-practices`.

**Inputs.** The brief's Steps 3 and 4, and its "safer path for patients who fast anyway". The demo plan lines in the brief's demo table. Defaults D1, D6, D17.

**Build.**
- [ ] Write the real `draftPlan` behind the U02 interface. For each confirmed medicine, find its rule by ATC prefix, place its doses in the slots of the day's window, and give each line its labels, rule id, and rule version.
- [ ] Write `checkPlan(version)`, which the console runs on every edit and again before approval. It checks minimum gaps across slots and into the next day, food rules, the pairs in `rules/interactions.yaml`, the pill count per slot (D6), suhoor doses after the patient's wake time, and `noSplit` medicines that a slot would split.
- [ ] A Prescriber line stays "waiting for your doctor", with no slot, until the pharmacist records the prescriber's decision with the prescriber's name. Sending a line to a prescriber does not schedule it.
- [ ] An Adjust, Prescriber, or Not advised line, or a D17 line, blocks approval until a named pharmacist resolves it.
- [ ] A high score or "incomplete" gives the plan the line "Fasting not advised. Pharmacist decides." If the patient chooses to fast anyway, the draft adds glucose check times across the fasting day, band monitoring, and the break-the-fast rules, for the pharmacist to review.
- [ ] The engine is a pure function. The same inputs always give the same plan.

**Check.** A test drafts Abu Khalid's plan and finds the five lines of the brief's demo table: insulin glargine Adjust + Prescriber, waiting for the prescriber with no slot (the repo owner kept the stricter rule on 2026-11-21, see "What the team must supply"), gliclazide MR Adjust at iftar, metformin Move with 2 at iftar and 1 at suhoor, bisoprolol Move to iftar, levodopa Prescriber with no slot. A test finds the added glucose checks in his fast-anyway draft. Tests prove that an edit putting two spaced drugs in one slot fails `checkPlan`, that splitting gliclazide MR fails, and that the plan cannot be approved while the levodopa line has no prescriber decision. A test runs `draftPlan` twice and finds equal output.

### U16. Write the rules for the other drug classes (cut first in lane B)

**Lane.** B. **Depends on.** U15.

**Inputs.** The remaining rows of the brief's Step 3 table: premixed and bolus insulin, SGLT2 inhibitors, DPP-4 inhibitors, diuretics, once-daily blood pressure and statins, levothyroxine, proton pump inhibitors, both antiepileptic rows, pain relief, and warfarin [CLINICAL DRAFT].

**Build.**
- [ ] Add one rule file per class by the U13 schema, with its templates in both languages.
- [ ] Add one drug per class to `shared/drugs.json` so that tests can use it.

**Check.** The U13 and U14 tests pass on every new file. A test drafts a plan for one medicine of each class and finds the brief's label.

## Patient app and console

### U17. Build the language, profile, and consent screens

**Lane.** A. **Depends on.** U03, U05.

**Skills.** `impeccable`, `frontend-design:frontend-design`, `mobile-native`, `run`, `pstack:tdd`.

**Build.**
- [ ] Screen 1 in the brief: language, age, weight, and city, with Doha as the only city. Load the fasting window through `fastingWindow`, which is the stub until U07 merges.
- [ ] Consent screens in Arabic and English that ask only for what the data model needs, and that offer to keep or delete the box photos.
- [ ] Choose a pharmacy from the seeded list.

**Check.** A component test fills screen 1 in both languages and finds the saved patient row. A test proves that the patient cannot go on without the consent step.

### U18. Build the scan screen

**Lane.** B. **Depends on.** U17.

**Skills.** `impeccable`, `frontend-design:frontend-design`, `mobile-native`, `break-ui`, `run`, `pstack:tdd`.

**Build.**
- [ ] Screen 2 in the brief. Open the back camera, take a photo, shrink it, and call `readBox`, which is the stub until U11 merges.
- [ ] Show the matched product with its picture and ask "Is this your medicine?". Mark each special-handling item.
- [ ] Add the manual search box and the cached result that the brief asks for as demo fallbacks. A cached result says so on the screen. Every path ends in the same confirmation step.
- [ ] Ask the patient for a strength or frequency that could not be read.

**Check.** A component test runs the screen with the stub and confirms one medicine. A test proves that "No, this is not my medicine" leads to the manual search, and that the manual and cached paths also reach the confirmation step.

### U19. Build the health questions and the waiting screen

**Lane.** B. **Depends on.** U18.

**Skills.** `impeccable`, `frontend-design:frontend-design`, `run`, `pstack:tdd`.

**Build.**
- [ ] Screen 3: the questions from `shared/clinical/questions.json`. Until U12 merges, use the brief's factors with the stub engine.
- [ ] Screen 4: "waiting for pharmacist", with the list of medicines and no time and no dose. Send the case to the patient's pharmacy.
- [ ] Show the risk level with the IDF-DAR 2026 medical recommendation for that level, citing the paper. Its religious guidance shows only after a scholar's review is recorded.
- [ ] A high score or "incomplete" shows "Fasting not advised. Pharmacist decides." with the choice to fast anyway. A red flag shows that a pharmacist or doctor will review the case first, and offers no fast-anyway choice.

**Check.** A component test answers the questions and finds a case for the chosen pharmacy. A test proves that screen 4 and the plan API return no time and no dose for a draft. A test proves that a red flag offers no fast-anyway choice.

### U20. Build the console review queue and the approval

**Lane.** A. **Depends on.** U19.

**Skills.** `impeccable`, `design-taste-frontend`, `frontend-design:frontend-design`, `break-ui`, `run`, `backend-design:auth-and-authorization`, `security-review`, `pstack:interrogate`, `pstack:tdd`.

**Build.**
- [ ] `/console`: new cases sorted by risk, with high, incomplete, red-flag, and "unconfirmed medicine" cases first.
- [ ] Each case shows the risk score and its factors, the box photos beside what was read from them, and each plan line with its labels, rule id, and "draft rule, not reviewed" when the rule has no reviewer.
- [ ] Line actions: approve, edit the time or dose, add a console-only note, send to a prescriber, record the prescriber's decision, and resolve an unscheduled line. Each action calls `edit_plan_line` and then `checkPlan`.
- [ ] "Approve plan" calls `approve_plan_version` with the pharmacist's name and licence number. It stays disabled while `checkPlan` fails, while a line is unresolved, or while a line uses an unsigned rule for a patient who is not fake.
- [ ] Log every edit in `plan_edits`, with the engine's value and the pharmacist's value. After approval, call `deleteUnkeptPhotos`.

**Check.** A test approves the Abu Khalid plan with an edited insulin dose and a recorded levodopa decision, and finds an approved version, the name and licence, one `plan_edits` row per edit with both values, and the unkept photos gone. Tests prove that "Approve plan" stays disabled while the levodopa line has only "sent to prescriber", and that a non-fake patient's plan with an unsigned rule cannot be approved. When a photo is gone, the console says so instead of showing an empty frame.

### U21. Build plan acceptance, the day view, and the countdown

**Lane.** A. **Depends on.** U06, U20.

**Skills.** `coding-skills:clocks-and-time`, `impeccable`, `design-taste-frontend`, `frontend-design:frontend-design`, `animate`, `emil-design-eng`, `break-ui`, `mobile-native`, `run`, `pstack:tdd`.

**Build.**
- [ ] The patient sees a new approved version and accepts it through `accept_plan_version`. Until then, the old version stays active.
- [ ] Screen 5: the active plan with the pharmacist's name, and a day view with Suhoor, Iftar, and Night slots, each medicine with its box picture. A line waiting for the doctor shows "waiting for your doctor".
- [ ] Screen 6: "Next: Metformin · 2 tablets · Iftar · in 1 h 23 min", counting down from `now()` with that day's real times.

**Check.** A test sets the clock to 90 minutes before the demo day's maghrib and finds the countdown at 1 h 30 min for the iftar slot. A test moves the clock across maghrib and finds the next dose change. A test approves a new version without accepting it and finds the countdown still on the old version.

### U22. Build daily use and the safety screens

**Lane.** A. **Depends on.** U14, U21.

**Skills.** `impeccable`, `frontend-design:frontend-design`, `mobile-native`, `animate`, `run`, `pstack:tdd`.

**Inputs.**
- The brief's key safety features. The thresholds 70 mg/dL (3.9 mmol/L) and 300 mg/dL (16.7 mmol/L) [CLINICAL DRAFT]. The brief says to confirm them against the current IDF-DAR guideline.
- The emergency number of Qatar [UNVERIFIED]. Take it from a Qatar government page and cite it.
- The religious guidance texts and their citations [NEEDS HUMAN].

**Build.**
- [ ] Screen 7: "taken" and "not taken" per dose, symptoms, glucose entry in mg/dL or mmol/L from the patient's own meter, and an "I broke my fast" button. A tag pickup shows as "taken at 18:05 (from the box tag)", and the patient can correct it, by D20.
- [ ] Glucose check times across the fasting day for patients on insulin or sulfonylureas.
- [ ] The "break your fast" screen, one tap from home: the thresholds in both units, the symptoms, and the emergency number. Nothing on it depends on a payment.
- [ ] A glucose entry outside the thresholds, or an alarming symptom with no reading, opens the "break your fast" screen and raises a red alert.
- [ ] Each religious topic, breaking the fast, glucose checks, inhalers, and injections, shows its cited text only after a scholar's review is recorded. Until then, it shows "Religious guidance: ask a scholar".

**Check.** Tests log 65 mg/dL, 3.5 mmol/L, 310 mg/dL, and 17.0 mmol/L, and find the screen and a red alert each time, and log 100 mg/dL and find neither. A test logs "shaking" with no reading and finds the screen. A test reads the thresholds from `shared/clinical/` and finds no threshold typed into a component. A test opens the screen from home in one tap.

### U23. Send the notifications

**Lane.** A. **Depends on.** U21.

**Skills.** `coding-skills:clocks-and-time`, `pstack:tdd`.

**Inputs.**
- Defaults D2 and D21.
- Whether Supabase Cron with `pg_net` can call a route every minute on the project's plan [UNVERIFIED]. Confirm it in the Supabase docs and record it.

**Build.**
- [ ] Generate VAPID keys and keep the private key on the server. Save each push subscription.
- [ ] While the app is open, show the dose notification from the service worker at the countdown's zero, and hold a screen wake lock during the demo.
- [ ] Send a server push for each due dose of the active version, from a route that Supabase Cron calls every minute with a secret header. Use the dose id as the notification tag. Skip a dose that the app already showed or that is taken.
- [ ] Send the suhoor deadline warning only for suhoor doses not yet taken, by D2.

**Check.** A test proves that the local and the server notification of one dose carry the same tag, and that the server skips a dose the app marked shown. A test with no suhoor dose, and one with the suhoor dose taken, finds no deadline warning. HUMAN TASK: on the phone, jump to 1 minute before iftar, once with the app open and once with it closed, and paste the time each notification appeared.

### U24. Build the monitoring board and the alert routing

**Lane.** A. **Depends on.** U20, U22, U23.

**Skills.** `impeccable`, `design-taste-frontend`, `frontend-design:frontend-design`, `dataviz`, `animate`, `break-ui`, `backend-design:idempotency-and-side-effects`, `run`, `pstack:tdd`.

**Inputs.** The brief's monitoring board and "Who gets alerts first". Defaults D10 and D11.

**Build.**
- [ ] A job that runs every minute and writes a missed-dose event when a due window closes with no `DoseLog`.
- [ ] `/console/monitor`: missed doses, wrong-box pickups, glucose outside the thresholds, "I broke my fast", and band alerts, each with its time. U28 and U35 send their events in the U02 format, and the board takes synthetic events until then.
- [ ] One traffic light per patient by D11. A pharmacist closes an alert with a note.
- [ ] Alerts go first to the patient and the linked caregiver, by push, with a next step from a template. The patient acknowledges an alert in the app. Red alerts reach the pharmacist at once. Amber and green go to a daily summary.
- [ ] One tap to call or message the patient, and one to open the plan for a change.

**Check.** A test sends one event of each type in `shared/event-types.json` and finds its level, its recipients including the seeded caregiver, and the traffic light. A test proves that an amber event does not reach the pharmacist at once, and that a red light stays red until a pharmacist closes the alert. A test closes a due window with no dose and finds one missed-dose event.

### U25. Build the caregiver invite (cut second in lane A)

**Lane.** A. **Depends on.** U24.

**Skills.** `impeccable`, `run`, `pstack:tdd`.

**Build.**
- [ ] A patient invites a caregiver with a link. The caregiver sees the plan read only, and gets the alerts that U24 routes to the seeded caregiver.

**Check.** A test proves that an invited caregiver sees the plan, cannot change it, and receives an SOS alert.

### U26. Build reports, preparation mode, and the switch back (cut first in lane A)

**Lane.** A. **Depends on.** U21.

**Skills.** `impeccable`, `dataviz`, `run`, `pstack:tdd`.

**Build.**
- [ ] The brief's reports: a summary per patient after Ramadan, and the pharmacy figures: plans approved, time per review, and alerts handled.
- [ ] Preparation mode, 4 to 6 weeks before Ramadan, that nudges the patient to get a plan approved.
- [ ] The switch back to the normal schedule after Ramadan, as a new version that the pharmacist approves and the patient accepts.

**Check.** A test moves the clock past the last day of Ramadan, approves and accepts the switch-back version, and finds the normal times in the countdown. A test counts the seeded plans and finds the figure on the report.

## Take: tags

### U27. Choose how to draw Arabic on the e-paper

**Lane.** C. **Depends on.** U01.

**Skills.** `coding-skills:unicode-pitfalls`.

**Inputs.**
- The brief: e-paper libraries cannot shape Arabic, so the server draws each screen as an image.
- A server canvas library that shapes Arabic [UNVERIFIED]. Spend at most two hours.
- The e-paper panel and its driver IC [NEEDS HUMAN].

**Build.**
- [ ] Try a server canvas library with a bundled Arabic font. Render "الإفطار" and "2 tablets" in both languages, convert to 1 bit, and pack the bytes in the panel's native layout.
- [ ] If no server library shapes Arabic, render the same screens in a headless browser with Playwright, which does.
- [ ] Record the choice and a sample image in `docs/verified-facts.md`.

**Check.** The pull request shows the rendered images, and a test decodes the packed bytes back to an image of the panel's size.

### U28. Build the tag service

**Lane.** A. **Depends on.** U03, U06, U27.

**Skills.** `coding-skills:clocks-and-time`, `backend-design:idempotency-and-side-effects`, `backend-design:security-discipline`, `security-review`, `pstack:tdd`.

**Inputs.** The tag protocol from U02, and D3, D4, D20.

**Build.**
- [ ] The patient links a tag to a box by scanning the code on the tag, and can move it to another box. A tag binds to one patient.
- [ ] `GET /api/tags/<id>` returns the active version, the box's slot times and due windows, the packed screen image or its ETag, the server time, and the demo offset. An unchanged state returns 304.
- [ ] `POST /api/tags/<id>/events` takes a pickup with its time and an event id. A second post with the same id changes nothing.
- [ ] A pickup inside the due window sets the inferred time of that dose's `DoseLog`, by D20, and tells the app and the console through Realtime. A pickup outside it writes a wrong-box `TagEvent`.
- [ ] Each tag has a secret token. A request with a wrong token gets 401.
- [ ] Only an accepted version changes a tag. A tag simulator in `tools/tag-sim/` polls and posts like a real tag.

**Check.** A test with the simulator approves a version and finds no change on the tag, then accepts it and finds a new image within one poll. A test posts the same pickup twice, and a second pickup in the same window, and finds one `DoseLog`. A test posts a pickup outside the due window and finds a wrong-box event. A test with a wrong token gets 401. A test proves that a tag of one patient cannot be bound to another patient's box.

### U29. Write the tag firmware

**Lane.** C. **Depends on.** U02.

**Skills.** `coding-skills:clocks-and-time`, `pstack:tdd`.

**Inputs.**
- The tag parts table in the brief. The accelerometer and the panel that were bought [NEEDS HUMAN].
- The hotspot name and password [NEEDS HUMAN], in `firmware/tag/secrets.h`.
- Known ESP32-C3 SuperMini issues [UNVERIFIED]: Wi-Fi joins that need a lower transmit power, serial output that needs `ARDUINO_USB_CDC_ON_BOOT=1`, and strapping pins to avoid. Confirm each on the real board and record it.

**Build.**
- [ ] Build against `docs/tag-protocol.md` and a mock server first.
- [ ] Get the server time from the poll response, and correct the tag's clock with the round-trip time. Poll every 5 seconds with keep-alive, and redraw the e-paper when the ETag changes.
- [ ] Light the LED at the start of each due window, by the corrected clock plus the demo offset. Turn it off at a pickup or at the end of the window.
- [ ] Detect a pickup from the accelerometer. Inside the due window, post it. Outside, buzz at once and post it as wrong box. The buzz never waits for the network.
- [ ] Keep the last schedule and image when Wi-Fi drops, and send queued pickups when it returns.
- [ ] Put the pickup and due-window logic in a plain C++ library that `pio test -e native` covers.
- [ ] HUMAN TASK. Solder and flash one tag by the end of Day 2 and the rest by the end of Day 3. Test each against the production service.

**Check.** `pio run -e tag` passes. Native tests cover a pickup inside the window, a pickup outside it, a schedule change, and a queued pickup sent after a reconnect. After the HUMAN TASK, paste 60 seconds of serial output that shows a poll, a redraw, a pickup, and a wrong-box buzz.

## Check: band

### U30. Define the band protocol and build the simulator

**Lane.** C. **Depends on.** U02.

**Skills.** `coding-skills:parse-dont-validate`, `coding-skills:clocks-and-time`, `pstack:technical-writing`, `pstack:unslop`, `pstack:tdd`.

**Inputs.** The brief's Bluetooth interface: summary (notify), event (indicate), config (write), raw stream (notify, off by default). Default D15.

**Build.**
- [ ] Write `docs/band-protocol.md` and `shared/band-protocol.json`. Generate the service and characteristic UUIDs once with a UUID tool, and record them. Put the device name in the scan response, because a 128-bit UUID fills most of the advertisement.
- [ ] Give the byte layout of each record, each at most 20 bytes: the summary (time, tremor share, tremor minutes, heart rate, skin-conductance response count, activity, battery), the event (type, time, confidence, short feature snapshot), and the config (active modes, dose times, thresholds, corrected time, demo offset), which the app sends with a long write.
- [ ] Event types include `doseFired`, with the time the band buzzed, and `longBuzz`.
- [ ] Write the encoder and decoder in TypeScript, and the same in C++ in `firmware/lib/reflow_dsp/`, both from `shared/band-protocol.json`.
- [ ] Write a band simulator in `web/lib/band/sim.ts` that sends the same bytes and plays scripted scenes: rest, a low-sugar warning, a fall, three taps, and a wearing-off rise. Every record it sends is marked simulated.

**Check.** A round-trip test encodes and decodes each record in TypeScript, and the native C++ test decodes the bytes that TypeScript wrote. A test proves that every record is at most 20 bytes and that a short record is a typed error.

### U31. Write the signal processing library

**Lane.** C. **Depends on.** U01.

**Skills.** `coding-skills:floating-point`, `pstack:tdd`.

**Inputs.** The brief's feature settings: 256-sample windows at 52 Hz, a Hann window, 50% overlap, about 0.2 Hz resolution. The bands 3.5 to 7.5 Hz and 8 to 12 Hz.

**Build.**
- [ ] Write the FFT, the Hann window, and band power in `firmware/lib/reflow_dsp/`, with no Arduino include.
- [ ] Write heart rate from PPG samples, the skin-conductance response count, and an activity count from the IMU.

**Check.** Native tests feed a 5 Hz sine at 52 Hz and find the peak within 0.2 Hz, feed a 10 Hz sine and find its power in the 8 to 12 Hz band, and feed a synthetic PPG at 72 beats per minute and find 72 within 2.

### U32. Write the detection modes

**Lane.** C. **Depends on.** U30, U31.

**Skills.** `coding-skills:floating-point`, `pstack:interrogate`, `pstack:tdd`.

**Inputs.**
- The brief's detection table: heart rate too low, low-sugar warning, fall, convulsive seizure, sleep and daily context, SOS. Wearing-off runs in the app, in U36.
- Defaults D8 and D9. Write each first threshold in `shared/band-thresholds.json` with `"status": "default"` and the reason you chose it.

**Build.**
- [ ] Write one function per mode. Each returns an event with a confidence, or nothing.
- [ ] Use the brief's condition per mode. Heart rate too low needs the wrist still. The low-sugar warning runs at rest. Fall, seizure, and SOS run at any time. Sleep tracking needs no rest gate.
- [ ] The low-sugar warning returns a warning only. No code path computes or sends a glucose value.
- [ ] SOS counts three single-tap interrupts within 1.5 seconds [DEFAULT]. The LSM6DSO reports single and double taps, not triple.
- [ ] Write the script that turns `shared/band-thresholds.json` into `thresholds.h`, and the CI step that fails when they differ.

**Check.** Native tests play a synthetic recording for each mode and find the event, and play one that must not raise it, such as walking for heart rate too low and sitting down hard for the fall. The result table marks each recording synthetic. After U34, add real negative recordings from the raw stream, marked real. Paste the table.

### U33. Write the band firmware: sampling, summaries, and the GATT service

**Lane.** C. **Depends on.** U30, U31.

**Skills.** `coding-skills:clocks-and-time`, `pstack:tdd`.

**Inputs.**
- The band parts table and the firmware structure in the brief. The board and the IMU that were bought [NEEDS HUMAN].
- The heart-rate sensor is a MAX30101, chosen by the team on 20 November 2026 in place of the MAX30102 in the original brief. It has a green LED, which reads better at the wrist. Read the installed library's exports before you use its green channel.

**Build.**
- [ ] FreeRTOS tasks for sampling, features, detection, and Bluetooth. Read the IMU and the PPG from their FIFOs. Leave out light sleep for the demo build. It can break the Bluetooth link, and the XIAO has no low-power clock crystal.
- [ ] The GATT service from U30. Send one summary per minute and each event at once.
- [ ] HUMAN TASK. Solder and case the first band by the end of Day 2, flash it, and connect it with nRF Connect.

**Check.** `pio run -e band` passes. After the HUMAN TASK, paste a nRF Connect log that shows five summaries with a heart rate and a tremor share.

### U34. Write the band firmware: config, buzzes, SOS, and store-and-forward

**Lane.** C. **Depends on.** U32, U33.

**Skills.** `coding-skills:clocks-and-time`, `pstack:tdd`.

**Inputs.** The buzz patterns in the brief: 2 short for a dose, 1 long for "check the app". Three taps for SOS.

**Build.**
- [ ] Apply a config write: the modes, the dose times, the thresholds, the corrected time, and the demo offset. Buzz twice at each dose time by the band's own clock, and send a `doseFired` event.
- [ ] Buzz once, long, with each event that needs the patient to check the app.
- [ ] Send an SOS event on three taps.
- [ ] Store events in flash for up to 48 hours when the phone is away, and send them on reconnect, oldest first.
- [ ] HUMAN TASK. Run the band through a bench checklist: protected LiPo, no exposed battery contacts, smooth snaps, height and weight against the brief's targets, several wrist sizes, charging, and at least 1 hour of battery life with every sensor and Bluetooth on. The team needs 1 hour per charge, not the brief's full demo day. Record it in `docs/evidence-band.md`.

**Check.** `pio run -e band` passes. Native tests cover the dose timer after a time sync and after an offset change, and the store-and-forward order. After the HUMAN TASK, paste a log that shows one SOS from three taps and one `doseFired` at a time written by config.

### U35. Build the Web Bluetooth link and the band screen

**Lane.** C. **Depends on.** U03, U05, U06, U30.

**Skills.** `backend-design:idempotency-and-side-effects`, `impeccable`, `frontend-design:frontend-design`, `mobile-native`, `animate`, `dataviz`, `run`, `pstack:tdd`.

**Build.**
- [ ] Screen 8 in the brief: pair the band with `navigator.bluetooth.requestDevice` from a button tap, filtered on the Reflow service.
- [ ] A `BandSource` interface with three sources: Bluetooth, the simulator, and a replay of a recording. The screen says "simulated band" for the second and third.
- [ ] Write the config from the active version's medicines by D18, with the dose times and the corrected `now()`. Write it again on every reconnect and every change of the demo offset.
- [ ] On a disconnect, reconnect through the held device without a new chooser. Demo reset never reloads the page.
- [ ] Relay each summary and event to Supabase with its event id, so a resend after reconnect makes no duplicate.
- [ ] Show each band alert with its next step from a template, and let the patient acknowledge it. Show a simple daily trend of heart rate and tremor.
- [ ] A console switch that turns on the raw stream for a recording and saves it to `data/recordings/`.

**Check.** A test with the simulator finds five summaries in Supabase after five simulated minutes, and no duplicate after a simulated reconnect that resends them. A test changes the demo offset and finds a new config write. A test with a levodopa and an insulin patient finds the low-sugar mode in the config. A test plays the low-sugar scene and finds the "check your glucose" next step and no glucose value. HUMAN TASK: pair the real band on the phone and paste a screenshot.

### U36. Compute the wearing-off curve

**Lane.** C. **Depends on.** U21, U35.

**Skills.** `dataviz`, `impeccable`, `run`, `pstack:tdd`.

**Inputs.** The brief's wearing-off rule: rest-tremor share plotted against hours since the last dose, with the dose time from the tag pickup, and amber when the rise comes at the same hours on 2 or more days.

**Build.**
- [ ] Write `wearingOff(summaries, doseLogs)` in `web/lib/band/`. It uses the real dose time from `DoseLog`, and the planned time only when no real time exists, marked as planned.
- [ ] Raise an amber event only when the rise repeats at the same hours on 2 or more days.
- [ ] Show the curve with the line "3 h after the suhoor levodopa dose".

**Check.** A test with a late pickup aligns the curve to the real dose time. A test with one day of rise raises no event, and one with two days raises amber.

### U37. Build the vibration rig and measure the band

**Lane.** C. **Depends on.** U34.

**Inputs.** The brief's band checks: heart rate against a finger pulse oximeter, and tremor frequency on a rig at known speeds from 3 to 12 Hz. The rig's reference [NEEDS HUMAN].

**Build.**
- [ ] Write `firmware/rig/`, which drives the motor at a set frequency.
- [ ] HUMAN TASK. Measure tremor at 3, 4, 6, 8, 10, and 12 Hz on the rig against the reference, and heart rate against the oximeter at rest 10 times.
- [ ] Add the readings to `docs/evidence-band.md`, with each reference and the error. Report a bad result as it is.

**Check.** `docs/evidence-band.md` holds every reading with its reference and the mean error for each check. A frequency the team did not measure is listed as not measured.

## Integration and demo

### U38. Fire the dose moment together

**Lane.** C. **Depends on.** U23, U28, U29, U34, U35.

**Skills.** `coding-skills:clocks-and-time`, `run`.

**Inputs.** The brief: "At iftar: the app notification fires, the band gives 2 short buzzes, and the iftar boxes light up, all at the same moment." Default D5.

**Build.**
- [ ] Each device logs the time it fired, by its corrected clock, and sends the log to Supabase. A script prints the spread, for diagnosis.
- [ ] HUMAN TASK. On the demo table, with the hotspot, film the phone, the band, and the tags at 60 frames per second or more, with a microphone near the band's motor. Jump to 1 minute before iftar and let it fire. Do it three times.

**Check.** In each of the three videos, the frames between the first and the last of the three signals cover at most 1 second. Paste the frame counts and the script's output. If the spread is larger, report it and name the slow device.

### U39. Produce the plan-check and box-reading evidence

**Lane.** B. **Depends on.** U11, U15.

**Skills.** `pstack:technical-writing`, `pstack:unslop`.

**Inputs.** The brief's evidence: 10 to 20 realistic medicine lists checked line by line by a pharmacist or pharmacy student, and 30 boxes photographed. The reviewer and the boxes [NEEDS HUMAN].

**Build.**
- [ ] A script that runs `readBox` on every evidence box and counts how many were right by barcode, by the AI, and overall.
- [ ] HUMAN TASK. A teammate who did not build U11 plays the patient for each wrong match and records whether the confirmation step caught it.
- [ ] A script that drafts a plan for each medicine list and writes a sheet for the reviewer, one row per line.
- [ ] HUMAN TASK. The reviewer marks each line agree or disagree and names any dangerous error.
- [ ] Write `docs/evidence-plans.md` and `docs/evidence-boxes.md` from the scripts' output. Report every dangerous error and every miss.

**Check.** Both documents exist, hold the counts that the scripts wrote, and link to the raw sheets. No count is typed by hand.

### U40. Build the demo, test it, and rehearse it

**Lane.** A. **Depends on.** U24, U36, U38, U39.

**Skills.** `emil-design-eng`, `impeccable`, `animate`, `run`, `pstack:technical-writing`, `pstack:unslop`.

**Inputs.** The brief's demo script, "On the table", and "Show the extra screens".

**Build.**
- [ ] Run `impeccable` and `emil-design-eng` over every screen the demo shows, in both languages, and fix what they find. Paste the before and after screenshots.
- [ ] Seed Abu Khalid's demo as the brief's demo table says. "Reset demo" returns every row, every tag image, and the band config to that seed, without a reload.
- [ ] A Playwright test that walks the demo with the band and tag simulators and a fake camera file: scan, risk, approve with an edited insulin dose, accept, plan lands in Arabic, jump to iftar, wrong box, right box with "Taken" in the app and the console, the wearing-off scene, amber.
- [ ] Write `docs/demo-script.md` with each step, the screen, the device, what the audience sees, such as "Band: 78 · Oximeter: 77", and the fallback when it fails. Add the table setup, the extra screens, and the closing line.
- [ ] HUMAN TASK. Rehearse the full demo twice in a row with the real devices, with no restart between runs.
- [ ] HUMAN TASK. Record the backup video.

**Check.** The Playwright test passes twice in a row against the production URL, with a reset between runs. After the HUMAN TASKS, `docs/demo-script.md` records both rehearsals, each step's result, and the band and oximeter readings shown.

### U41. Prepare the submission

**Lane.** C. **Depends on.** U37, U39.

**Skills.** `pstack:technical-writing`, `pstack:unslop`.

**Inputs.** The brief's "Required outputs for the organizers", its pitch structure, its business model, and its roadmap.

**Build.**
- [ ] Draft the market rationale, the implementation plan, and the business case in `docs/submission/`, using only what the brief and the evidence documents say. Label every price as an assumption unless a pharmacy or a family gave it.
- [ ] HUMAN TASK. Search the app stores for any newer competitor, as the brief asks, and update the category table.
- [ ] Write `docs/submission/checklist.md` with the six required outputs, who owns each, and its link.
- [ ] HUMAN TASK. Build the pitch deck and the team profile. Submit by the organizers' deadlines.

**Check.** `docs/submission/checklist.md` lists the six outputs, each with an owner and a link or "not done".

## Order of work and what to cut

1. Do U01 and U02 first. Most units need them.
2. Run the three lanes in parallel. Lane A runs U03, U17, U20, U21 with the stubs, while lane B runs U18 and U19 between them.
3. Confirm stock today and order online what no local shop has. Buy the rest on the morning of Day 1. Solder the first band and the first tag on Day 2.
4. If time runs short, cut in this order: U26, U16, U25, the tags down to 2, U37's heart-rate check, U39's plan check. Cut nothing else. The demo needs every other unit.
5. The brief sets the priority: the band is the main device, and the tags support it. If both slip, finish U34 and U35 before U29.

## Not built

These parts of the brief are not in any unit. The pitch must not show them as built.

- The doctor link and the referral note. The brief puts both under "later".
- The genotype field for CYP2C9. The brief calls it an optional extra and says to check the evidence first.
- Labelled examples from confirmed events, and the on-band machine-learning model. The brief puts the model on the roadmap. Version 1 interprets signals with rules only.
- Voluntary fasts on Shawwal, Mondays, and Thursdays, and travel across time zones. The shift-worker window in U07 is the only routine change built.
- Payments, the family premium, and the hardware store. Nothing in this plan sits behind a payment.
- The insulin-pen tag clip, unless lane C prints it as a spare HUMAN TASK.

## Open questions

- [ ] Supply every input in "What the team must supply".
- [ ] The brief says box photos are "deleted after reading", and also that the pharmacist sees "the box photos next to what was read". D19 keeps them until approval. Confirm.
- [ ] D17 gives an unconfirmed medicine an unscheduled line with no label, outside the brief's four labels. Confirm.
- [ ] The wearing-off rule needs 2 days, and the demo has 1. Decide whether the demo shows a recorded earlier day, labelled as recorded, or drops the amber step.
- [ ] If no shop in Qatar has a MAX30101 by Saturday 21 November, decide whether to wait for a delivery or to use the MAX30102, which reads worse at the wrist.
- [ ] The reviewer runs on one computer, and reviews stop while that computer is off or asleep. Day 1 needs the reviewer running all day.
