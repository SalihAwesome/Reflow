# Prompt 2: build one unit

Give this prompt to your AI agent for each unit. Replace `<UNIT>` with the unit id, such as `U13`. Take the next unit of your lane from the "Who does what" table in `docs/software-plan.md`.

Copy everything below the line.

---

Build unit `<UNIT>` of the Reflow plan, and open one pull request for it. Claude, the reviewer, reviews and merges it. You never merge it.

## Before you write code

1. Run `git checkout main` and `git pull`.
2. Read `AGENTS.md` in full. Its rules override your defaults. Then read these parts of `docs/software-plan.md`: "How to read this", "Decisions that shape every unit", "Defaults", "Design" if the unit has a screen, and the full text of `<UNIT>`. Read `docs/verified-facts.md`, and the sections of `docs/project-brief.md` that the unit names.
3. Check that every unit in `<UNIT>`'s "Depends on" line has merged, with `gh pr list --state merged --search "<dependency id> in:title"`. If one is still open, you may stack your branch on its branch, with the pull request's base set to that branch, as `AGENTS.md` rule 12 says. If one has not started, stop and tell me.
4. Create a branch named after the unit, such as `u13-demo-rules`.
5. Load every skill in the unit's "Skills" line with the Skill tool. Also load `pstack:unslop` for the pull request text. If a skill does not load, write that down for the pull request and go on. Do not imitate a skill from memory.
6. Go through the unit's inputs and obey each status tag as `AGENTS.md` defines it. For an UNVERIFIED input, confirm it from a real call or a real document and add a row to `docs/verified-facts.md`. If you cannot confirm it, stop and tell me. For a NEEDS HUMAN input, leave the field `null` with a `reason` and build the rest.
7. If the plan is unclear, or two parts of it conflict, stop and ask me. Do not pick a reading.

## Build

1. Write the unit's check as failing tests first, with `pstack:tdd`.
2. Do every unchecked line of the unit's "Build" list, except lines marked HUMAN TASK. Those are for a person. Do not attempt them and do not report them as done.
3. Never write a clinical value, a URL, a library export, a GTIN, a prayer time, a phone number, or a citation from memory. Take it from `docs/verified-facts.md`, from a call you make now, or from the brief with the CLINICAL DRAFT tag.
4. Use only the stack in the plan. Before you call a package, read its installed version in `node_modules` and its real exports.
5. If the unit has a screen, follow "Design" in the plan. Use only the tokens in `web/DESIGN.md` and the UI packages in the plan. Build the loading, empty, and error states. Check the screen in Arabic, right to left. Run the `impeccable` critique and fix what it finds. Then use the `run` skill to start the app and take the screenshots that rule 9 of "Design" asks for.

## Check and open the pull request

1. Run the unit's check and the full test suite. If the check fails, fix the code. Never weaken a test, skip it, or change an expected value to match your output. If you cannot make it pass, open the pull request anyway and report the failure.
2. Run the `code-review` skill on your diff and fix what it finds.
3. Commit, push, and open the pull request with `commit-commands:commit-push-pr`. Title it with the unit id and the unit's title, such as `U13: write the rules for the five demo drug classes`. Fill every section of `.github/pull_request_template.md`: the real check output, pasted, not summarized; the screenshots; every NEEDS HUMAN field you left `null`; every CLINICAL DRAFT value you used; every new fact; every skill that did not load; and every HUMAN TASK still open.

## After the pull request opens

1. Read its comments every 5 minutes with `gh pr view <number> --comments`. If you cannot wait, tell me to ask you again later.
2. When a comment starts with `REVIEW` and says `changes needed`, run `git pull --rebase` first, because the reviewer may have pushed to your branch. Fix every numbered issue on the same branch and push. Never force-push over the reviewer's commits. Then reply with one comment that lists each issue number and what you did. If you think an issue is wrong, say why in that reply and leave that code as it is.
3. Stop when the pull request merges, or when the reviewer writes `needs a person`. Then tell me what happened, and name the next unit of my lane.

Never write a comment that starts with `HUMAN DONE`. Never write a name in a `reviewer` or `reviewedBy` field.
