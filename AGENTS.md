# Rules for AI agents in this repo

Read this file before you do any work. `CLAUDE.md` points here.

## What to read

1. `docs/software-plan.md` holds the units. Do one unit at a time.
2. `docs/verified-facts.md` holds every endpoint, library export, clinical value, timetable, and code that someone confirmed from a real source. Where it differs from the brief, it wins. The project uses the IDF-DAR 2026 risk calculator, never the 2021 version. Its full point table is there.
3. `docs/project-brief.md` holds the product, the clinical rules, the hardware, and the demo script, in the team's words. Where the plan and the brief differ, the plan wins for how to build, and the brief wins for what the product does.

## Status tags

Every input in the plan carries one of five tags. Obey the tag.

| Tag | Meaning | What you do |
|---|---|---|
| VERIFIED | Someone confirmed this from a real source in a session. `docs/verified-facts.md` records the source and the date. | Use it as written. |
| DEFAULT | The plan chose this value. It has no clinical or scientific source. | Use it as written. Keep `"status": "default"` beside it in the data file. Never present it as measured or cited. |
| CLINICAL DRAFT | A clinical value or rule taken from the brief. No pharmacist has confirmed it against its source yet. | Use it as written, with `"status": "clinical-draft"`, the brief as `source`, and `reviewer: null` with a reason. The console shows "draft rule, not reviewed" wherever it is used. Only a person writes a name in `reviewer`. |
| UNVERIFIED | Nobody has confirmed this. | Confirm it from a real call or a real document first. Add the result to `docs/verified-facts.md`. If you cannot confirm it, stop and report. |
| NEEDS HUMAN | Only the team can supply this. | Leave the field `null` with a `reason`. Do not fill it. Build the rest of the unit, and name the missing input in the pull request. If the unit says to stop without it, stop and ask. |

## Rules

1. Never write a clinical value from memory. A dose, a threshold, a score point, a gap between doses, a drug fact, an ATC code, or an interaction comes from `docs/verified-facts.md`, from a source you open in this session, or from the brief with the CLINICAL DRAFT tag.
2. Never write a URL, a library export, a GTIN, a prayer time, a phone number, or a citation from memory either. Get it from `docs/verified-facts.md` or from a call you make in this session.
3. The AI reads, but never decides. Code under `web/lib/engine/` never imports `web/lib/ai/` or a network package. No AI output becomes a dose, a slot, or a label without the rules engine and a pharmacist.
4. No AI-written patient text. Every dosing, alert, and safety string comes from `shared/templates/`. Do not add a prop, a column, or an API field that carries free dosing text to a patient.
5. When the system is unsure about a medicine, the plan says "pharmacist decides". Missing data stays missing, as `null` with a `reason`. Do not guess, interpolate, or fill a typical value.
6. No alert, template, or screen tells a patient to skip, stop, or lower a medicine. Only the pharmacist decides a change.
7. No religious ruling of our own. Religious text appears only with a cited authority, and shows "ask a scholar" until the team supplies it.
8. The band never claims to measure glucose. No code computes, stores, or shows a glucose value from band signals.
9. Fake data lives only in `supabase/seed/` and in the simulators. Every fake JSON file has `"fake": true`. A screen that shows simulated band or tag data says so. No real patient data enters the repo.
10. Secrets stay out of git: the AI key, the Supabase service key, the VAPID private key, the tag tokens, and the Wi-Fi password. The AI key is read only in server code.
11. Run the unit's check and paste the real output in the pull request. If the check fails, report the failure. Do not weaken the check, skip it, or edit the expected value to match your output. Never change a band threshold to make a check pass.
12. One unit is one branch and one pull request. A unit may start on a branch stacked on an open dependency, with the pull request's base set to that branch. It merges only after the dependency merges.
17. Safety is always free. No plan, reminder, alert, or the "break your fast" screen sits behind a payment or an entitlement check.
18. A HUMAN TASK closes only when a person writes a comment that starts with `HUMAN DONE` and holds the evidence. An agent never writes that comment.
13. Use only the stack in the plan. If you need another package, say why in the pull request. Read a package's installed version and its real exports before you call it.
14. If the plan is unclear or two parts of it conflict, stop and ask. Do not pick a reading.
15. Load the skills that the unit names before you write code. If your tool cannot load a skill, say so in the pull request and continue. Do not imitate a skill from memory.
16. A line marked HUMAN TASK is work for a person. Do not attempt it, and do not report it as done.

## Review loop

Three people build the units, each with an agent of their own. Claude is the reviewer. It runs in one session on the repo owner's computer, and it reviews and merges every pull request. `docs/software-plan.md` says who owns which unit.

```mermaid
graph LR
  A[Builder agent opens PR<br/>title Uxx, check output pasted] --> B[CI runs]
  B --> C[Reviewer checks out the branch<br/>and runs the check]
  C -->|pass| D[Squash-merge, delete branch]
  C -->|changes needed| E[Builder fixes on the same branch<br/>and replies per issue]
  E --> B
  C -->|third changes needed| F[needs a person]
```

### If you wrote the pull request

