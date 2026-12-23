# Reflow design system

Patients read the day in order from suhoor to iftar to night. The home screen puts the next dose above that sequence and keeps the plan one tap away. Every dose and alert list reads like a timetable, so a patient who learns one screen can read the others. The pharmacist console uses the same light palette with a wider workspace and a side navigation.

## Color

Use the named Tailwind tokens in `app/globals.css`. Apply text and icons together for plan labels, traffic-light states, demo data, and simulated readings.

| Token | Light mode value | Use |
|---|---|---|
| `welcome` | `#fcfdfb` | Public page and header, with ink or brand text |
| `sun` | `#f8b754` | Guided tour outline |
| `sky` | `#e6f2f7` | Suhoor with simulated-ink |
| `dawn` | `#fff3d9` | Iftar with amber-ink |
| `evening` | `#eeeaf9` | Night with dusk |
| `dusk` | `#554281` | Night icon or heading on evening |
| `canvas` | `#f5f9f8` | App canvas, browser chrome, and splash background |
| `surface` | `#ffffff` | Header, navigation, and content panels |
| `paper` | `#ffffff` | Text on dark teal and inverse controls |
| `ink` | `#102f32` | Headings and primary text |
| `muted-ink` | `#486264` | Secondary body text and inactive navigation |
| `line` | `#cfdfdc` | Panel borders and dividers |
| `brand` | `#006961` | Primary action and focus indicator |
| `brand-deep` | `#083e40` | Next-dose panel, wordmark, and active navigation background |
| `brand-soft` | `#dff3ef` | Selected and pressed surfaces |
| `brand-on-dark` | `#d5f4ee` | Secondary text on the next-dose panel and the lit row |

| State | Ink | Surface |
|---|---|---|
| Keep | `keep-ink` `#245447` | `keep-surface` `#dff0e5` |
| Move | `move-ink` `#28486b` | `move-surface` `#e4eef9` |
| Adjust | `adjust-ink` `#704112` | `adjust-surface` `#f7ecd6` |
| Prescriber | `prescriber-ink` `#683c4f` | `prescriber-surface` `#f5e8ee` |
| Unscheduled | `unscheduled-ink` `#424c58` | `unscheduled-surface` `#e9edf0` |
| Green | `green-ink` `#1e6135` | `green-surface` `#e2f1e4` |
| Amber | `amber-ink` `#714707` | `amber-surface` `#fbefc8` |
| Red | `red-ink` `#8b292b` | `red-surface` `#fce8e5` |
| Fake data | `fake-ink` `#6a481b` | `fake-surface` `#f6ecd9` |
| Simulated | `simulated-ink` `#315669` | `simulated-surface` `#e3eff4` |

## Logo

The Reflow logo is an R made of a stem, a circle and a leaf. The files and the rules for using them are in [`docs/brand/`](../docs/brand/README.md). On a light background the logo is `brand-deep`. On `brand-deep` it is white.

- `Logo` in `components/shell/logo.tsx` draws the logo in the current text color. The header shows it 32 px tall beside the name. Patient screens on a phone hide the name and keep the logo.
- Don't mirror the logo in Arabic.
- The app icons in `public/` are the white logo on `brand-deep`. Browsers and installed apps keep an icon for as long as its address stays the same, so a changed picture needs a new file name. Put the first 8 digits of the file's SHA-256 in the name and update `lib/shell/icons.ts` and `public/sw.js`. `tests/app-icons.test.ts` fails if a name does not match.

## Timetable rows

Home, Plan, the daily log, the caregiver view, the alert inbox and the pharmacist monitoring board use one row layout.

- Each row puts the medicine or alert at the inline start and its clock time at the inline end. Use `DoseClock` in `components/patient-plan/day-view.tsx` for dose times so every screen sets them at the same size and weight.
- The next dose is the only lit row in a list. It is `brand-deep` with `paper` text, `brand-on-dark` secondary text, and the time in `amber-surface`. On Home the lit rows sit inside the next-dose panel on `brand`. One header row shows the name of the slot and its time, and the medicines of that slot follow below it.
- Past rows use `muted-ink`. Later rows use `ink`.
- Alert rows show the clock time above its day at the inline end. The day reads "Today" or "Yesterday", and older alerts show the date.
- Arabic shows every number and clock time in Arabic-Indic digits. `renderTemplate` formats both.

## Patient screens

- Every patient screen starts with `PageHeader`, which holds the title, one line of context, and the demo tag.
- When a screen has nothing to list, show `Notice`: an icon, one sentence, and the next action.
- The patient header always carries the "Fasting help" link, so the break-fast guide is one tap away on every screen. Keep red for real alerts. A calm screen has no red on it.
- The daily log puts doses first. If a red alert is open, the break-fast guide moves above them.
- Signed-out visitors get the start page. Its sample day uses "Medicine A" style names and an "Example" tag, so nobody can read it as advice.
- Write for a patient. Say "what you sent" and "your plan". Keep "draft" and "cache" out of patient text.

## Welcome and account access

