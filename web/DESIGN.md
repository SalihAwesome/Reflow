---
name: Reflow
description: A fasting-day medicine schedule read like the prayer-time board on a masjid wall.
colors:
  brand: "#173a2f"
  brand-soft: "#dfe7e2"
  board: "#0f1d18"
  board-raised: "#1a2c25"
  board-line: "#2f443b"
  board-ink: "#f1f5f2"
  board-muted: "#a3b7ad"
  lamp: "#ffb43c"
  canvas: "#f3f3ef"
  surface: "#fcfcfa"
  paper: "#ffffff"
  ink: "#111d19"
  muted-ink: "#4a5953"
  line: "#d5d8d1"
  line-strong: "#a9b5ae"
  keep-ink: "#245447"
  keep-surface: "#dff0e5"
  move-ink: "#28486b"
  move-surface: "#e4eef9"
  adjust-ink: "#704112"
  adjust-surface: "#f7ecd6"
  prescriber-ink: "#683c4f"
  prescriber-surface: "#f5e8ee"
  unscheduled-ink: "#424c58"
  unscheduled-surface: "#e9edf0"
  green-ink: "#1e6135"
  green-surface: "#e2f1e4"
  amber-ink: "#714707"
  amber-surface: "#fbefc8"
  red-ink: "#8b292b"
  red-surface: "#fce8e5"
  red-strong: "#a3262a"
  fake-ink: "#6a481b"
  fake-surface: "#f6ecd9"
  simulated-ink: "#315669"
  simulated-surface: "#e3eff4"
typography:
  title:
    fontFamily: "Changa, Noto Sans Arabic, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.01em"
  section:
    fontFamily: "Changa, Noto Sans Arabic, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 600
    lineHeight: 1.35
    letterSpacing: "-0.01em"
  board-time:
    fontFamily: "Changa, Noto Sans Arabic, sans-serif"
    fontSize: "clamp(2rem, 8.5vw, 3.25rem)"
    fontWeight: 600
    lineHeight: 1
    fontFeature: "\"lnum\""
  countdown:
    fontFamily: "Changa, Noto Sans Arabic, sans-serif"
    fontSize: "clamp(1.875rem, 8.5vw, 2.75rem)"
    fontWeight: 600
    lineHeight: 1.1
    fontFeature: "\"lnum\", \"tnum\""
  countdown-ar:
    fontFamily: "Changa, Noto Sans Arabic, sans-serif"
    fontSize: "clamp(1.75rem, 8vw, 2.5rem)"
    fontWeight: 600
    lineHeight: 1.1
  time:
    fontFamily: "Changa, Noto Sans Arabic, sans-serif"
    fontSize: "1.625rem"
    fontWeight: 600
    lineHeight: 1.1
    fontFeature: "\"lnum\""
  body:
    fontFamily: "Noto Sans Arabic, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
    lineHeight: 1.65
  ui:
    fontFamily: "Noto Sans Arabic, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  caption:
    fontFamily: "Noto Sans Arabic, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 600
    lineHeight: 1.5
rounded:
  control: "8px"
  panel: "12px"
  pill: "9999px"
spacing:
  unit: "4px"
  stack: "8px"
  row-block: "12px"
  row-inline: "16px"
  gutter: "20px"
  section: "24px"
  tap: "48px"