1. Title it with the unit id, such as `U13: build the plan engine and the whole-plan check`. Fill in `.github/pull_request_template.md`: the pasted check output, every NEEDS HUMAN input you left `null`, every CLINICAL DRAFT value you used, and every skill you could not load.
2. Do not merge your own pull request.
3. After you open it, give your person the pull request link and end your turn. Do not wait for a review, and do not poll for comments.
4. When your person asks you to check the review, read the comments with `gh pr view <number> --comments`. If the newest comment that starts with `REVIEW` says `changes needed`, fix every numbered issue on the same branch and push. Reply with one comment that lists each issue number and what you did. If you think an issue is wrong, say why in that reply and do not change the code for it. Then end your turn again. If no `REVIEW` comment covers your newest commit yet, say so and end your turn.
5. The reviewer may rebase your branch or push a small fix to it. Run `git pull --rebase` before you change the branch again, and never force-push over the reviewer's commits.
6. Your work on the pull request is done when it merges, or when the reviewer writes `needs a person`.

### If you are Claude, the reviewer

1. Look at every open pull request that is not a draft. Review one when its newest commit has no `REVIEW` comment and its workflow has finished.
2. Check it against this list. Each item is a blocking issue when it fails.
   - The pull request holds one unit, and the units it depends on are merged.
   - The workflow passes. Check out the branch and run the unit's check yourself. Your output matches the pasted output.
   - Every new clinical value, URL, library export, GTIN, prayer time, and citation is in `docs/verified-facts.md`, or carries the CLINICAL DRAFT tag with the brief as its source, or the pull request records the call that returned it.
   - The code obeys every status tag and rules 1 to 18.
   - No test was weakened, skipped, or edited to match the output.
   - A unit with a screen follows "Design" in `docs/software-plan.md`, uses only its tokens and UI packages, and its pull request holds the screenshots that rule 9 asks for, in English and in Arabic.
   - The code has no bug that changes a plan line, a label, an alert level, a dose time, or a result the unit's check depends on.
3. For U11, U12, U15, U20, U28, and U32, and for any pull request that changes rule logic or a clinical value, get two second opinions. Stubs and scaffolding are exempt before you post. Send the diff and the unit text to Codex in read-only mode with the `codex-delegate` skill, and to one Claude subagent. Give each the same brief: find bugs that change a plan line, an alert, or a security boundary. Check each finding yourself. Post only the ones you confirm, and say which reviewer found each.
4. Post one comment per review. Start it with `REVIEW <first 7 characters of the commit>: changes needed` or `REVIEW <first 7 characters of the commit>: pass`. Number the blocking issues. Give the file and line, what is wrong, and what would fix it. Put style notes under a separate heading, and never block on them.
5. Use comments only. Do not use GitHub's approve or request-changes review, because GitHub refuses both on a pull request from the reviewer's own account.
6. Fix a small issue yourself on the author's branch. A small issue is one of these:
   - A rebase onto main, or a merge conflict where both sides stay.
   - A stale line to delete.
   - A change of about 10 lines that needs no choice item 7 sends to the repo owner, touches no clinical value, and changes no expected value in a test.

   Push with `git push --force-with-lease=<branch>:<commit you reviewed>`, so that a newer commit from the author stops the push. Say in your comment what you changed. Then wait for the workflow, run the check again, and review your own commit like any other. The author fixes every other issue.
7. When an issue has more than one reasonable fix, or the plan allows two readings, choose one yourself and give the reason in the review. Ask the repo owner to choose before you post the review in three cases only:
   - No option is clearly better than the others.
   - The choice touches something new that the team added or changed, such as a new feature, a new input, or an update to the plan.
   - The choice changes what a patient is told to do.
8. On `pass`, squash-merge the pull request and delete its branch. First run `gh pr list --base <branch>`, and set the base of each pull request it lists to main. Otherwise GitHub closes them when the branch is deleted. If the merge conflicts, rebase it yourself by item 6.
9. After three `changes needed` comments on one pull request, write `REVIEW: needs a person`, name what is still open, and stop reviewing it until a person replies.
10. Never merge when the workflow fails, when the unit's check fails, or when a HUMAN TASK is reported as done. A HUMAN TASK that is still open, such as a test on the real band, does not block a merge when the unit's check passes without it. The team runs the hardware tests on the demo table.
11. Never write a name in a `reviewer` or `reviewedBy` field. Only the person who reviewed does that.

## Commands

From the repository root, use these commands for the web app:

```sh
cd web
npm ci
npm run dev
```

Run `npm run lint`, `npm test`, and `npm run build` from `web/`. The test
command runs once. The dev and build commands validate YAML in `rules/` and
copy it as JSON alongside the mirrored `shared/` JSON under `web/generated/`.
Edit the source files and regenerate the output through the build.

With Docker Desktop running, run `supabase start` and `supabase test db` from
the repository root. Stop the local instance with `supabase stop` when done.
CI starts the database with only the containers its tests need.

From the repository root, use these commands for firmware:

```sh
cd firmware
pio test -e native
pio run -e band -e tag -e rig
```

The native test needs a host compiler. On Windows, use MinGW-w64 via MSYS2 with
`g++` on PATH, or install PlatformIO and GCC inside WSL (for example, install
`build-essential` on Ubuntu). Verify with `g++ --version` from the shell where
you run `pio`. See the [PlatformIO native toolchain guide](https://docs.platformio.org/en/latest/platforms/native.html).
The `tag` and `rig` builds use the same ESP32-C3 profile. A build verifies the
target configuration. Physical hardware checks belong to the units that use it.
