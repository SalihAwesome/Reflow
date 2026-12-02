---
version: 1
slug: "app-lang-page-tsx"
primary_target: "app/[lang]/page.tsx"
related_targets: ["app/[lang]/plan/page.tsx","app/[lang]/console/page.tsx"]
---

# Reflow patient app and console

Scope: every screen in `web/` (patient PWA at 412 x 915, pharmacist console at 1440 x 900). Mode: Operate. Build path: code-led. The user asked for a full redesign with no questions, so no decision round ran; the assigned direction was built unattended.

Audience and job: older fasting patients in Doha check the next dose in a hurry before suhoor (dark bedroom) and at iftar (bright table); caregivers follow a parent's doses; pharmacists review plans one case at a time and watch a monitoring board.

## Direction contract

THESIS: The fasting day is read like the prayer-time board on a masjid wall: fixed rows, one time per row, the next one lit and counting down. It refuses the category default of rounded health cards with a hero number.

OWN-WORLD: Plaster-white ground, a near-black green board face for the header, tab bar, console rail and the next-dose board, flat amber lamp digits used only on the board for now and next, Changa for names and times, Noto Sans Arabic for body. Square-ish 12 px panels, hairline rules, time column aligned at the inline end.

STORY: The patient sees what to take and how long until it, then the rest of today in order, then who approved it. The pharmacist sees one case and the decision at its foot.

FIRST VIEWPORT: Dark header band with the wordmark; on Home the page h1 sets the name, so the header shows only the mark. Home: the board, a top band with the Doha date and the Hijri date, the lit row (medicine and dose at the start, the dose time in amber at the end, the largest figure on the screen), the remaining-time field beneath it, then today's remaining rows at readable size, then View your plan. Safety link and tracker below.

FORM: Masjid prayer-time board, position 3 of 7. seed:a8ba1ae5ec6127f2. Raises: rows restyle in place for next, later, taken, without the grid moving (split-flap concourse); the next time is the largest figure on any screen (star atlas); the whole day stays readable, never a miniature (transit diagram); every plan names who decided it: the patient plan names the approving pharmacist once at its head because a patient line carries no decider, and the console names the rule or the pharmacist on every line (monochrome product); one time column shared across rows and screens (Crouwel grid).

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
