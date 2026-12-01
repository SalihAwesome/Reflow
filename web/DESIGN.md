# Reflow design system

Reflow takes its look from the Museum of Islamic Art in Doha: a pale limestone building with octagonal geometry, standing over the blue water of the Gulf, lit warm at night. Patients read the day in order from suhoor to iftar to night. The home screen puts the next dose first, on a night-blue panel, and shows where the patient is in the fasting day. The pharmacist console uses the same palette with a wider workspace and a night-blue side rail.

## Color

Use the named Tailwind tokens in `app/globals.css`. Apply text and icons together for plan labels, traffic-light states, demo data, and simulated readings. `tests/design-rules.test.mjs` checks that each text and surface pair meets 4.5:1.

| Token | Value | Use |
|---|---|---|
| `canvas` | `#e8e6df` | Limestone app background and splash background |
| `surface` | `#f6f5f0` | Content panels, inputs, and the bottom navigation |
| `paper` | `#ffffff` | Text on blue and inverse controls |
| `ink` | `#13212e` | Headings and primary text |
| `muted-ink` | `#4a5563` | Secondary text and inactive navigation |
| `line` | `#cdc9bd` | Panel borders and dividers |
| `brand` | `#0b5566` | Gulf blue. Header, primary buttons, links, and the focus ring |
| `brand-deep` | `#0e2a3c` | Night blue. Next-dose panel, plan slot headers, and the console rail |
| `brand-soft` | `#d7e6e8` | Selected and pressed surfaces, the active tab |
| `brand-on-dark` | `#a8c4cf` | Secondary text and finished steps on blue |
| `brass` | `#d4a04a` | Now and next only. The brand mark, the next slot, the current step, and the active tab bar |
| `brass-ink` | `#7a4d0b` | Brass text on light surfaces |
| `brass-soft` | `#f1e4c8` | Text selection |

Keep brass for what is happening now or next. Do not use it to decorate. Brass text is legible on `brand-deep`, but not on `brand`.

| State | Ink | Surface |
|---|---|---|
| Keep | `keep-ink` `#1f5a4c` | `keep-surface` `#dcece4` |
| Move | `move-ink` `#1f4a72` | `move-surface` `#e0eaf4` |
| Adjust | `adjust-ink` `#6e420f` | `adjust-surface` `#f3e7d0` |
| Prescriber | `prescriber-ink` `#6a3450` | `prescriber-surface` `#f2e4ec` |
| Unscheduled | `unscheduled-ink` `#3f4a57` | `unscheduled-surface` `#e4e7ea` |
| Green | `green-ink` `#1b5e34` | `green-surface` `#ddeedf` |
| Amber | `amber-ink` `#6e4506` | `amber-surface` `#f8ebc4` |
| Red | `red-ink` `#8a2626` | `red-surface` `#f9e3df` |
| Fake data | `fake-ink` `#66451a` | `fake-surface` `#f1e6d2` |
| Simulated | `simulated-ink` `#2d5366` | `simulated-surface` `#dfebf1` |

The browser surfaces use the palette too: brass-soft text selection, a Gulf-blue caret, focus ring, and checkbox accent, and line-colored scrollbars.

## Type

Two faces, both under the SIL Open Font License, live in `app/fonts/`.