components:
  button-primary:
    backgroundColor: "{colors.brand}"
    textColor: "{colors.paper}"
    typography: "{typography.ui}"
    rounded: "{rounded.control}"
    padding: "8px 20px"
    height: "48px"
  button-primary-hover:
    backgroundColor: "{colors.board}"
  button-inverse:
    backgroundColor: "{colors.board-ink}"
    textColor: "{colors.board}"
    typography: "{typography.ui}"
    rounded: "{rounded.control}"
    padding: "8px 20px"
    height: "48px"
  button-inverse-hover:
    backgroundColor: "{colors.paper}"
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.ui}"
    rounded: "{rounded.control}"
    padding: "8px 20px"
    height: "48px"
  button-outline-hover:
    backgroundColor: "{colors.brand-soft}"
  button-danger:
    backgroundColor: "{colors.red-strong}"
    textColor: "{colors.paper}"
    typography: "{typography.ui}"
    rounded: "{rounded.control}"
    padding: "8px 20px"
    height: "48px"
  button-danger-hover:
    backgroundColor: "{colors.red-ink}"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.body}"
    rounded: "{rounded.control}"
    padding: "0 12px"
    height: "48px"
  status-tag:
    typography: "{typography.caption}"
    rounded: "{rounded.pill}"
    padding: "4px 8px"
  panel:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "20px"
  next-dose-board:
    backgroundColor: "{colors.board}"
    textColor: "{colors.board-ink}"
    rounded: "{rounded.panel}"
    padding: "20px"
  next-dose-time:
    textColor: "{colors.lamp}"
    typography: "{typography.board-time}"
  plan-row:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    padding: "12px 16px"
  plan-row-lit:
    backgroundColor: "{colors.board}"
    textColor: "{colors.board-ink}"
    padding: "12px 16px"
  slot-heading:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    padding: "8px 16px"
  nav-tab:
    backgroundColor: "{colors.board}"
    textColor: "{colors.board-muted}"
    typography: "{typography.caption}"
    rounded: "{rounded.control}"
    height: "60px"
  nav-tab-active:
    backgroundColor: "{colors.board-raised}"
    textColor: "{colors.board-ink}"
---

# Design System: Reflow

`app/globals.css` declares every token in its `@theme` block and clears the Tailwind defaults (`--color-*: initial`, `--text-*: initial`, `--radius-*: initial`, `--shadow-*: initial`). Only the tokens below exist as utilities.

## Overview

**Creative North Star: "The prayer-time board"**

The fasting day reads like the timetable board on a masjid wall. Each row holds one time. The next row is lit and counts down. When a dose moves from next to taken, its row changes color in place and the rows around it keep their positions.

The system has two grounds. A plaster-white canvas holds panels, forms and lists. A near-black green board face holds the header, the patient tab bar, the console rail, the next-dose board on Home, and the one lit row in a list. Clock times sit in one column at the inline end of every row, set in Changa lining figures. Amber lamp color appears only on the board face.

Patient screens are a single column at most 608 px wide, with 18 px body text and 48 px tap targets. The pharmacist console uses the same tokens in a workspace up to 1280 px wide beside a board-colored rail, and shows one case at a time with the decision at its foot. Every plan names who decided it. The patient plan names the approving pharmacist once, under its heading. This world replaced the earlier look of rounded green health cards with a hero number.

**Key Characteristics:**
- Two grounds: plaster canvas (`canvas`, `surface`) and the dark board (`board`, `board-raised`).
- One amber lamp, on the board only, for the current item.
- A shared time column at the inline end of each row, in Changa lining figures, always laid out left to right.
- Hairline rules between rows. Panels at 12 px corners, controls at 8 px.
- Arabic and English are both first layouts. Every placement uses logical properties.

## Colors

A cool plaster neutral set, a deep pine green for actions, a near-black green board, and one amber lamp.

### Primary
- **Pine** (`brand`): filled primary buttons, text links, the focus ring on the plaster ground, the text caret, and `accent-color` for native inputs. The plan tracker draws done steps and their connector in Pine.
- **Pine wash** (`brand-soft`): hover and pressed fill for outline buttons and queue rows on the plaster ground, and the fill of count pills in the console.

### Secondary
- **Board face** (`board`): the header band, the patient tab bar, the console rail, the next-dose board, the lit row, the current tracker step, and toasts. It is also the hover fill of the primary button.
- **Raised board** (`board-raised`): hover and active fill on the board, the active tab, the current console link, and the inner panel of the lit dose on the next-dose board.
- **Board rule** (`board-line`): 1 px rules on the board, such as the date strip, the console rail edge and the dividers between later rows.
- **Board ink** (`board-ink`): primary text on the board, and the fill of the inverse button.
- **Board muted** (`board-muted`): secondary text, inactive tabs, the Hijri date and the brand-mark arc on the board.

### Tertiary
- **Lamp amber** (`lamp`): the next dose time on the board and in the lit row, the active tab icon and the 3 px tab lamp above it, the current console link marker, the current tracker and onboarding step number, the demo clock time, focus rings inside `.on-board`, the tour spotlight ring, the brand-mark sun, and text selection.