- The signed-out page pairs the account actions with a photograph of medicines beside dates and water at iftar. At 1024 px and wider, use two columns in the 1216 px `welcome` container. On smaller screens, show the full 16:9 photo below the account actions.
- The landing header links directly to fasting help, the language switch and, on larger displays, sign-in. The patient tabs belong to the app. Use the shared demo sign-in only when enabled, with the demo label and account disclosure visible. Keep the warning about real information above editable demo profile and consent fields.
- Everyone signs in on `/sign-in`, and the role decides which page opens. Below "How it works", the start page has one entry for caregivers and one for pharmacists, each with its own sign-up link.
- The bundled Noto Sans Arabic family covers both scripts throughout the product. The English welcome headline alone uses `editorial`, a local Georgia and Times serif stack, with the name of the month in teal italics. The Arabic headline uses the bundled family with no italics or tracking.

## Pages for every visitor

- `SiteFooter` links to help, privacy and about, and says that Reflow does not replace a doctor or pharmacist. On Home, Plan, Daily log and Band, the tab bar takes its place. Print leaves it out.
- An unknown address answers with status 404 and shows `NotFoundScreen`: one sentence, a button to the home page and a link to help.
- Each page sets its browser tab title in `lib/shell/page-metadata.ts`.

## Console

- `ConsoleNavigation` is the only way between console pages. A pharmacist sees the review queue, monitoring, reports and account. An administrator sees pharmacist access, the demo clock and account.
- Below 768 px the menu is one row that scrolls sideways, without icons. From 768 px it is a column that stays in view.
- `FilterList` gives the queue and the monitoring board the same search box and filter buttons. Each button shows its count.

## Type and spacing

Noto Sans Arabic covers Arabic and Latin. `next/font/local` bundles the variable font with the app. The WOFF2 font and its SIL Open Font License are in `app/fonts/`. Use localized digits for durations and tabular digits for countdowns. [Noto Sans Arabic upstream information](https://github.com/google/fonts/blob/main/ofl/notosansarabic/upstream_info.md)

| Type token | Size | Line height | Use |
|---|---|---|---|
| `caption` | 14 px | 1.5 | Navigation labels and tags |
| `ui` | 16 px | 1.5 | Compact controls and console navigation |
| `body` | 18 px | 1.65 | Patient text |
| `section` | 22 px | 1.45 | Section headings and wordmark |
| `title` | 32 px | 1.3 | Page titles |
| `wordmark` | 28 px | 1.25 | Header above phone widths |
| `display` | 34–56 px | 1.08 Latin, 1.45 Arabic | Welcome heading |
| `countdown` | 34–56 px | 1.25 | Time remaining |

Spacing uses a 4 px grid. Use 4–8 px within a label or icon group, 12–16 px between related controls, 20 px at phone edges, and 24–28 px between sections. Patient content is at most 608 px wide. The console workspace is at most 1280 px wide. The compact breakpoint is 384 px and gives the header space to show the Fasting help label. Respect browser safe-area insets at the header, content edges, and bottom navigation.

Patient body text is at least **18 px** and patient tap targets are at least **48 × 48 px**. Both are **plan defaults** with no cited source.

## Components

- Use `control` for 10 px corners on buttons and navigation, `panel` for 16 px content corners, and `pill` for compact status tags and standalone account or tour actions.
- Use the `panel` shadow (`0 6px 16px #083e4011`) on the next-dose panel. Separate other surfaces with the `line` border.
- Mirror placement with logical utilities and flip directional icons in Arabic. Keep symbols such as the clock and watch in their standard orientation.
- Use the shared Sonner toaster for short confirmations. Keep safety alerts in a persistent screen or banner.
- Keep pressed feedback visible. Use the short color transition only where it helps the user follow an interaction and disable it under reduced-motion preferences.
- Verify screens at the plan’s 412 × 915 px mobile viewport in both languages. Verify console layouts at 1440 × 900 px as well.

## Motion

Use Motion for route and wizard entrances (240 ms), tab and spotlight movement (260 ms), and guide transitions (240 ms). Use a short ease-out curve (`0.22, 1, 0.36, 1`) for the guide and progress transitions. Forward entrances start at the inline end. Backward entrances start at the inline start. Keep presses and list-item reveals at 150 ms, and animate countdown digits over 220 ms. New content and controls are available as soon as they mount.

Under reduced motion, use 150 ms opacity fades for entrances and guide transitions. Update the active tab, spotlight position and countdown digits immediately. Keep skeletons still.

## Guided tour

The start page offers an on-demand tour beside Get started. Patient and pharmacist first visits keep their own completion state. Profile and the console sidebar can replay the appropriate walkthrough. Steps highlight real controls. Never place a clinical decision inside the guide.

In `components/tour/steps.ts`, choose a Fluent Emoji character for each tour. Each step defines the object the character holds, a short reaction and the English and Arabic text. Set the matching `data-tour` on its target. Use `data-tour-detail` inside tall sections to focus a shorter excerpt on small phones. Missing and invisible targets drop out of the progress count.

- The character sits in the top start corner of the card and moves to the opposite corner when the arrow needs that space. With reduced motion, the character fades in. Skip comes before Back in the button row.
- Use `shadow-guide` (0 12px 48px #062e3338) to lift the card above the page and `shadow-step` (3 px sun ring and #062e33a8 overlay) to separate the active target.
- Arrows follow reading direction. Home and End select the first and last available steps. Tab stays in the guide. Escape and Skip return focus. Tapping the backdrop advances, while tapping text in the guide does not.
- The Fasting help step provides a live link within the guide and over the highlighted control.
