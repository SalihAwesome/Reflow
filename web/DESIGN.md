# Reflow design system

Patients read the day in order from suhoor to iftar to night. The home screen puts the next dose above that sequence and keeps the plan one tap away. Every dose and alert list reads like a timetable, so a patient who learns one screen can read the others. The pharmacist console uses the same light palette with a wider workspace and a side navigation.

## Color

Use the named Tailwind tokens in `app/globals.css`. Apply text and icons together for plan labels, traffic-light states, demo data, and simulated readings.

| Token | Light mode value | Use |
|---|---|---|
| `canvas` | `#f1f4ed` | App canvas, browser chrome, and splash background |
| `surface` | `#fdfefa` | Header, navigation, and content panels |
| `paper` | `#ffffff` | Text on dark green and inverse controls |
| `ink` | `#182e28` | Headings and primary text |
| `muted-ink` | `#4b6056` | Secondary body text and inactive navigation |
| `line` | `#c8d4c9` | Panel borders and dividers |
| `brand` | `#28614e` | Primary action and focus indicator |
| `brand-deep` | `#183d33` | Next-dose panel, brand mark, and active navigation text |
| `brand-soft` | `#dfeee2` | Selected and pressed surfaces |
| `brand-on-dark` | `#c5ded0` | Secondary text on the next-dose panel and the lit row |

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

## Timetable rows

Home, Plan, the daily log, the caregiver view, the alert inbox and the pharmacist monitoring board use one row layout.

- Each row puts the medicine or alert at the inline start and its clock time at the inline end. Use `DoseClock` in `components/patient-plan/day-view.tsx` for dose times so every screen sets them at the same size and weight.
- The next dose is the only lit row in a list. It is `brand-deep` with `paper` text, `brand-on-dark` secondary text, and the time in `amber-surface`. On Home the lit row sits inside the next-dose panel on `brand`.
- Past rows use `muted-ink`. Later rows use `ink`.
- Alert rows show the clock time above its date at the inline end.
- Arabic shows every number and clock time in Arabic-Indic digits. `renderTemplate` formats both.

## Patient screens

- Every patient screen starts with `PageHeader`, which holds the title, one line of context, and the demo tag.
- When a screen has nothing to list, show `Notice`: an icon, one sentence, and the next action.
- The patient header always carries the "Fasting help" link, so the break-fast guide is one tap away on every screen. Keep red for real alerts. A calm screen has no red on it.
- The daily log puts doses first. If a red alert is open, the break-fast guide moves above them.
- Signed-out visitors get the start page. Its sample day uses "Medicine A" style names and an "Example" tag, so nobody can read it as advice.
- Write for a patient. Say "what you sent" and "your plan". Keep "draft" and "cache" out of patient text.

## Type and spacing

Noto Sans Arabic covers Arabic and Latin. `next/font/local` bundles the variable font with the app. The WOFF2 font and its SIL Open Font License are in `app/fonts/`. Use localized digits for durations and tabular digits for countdowns. [Noto Sans Arabic upstream information](https://github.com/google/fonts/blob/main/ofl/notosansarabic/upstream_info.md)

| Type token | Size | Line height | Use |
|---|---|---|---|
| `caption` | 14 px | 1.5 | Navigation labels and tags |
| `ui` | 16 px | 1.5 | Compact controls and console navigation |
| `body` | 18 px | 1.65 | Patient text |
| `section` | 22 px | 1.45 | Section headings and wordmark |
| `title` | 32 px | 1.3 | Page titles |
| `countdown` | 34–56 px | 1.25 | Time remaining |

Spacing uses a 4 px grid. Use 4–8 px within a label or icon group, 12–16 px between related controls, 20 px at phone edges, and 24–28 px between sections. Patient content is at most 608 px wide. The console workspace is at most 1280 px wide. The compact breakpoint is 384 px and gives the header space to show the Fasting help label. Respect browser safe-area insets at the header, content edges, and bottom navigation.

Patient body text is at least **18 px** and patient tap targets are at least **48 × 48 px**. Both are **plan defaults** with no cited source.

## Components

- Use `control` for 10 px corners on buttons and navigation, `panel` for 16 px content corners, and `pill` for compact status tags.
- Use the `panel` shadow (`0 6px 16px #183d3311`) on the next-dose panel. Separate other surfaces with the `line` border.
- Mirror placement with logical utilities and flip directional icons in Arabic. Keep symbols such as the clock and watch in their standard orientation.
- Use the shared Sonner toaster for short confirmations. Keep safety alerts in a persistent screen or banner.
- Keep pressed feedback visible. Use the short color transition only where it helps the user follow an interaction and disable it under reduced-motion preferences.
- Verify screens at the plan’s 412 × 915 px mobile viewport in both languages. Verify console layouts at 1440 × 900 px as well.

## Motion

Use Motion for route and wizard entrances (240 ms), tab and spotlight movement (260 ms), and guide reactions (300 ms). Use a short ease-out curve (`0.22, 1, 0.36, 1`) and a 290 ms spring for the coach mark bubble. Forward entrances start at the inline end. Backward entrances start at the inline start. Keep presses and list-item reveals at 150 ms, and animate countdown digits over 220 ms. New content and controls are available as soon as they mount.

Under reduced motion, use 150 ms opacity fades for entrances and guide reactions. Update the active tab, spotlight position and countdown digits immediately. Keep skeletons still.

## Guided tour

Add a step to the appropriate tour in `components/tour/steps.ts` with its English and Arabic title and body, decorative asset, and guide reaction. Give the corresponding UI element a matching `data-tour` value. The engine scrolls the target into view, skips missing or hidden elements, and mirrors logical placement in Arabic. Use the existing images and license in `public/tour/`.