### Neutral
- **Plaster** (`canvas`): the page ground, slot headings in the plan, and the empty box-picture tile.
- **Surface** (`surface`): panels, plan lists, the outline button, and the tour bubble.
- **Paper** (`paper`): text on filled Pine and red buttons, input fields, and box pictures.
- **Ink** (`ink`): headings and primary text on plaster.
- **Muted ink** (`muted-ink`): secondary text, past rows, and slot icons.
- **Hairline** (`line`): panel borders and the dividers between rows.
- **Strong hairline** (`line-strong`): borders on inputs, selects, outline buttons and tracker step numbers, and the scrollbar thumb.

### States
Each state is an ink and surface pair. Text and icon take the ink together, on that state's surface.

| State | Ink | Surface | Use |
|---|---|---|---|
| Keep | `keep-ink` | `keep-surface` | Plan label, dose unchanged |
| Move | `move-ink` | `move-surface` | Plan label, dose moved to a new time |
| Adjust | `adjust-ink` | `adjust-surface` | Plan label, amount changed |
| Prescriber | `prescriber-ink` | `prescriber-surface` | Plan label, waiting for the prescriber |
| Unscheduled | `unscheduled-ink` | `unscheduled-surface` | Plan label, not on the schedule; dose marked not taken |
| Green | `green-ink` | `green-surface` | Safety green, dose taken, approval shield |
| Amber | `amber-ink` | `amber-surface` | Safety amber, incomplete case |
| Red | `red-ink` | `red-surface` | Safety red, red flags, break-fast guidance |
| Fake data | `fake-ink` | `fake-surface` | The tag on demo data |
| Simulated | `simulated-ink` | `simulated-surface` | The tag on simulated band readings |

`red-strong` fills the danger button, with `paper` text.

### Named rules
**The Lamp Rule.** Lamp amber appears only on a board-colored surface, and it marks the one current item in view: the next dose time, the active tab, the current step. It never appears on the plaster ground.

**The Paired Ink Rule.** A state color is used as its ink and surface pair, never one half alone. Demo data always carries the fake-data tag, and simulated readings always carry the simulated tag.

**The 4.5:1 Rule.** `tests/design-rules.test.mjs` reads the hex values from `app/globals.css` and fails when any listed pair falls below 4.5:1. The pairs are `ink`, `muted-ink` on `canvas`, `surface`, `paper`; `ink`, `muted-ink`, `brand` on `brand-soft`; `brand` on `canvas`; `paper` on `brand`, `board`, `red-strong`; `board-ink`, `board-muted`, `lamp` on `board` and `board-raised`; `board` on `board-ink`; and every state ink on its own surface. A new text-on-surface pairing gets a line in that test before it ships.

## Typography

**Display Font:** Changa (with Noto Sans Arabic, then sans-serif)
**Body Font:** Noto Sans Arabic (with sans-serif)

**Character:** Changa is a square Kufi-derived face with a Latin set. It sets names and times on the board. Noto Sans Arabic covers Arabic and Latin body text at reading sizes.

Both faces ship with the app through `next/font/local` in `app/[lang]/layout.tsx`. Noto Sans Arabic is `app/fonts/NotoSansArabic.woff2`, variable 100 to 900, exposed as `--font-reflow` and licensed under `app/fonts/OFL.txt`. Changa is `app/fonts/Changa.woff2`, variable 200 to 800, exposed as `--font-board` and licensed under the SIL OFL in `app/fonts/Changa-OFL.txt`.