- Noto Sans Arabic (`--font-reflow`, variable 100 to 900) sets body text, controls, and labels in both scripts. [Upstream information](https://github.com/google/fonts/blob/main/ofl/notosansarabic/upstream_info.md)
- Reem Kufi (`--font-kufi`, static 500 and 700 cut from the variable font with overlaps removed) sets headings, the wordmark, and the countdown. It is a geometric Kufi with Josefin Sans as its Latin. [Upstream project](https://github.com/aliftype/reem-kufi)

`h1`, `h2`, `.text-title`, `.text-section`, and `.text-countdown` use the display face. In Arabic, section headings switch back to Noto Sans Arabic, because Kufi joins blur at 24 px. Arabic titles and the countdown stay in Kufi. Use the `font-display` utility to set Kufi on any other element. Use localized digits for durations and tabular digits for times and countdowns.

| Type token | Size | Line height | Use |
|---|---|---|---|
| `caption` | 14 px | 1.5 | Navigation labels and tags |
| `ui` | 16 px | 1.5 | Compact controls and console navigation |
| `body` | 18 px | 1.65 | Patient text |
| `section` | 24 px | 1.35 | Section headings and wordmark |
| `title` | 36 px | 1.2 | Page titles |
| `countdown` | 44–68 px | 1.1 | Time remaining |

Patient body text is at least **18 px** and patient tap targets are at least **48 × 48 px**. Both are **plan defaults** with no cited source.

## Shape

Corners are cut, not rounded. `.rounded-panel` (14 px) and `.rounded-control` (8 px) also set `corner-shape: bevel`, so panels and buttons have chamfered corners like the museum's octagons. Browsers without `corner-shape` show rounded corners instead. `rounded-pill` stays round for tags and counts.

Use the `octagon` class for markers: the day-line stations, plan tracker steps, plan slot icons, and console section numbers. It is a square with 29.3% bevelled corners, which makes a regular octagon.

## Layout

Spacing uses a 4 px grid. Use 4–8 px within a label or icon group, 12–16 px between related controls, 20 px at phone edges, and 24–28 px between sections. Patient content is at most 608 px wide. The console workspace is at most 1280 px wide. The compact breakpoint is 384 px and gives the header space to show the Profile label. Respect browser safe-area insets at the header, content edges, and bottom navigation.

- The header is Gulf blue with the brass octagon mark. Header links use paper text and a translucent paper hover.
- The bottom navigation is `surface`. The active tab has a `brand-soft` fill and a brass bar along its top edge, which slides between tabs.
- The console navigation is a night-blue rail. The current page is a paper-colored item.

## Components

- **Next-dose panel.** Night blue with the `panel` shadow (`0 12px 24px -12px #0e2a3c66`), the only shadow in the app. It holds the slot tag in brass, the countdown, the medicines, and the day line. Separate every other surface with the `line` border.
- **Day line.** Three octagon stations for suhoor, iftar, and night on one line. Finished stations show a check, the next one is brass, and later ones are outlined. The line is solid up to the next station and dotted after it.
- **Plan slots.** Each slot on the Plan screen has a night-blue header with an octagon icon. Dose times sit in their own end-aligned column with tabular digits.
- **Safety link.** The red "Break your fast" link keeps a red border so it reads as a safety control, not a panel.
- Mirror placement with logical utilities and flip directional icons in Arabic. Keep symbols such as the clock and watch in their standard orientation.
- Use the shared Sonner toaster for short confirmations. Keep safety alerts in a persistent screen or banner.
- Keep pressed feedback visible. Use the short color transition only where it helps the user follow an interaction and disable it under reduced-motion preferences.
- Verify screens at the plan's 412 × 915 px mobile viewport in both languages. Verify console layouts at 1440 × 900 px as well.

## App icon

`public/icon-192.png`, `icon-512.png`, and `icon-maskable-512.png` show the brass octagon with three night-blue waves. The maskable icon puts the mark on Gulf blue inside the safe zone. `components/shell/brand-mark.tsx` draws the same mark in the header.

## Motion

Use Motion for route and wizard entrances (240 ms), tab and spotlight movement (260 ms), and guide reactions (300 ms). Use a short ease-out curve (`0.22, 1, 0.36, 1`) and a 290 ms spring for the coach mark bubble. Forward entrances start at the inline end. Backward entrances start at the inline start. Keep presses and list-item reveals at 150 ms, and animate countdown digits over 220 ms. New content and controls are available as soon as they mount.

Under reduced motion, use 150 ms opacity fades for entrances and guide reactions. Update the active tab, spotlight position and countdown digits immediately. Keep skeletons still.

## Guided tour

Add a step to the appropriate tour in `components/tour/steps.ts` with its English and Arabic title and body, decorative asset, and guide reaction. Give the corresponding UI element a matching `data-tour` value. The engine scrolls the target into view, skips missing or hidden elements, and mirrors logical placement in Arabic. Use the existing images and license in `public/tour/`. The spotlight and bubble use the bevelled corners, and the spotlight edge is brass.