Changa sets `h1`, `h2`, the wordmark, slot names (the plan's slot headings and the caregiver row names), form legends, and every clock time. Times use the `.board-figures` class, which sets `font-display` and lining numerals (`lnum`). The countdown and the daily dose times add tabular numerals so the column does not shift between rows.

Changa's `@font-face` carries `unicode-range: U+0000-065F, U+066A-06EF, U+06FA-FFFF`. That range leaves out the Arabic-Indic digits (U+0660 to U+0669) and the Extended Arabic-Indic digits (U+06F0 to U+06F9), so those digits fall back to Noto Sans Arabic. Changa's Kufi digits are hard to tell apart at a glance. `adjustFontFallback` is off for Changa, because a metric-adjusted fallback would also apply to the excluded digits.

### Hierarchy
- **Title** (600, 2.25rem / 36 px, 1.15): the page `h1`, the patient name on a console case, and the break-fast heading.
- **Section** (600, 1.375rem / 22 px, 1.35): `h2` panel headings, the wordmark, form legends.
- **Board time** (600, clamp 34 to 52 px, 1): the next dose time on the Home board. It is the largest figure on any screen.
- **Countdown** (600, clamp 30 to 44 px, 1.1): the time remaining under the board time, and the demo clock.
- **Time** (600 in rows, 1.625rem / 26 px, 1.1): the time column in plan rows, daily dose rows, caregiver rows and later rows on the board.
- **Body** (400 or 600, 1.125rem / 18 px, 1.65): all patient text and medicine names. This is the floor for patient reading text.
- **UI** (400 or 600, 1rem / 16 px, 1.5): buttons, dose quantities, console navigation, helper lines.
- **Caption** (600, 0.875rem / 14 px, 1.5): tab labels, tags, the board date strip, table header cells. Never uppercase.

English `h1` and `h2` use `letter-spacing: -0.01em`. Arabic headings keep normal spacing. Both use `text-wrap: balance`.

### Named rules
**The Board Figures Rule.** Every clock time uses `.board-figures`, sits in a `dir="ltr"` span, and takes the inline end of its row.

**The Arabic Countdown Rule.** English renders the countdown as NumberFlow unit figures. NumberFlow parses ASCII digits only, so Arabic renders the full reviewed sentence and fades it in on change. That sentence is longer than the English figures, so `[lang="ar"] p.text-countdown` in `app/globals.css` sets it at `clamp(1.75rem, 8vw, 2.5rem)` with `white-space: nowrap`. It stays on one line.

## Layout

Tailwind's spacing unit is 4 px (`--spacing: 0.25rem`). Spacing steps in use:

- 4 to 8 px inside a label or icon group.
- 12 px block and 16 px inline padding in a row (`py-3 px-4`).
- 16 px between blocks inside a panel or the board (`space-y-4`).
- 20 px panel and board padding (`p-5`), and the phone side gutter.
- 24 px between page sections (`space-y-6`).

The patient column is at most `container-patient` (38rem, 608 px) and centered. The console workspace is at most `container-console` (80rem, 1280 px). The `.shell-gutter` class sets the inline padding to 20 px or the device safe-area inset, whichever is larger. The header adds `safe-area-inset-top` and the tab bar adds `safe-area-inset-bottom`. The header is at least 64 px tall.

The patient tab bar is a sticky four-column grid at the bottom (Home, Plan, Daily, Band). Each tab is at least 60 px tall. The Profile screen hides it. At the `compact` breakpoint (24rem, 384 px) the header shows the Profile label next to its icon.

On the console at `md` (768 px) and up, the rail is a 256 px column at the inline start and stays in view as the page scrolls. Below `md` the rail becomes a two-column grid of links. It sits above the content on the review queue and below it on subpages.

The tap target floor is `tap` (3rem, 48 px) for every patient control. Patient body text is at least 18 px.

Verify every screen at 412 x 915 px in English and in Arabic. Verify console layouts at 1440 x 900 px as well.

## Elevation & Depth

Depth comes mostly from the two grounds. The dark board sits on the plaster canvas and needs no outline. Light panels are flat and take a 1 px hairline border. Two shadow tokens exist, plus the tour overlay.

### Shadow vocabulary
- **Panel** (`box-shadow: 0 0.75rem 1.75rem -0.75rem #0f1d1873`): the next-dose board, its loading state, and the demo clock panel.
- **Lift** (`box-shadow: 0 0.25rem 0.75rem -0.25rem #0f1d1833`): filled primary and danger buttons, the Pine camera tile on the scan screen, and the console decision panel. That panel is `paper` with no border, and from `lg` (1024 px) it sticks 16 px above the bottom of the viewport.
- **Tour scrim** (`box-shadow: 0 0 0 200vmax #0f1d18d9, inset 0 0 0 2px var(--color-lamp)`): the spotlight cut-out. It dims the page in board color and rings the target in lamp amber.
- **Tour bubble** (`box-shadow: 0 0.75rem 2rem -0.5rem #0f1d1880`): the coach-mark bubble.

### Named rules
**The One Edge Rule.** A surface declares its edge once, with a hairline border or a shadow, never both. Plaster panels and lists use `border-line`. The board uses `shadow-panel`. Outline buttons use `border-line-strong` and no shadow. Filled buttons use `shadow-lift` and no border.

## Shapes

Corners are firm.

- **Control** (8 px): buttons, inputs, selects, tabs, console links, box pictures, tracker step numbers, and the lit dose panel inside the board.
- **Panel** (12 px): panels, plan lists, the next-dose board, the tour bubble and spotlight, toasts.
- **Pill** (9999px): tags, count pills, the console's current-link marker, and the rounded ends of the tab lamp.

Rows inside a panel are separated with 1 px dividers (`divide-y divide-line`, or `divide-board-line` on the board) and have no corners of their own. A panel clips its rows with `overflow-hidden` or `overflow-clip`, so a lit row at the top or bottom takes the panel's corners.

The tab lamp is a 3 px bar at the top of the active tab, inset 22% from each inline edge, with rounded bottom corners. The console marks its current link with a 4 px pill bar at the inline start.

The brand mark (`components/shell/brand-mark.tsx`) is a 36-unit rounded square in `board-raised` with a `board-line` stroke. It holds a sun arc and horizon in `board-muted` and a lamp-amber sun. It is the fasting day from suhoor to iftar with the next dose lit.

Directional icons such as arrows flip in Arabic through `.directional-icon`. The clock, the watch and other symbols keep their standard orientation.

## Components

### Buttons
`components/ui/button.tsx` defines one shape for every variant.

- **Shape:** 8 px corners (`rounded-control`), at least 48 px tall, 20 px inline padding, UI size, weight 600.
- **Primary:** Pine fill, paper text, lift shadow. Hover and press switch the fill to the board face.
- **Inverse:** board-ink fill, board text. It is the one button on a board surface, such as View your plan on Home and Taken on the lit daily row. Hover and press switch to paper. Its focus ring is lamp amber.
- **Outline:** surface fill, strong hairline border, ink text. Hover sets the border to Pine and the fill to Pine wash. On the lit row it takes board colors with a `board-line` border.
- **Danger:** `red-strong` fill, paper text, lift shadow. Hover switches to `red-ink`.
- **Press and disabled:** `.press-feedback` scales the button to 0.98 on press, with a 150 ms ease-out on scale and colors. Disabled buttons drop to 50% opacity.
- **Focus:** a 2 px Pine outline at a 3 px offset on plaster. Inside any `.on-board` element the outline turns lamp amber.

### Tags
- **Style:** pill corners, caption size at weight 600, 4 px by 8 px padding (2 px by 8 px in console lists), a 15 px icon, the state's ink on its surface.
- **Use:** the fake-data and simulated tags (`components/shell/status-tag.tsx`), plan labels, risk levels, red flags.

### Panels
- **Corner style:** 12 px.
- **Background:** `surface` on the plaster canvas.
- **Shadow strategy:** none. See the One Edge Rule.
- **Border:** 1 px `line`.
- **Internal padding:** 20 px. Console panels and the screen notice panel use 16 px below the `sm` breakpoint (640 px). Console panel headings sit in a 12 px by 16 px band over a `line` rule.

### Inputs and fields
- **Style:** `paper` fill, 1 px `line-strong` border, 8 px corners, at least 48 px tall, 12 px inline padding, body size, `ink` text. Time and number inputs add `.board-figures`.
- **Focus:** the global 2 px Pine outline at a 3 px offset.

### Navigation
- **Header:** the board face with the brand mark at the inline start. Off Home it adds the wordmark in Changa at section size. The language switch, the alerts bell on Daily and the Profile link sit at the inline end, in `board-ink` with `board-muted` icons, and take `board-raised` on hover.
- **Patient tab bar:** the board face. Inactive tabs show a 22 px icon at stroke 1.75 and a caption label in `board-muted`. The active tab takes a `board-raised` fill, `board-ink` text, a lamp-amber icon at stroke 2.25, and the tab lamp. The fill slides between tabs over 260 ms.
- **Console rail:** the board face, 256 px wide, links at UI size. The current link takes `board-raised`, weight 600 and the lamp marker. Other links stay `board-muted`.

### Next-dose board
`components/patient-plan/countdown.tsx` renders the first thing on Home: one `.on-board` section with the board face, 12 px corners and the panel shadow. From top to bottom it holds:

1. A date strip with the Doha weekday and date in `board-ink` and the Umm al-Qura Hijri date in `board-muted`, at caption size over a `board-line` rule.
2. The Next dose heading, with the slot name and icon at the inline end.
3. The lit dose in a `board-raised` panel. Medicine names and quantities sit at the inline start. The dose time sits at the inline end in lamp amber at board-time size.
4. The time remaining at countdown size in `board-ink`, and a `board-muted` note under it.
5. Later today, a caption heading and one row per remaining time. Each row shows the slot name, the medicine names, and the time at time size in `board-ink`.
6. View your plan, a full-width inverse button.

### Plan rows
`components/patient-plan/day-view.tsx` lays out the plan as one bordered `surface` panel. A slot heading (Changa, body size, `canvas` fill, slot icon in `muted-ink`) opens each slot: suhoor, iftar, night, then fixed-clock doses. Each row holds a 48 px box picture, the medicine name in body weight 600, the quantity at UI size, and the time at the inline end at time size.

Row states restyle the row in place. A later row uses `ink`. A past row drops the name and time to `muted-ink`. The next row is lit, with the board face, `board-ink` text, `board-muted` details and the time in lamp amber. The daily dose list (`components/daily-use/doses.tsx`) and the caregiver list (`components/caregiver/actions.tsx`) use the same three states.

### Toasts
The Sonner toaster sits at top center. It uses the board face, `board-ink` text, panel corners and UI size. It carries short confirmations only. Safety alerts stay in a persistent screen or banner until the patient acts.

### Motion
`components/ui/motion.tsx` holds the shared timings. All of them use the ease-out curve `[0.22, 1, 0.36, 1]`.

- Route and wizard entrances take 240 ms, fading from 0.7 opacity and sliding 12 px on routes or 20 px elsewhere. Forward entrances start at the inline end and backward entrances at the inline start.
- The active tab fill and the tour spotlight move over 260 ms. Guide reactions take 300 ms. The coach-mark bubble uses a 290 ms spring with 0.24 bounce.
- Presses and list-item reveals take 150 ms. List items stagger 25 ms apart, capped at the fifth item.
- Countdown digits animate over 220 ms. The Arabic countdown sentence fades in and rises 6 px over 220 ms. A taken check pops over 240 ms.
- New content and controls are usable as soon as they mount.

Under reduced motion, entrances and guide reactions become 150 ms opacity fades. The active tab, the spotlight position and the countdown digits update at once. Presses do not scale. Skeletons stay still.

### Guided tour
Add a step to the right tour in `components/tour/steps.ts` with its English and Arabic title and body, its decorative asset and its guide reaction. Give the target element a matching `data-tour` value. The engine scrolls the target into view, skips missing or hidden elements, and mirrors logical placement in Arabic. Use the existing Fluent Emoji images and license in `public/tour/`. The spotlight dims the page in board color and rings the target in lamp amber. The bubble is a `surface` panel with 12 px corners and a 14 px rotated arrow.

## Do's and Don'ts

### Do:
- **Do** set every clock time in `.board-figures` inside a `dir="ltr"` span at the inline end of its row.
- **Do** light at most one row per list, the next dose, with the board face, `board-ink` text and the time in lamp amber.
- **Do** add `on-board` to any element that paints the board face, so its focus rings turn lamp amber.
- **Do** give each surface one edge: a hairline border on plaster, a shadow on the board.
- **Do** use each state's ink and surface together for text and icon, and keep the fake-data and simulated tags visible on demo and simulated data.
- **Do** use logical utilities (`ms-`, `pe-`, `start-`, `end-`, `text-start`) and flip directional icons with `.directional-icon`.
- **Do** add a contrast pair to `tests/design-rules.test.mjs` for every new text-on-surface pairing.
- **Do** keep patient body text at 18 px or larger and patient controls at 48 px or taller.
- **Do** verify at 412 x 915 px in English and Arabic, and the console at 1440 x 900 px.

### Don't:
- **Don't** use lamp amber on the plaster ground or as a general accent.
- **Don't** write arbitrary values (`text-[13px]`, `bg-[#1a2b3c]`, `w-(--size)`) or physical direction classes (`ml-`, `pr-`, `left-`, `text-right`). The design-rules test fails on them, including behind variants.
- **Don't** remove the `unicode-range` from the Changa declaration. Its Kufi Arabic-Indic digits are hard to tell apart.
- **Don't** let the Arabic countdown wrap. Keep its size rule in `app/globals.css`.
- **Don't** put a border and a shadow on the same surface.
- **Don't** move rows when a dose changes state. Restyle the row in place.
- **Don't** set captions or labels in uppercase.
- **Don't** animate skeletons or hold content behind an entrance animation.
