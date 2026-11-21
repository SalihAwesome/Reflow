# Prompt 1: set up your computer for Reflow

Give this prompt to your AI agent once, before your first unit. It is written for Claude Code. If you use another tool, the agent installs what its tool supports and reports the rest.

Copy everything below the line.

---

You are setting up this computer so that I can build units of the Reflow project with you. Reflow is a hackathon project: a Next.js web app, a Supabase backend, and ESP32 firmware. The repo is `https://github.com/SalihAwesome/saim`. My lane is `<A, B, or C>`.

Do the steps in order. Before you run an install command, run its `--help` or read its docs, and use the syntax you find. Do not trust a command or a flag from memory. Do not commit, push, or change any file in the repo. Do not put a key, a token, or a password in any file that git tracks.

## 1. Tools

Check each tool with its version command. Install only the ones that are missing, and tell me before you install anything that needs admin rights.

- Git, and the GitHub CLI `gh`. If `gh auth status` says I am not signed in, stop and tell me to type `! gh auth login`.
- Node.js, the current LTS release, with npm.
- Docker Desktop. The Supabase CLI needs it to run `supabase start`.
- The Supabase CLI.
- Google Chrome on this computer, and Chrome on the Android demo phone.
- Lane C only: PlatformIO Core, and a host C++ compiler for `pio test -e native`. On Windows, that is MinGW-w64 or WSL.

## 2. The repo

Clone the repo if it is not here yet, then read `AGENTS.md`, the "Decisions", "Design", and "Skills" sections of `docs/software-plan.md`, and the units of my lane in the "Who does what" table. Do not install the app's npm packages by hand. U01 and U05 add them to `web/package.json`. Once `web/package.json` exists on main, run `npm ci` in `web/`.

## 3. Claude Code plugins

Run `/plugin` and read how to add a marketplace and install a plugin. Then install:

- `pstack` from the marketplace `michael-denyer/pstack-claude`. It holds `pstack:tdd`, `pstack:typescript-best-practices`, `pstack:interrogate`, `pstack:technical-writing`, `pstack:unslop`, and `pstack:fix-ci`.
- From the official marketplace `anthropics/claude-plugins-official`: `commit-commands`, `frontend-design`, `playwright`, `typescript-lsp`, and `context7`. Context7 gives you the real docs of a library version, which helps you read a package's exports.
- `backend-design` and `coding-skills`. They come from the Anthropic plugin directory. Look for them in `/plugin`. If they are not there, tell me to add them from the plugin directory in my claude.ai settings, then restart Claude Code.

## 4. Skills from GitHub

Run `npx skills --help` and read how to add skills globally for Claude Code. Then add the skills from these repos:

- `pbakaus/impeccable`, for `impeccable`.
- `Leonxlnx/taste-skill`, for `design-taste-frontend`.
- `emilkowalski/skills`, for `mobile-native`, `animate`, `ask-sonner`, `break-ui`, `emil-design-eng`, and `pick-ui-library`.
- `amElnagdy/delegate-skills`, for `codex-delegate` and `claude-delegate`. These are optional. Add them only if I say I want to hand work to another agent.

## 5. Check

Restart Claude Code if a step says to. Then check that each skill in the plan's "Skills" table is in your skill list: `pstack:tdd`, `pstack:typescript-best-practices`, `coding-skills:parse-dont-validate`, `coding-skills:clocks-and-time`, `coding-skills:unicode-pitfalls`, `coding-skills:floating-point`, `backend-design:data-modeling-discipline`, `backend-design:migration-safety`, `backend-design:auth-and-authorization`, `backend-design:security-discipline`, `backend-design:idempotency-and-side-effects`, `claude-api`, `impeccable`, `design-taste-frontend`, `frontend-design:frontend-design`, `mobile-native`, `animate`, `ask-sonner`, `dataviz`, `break-ui`, `emil-design-eng`, `run`, `pstack:technical-writing`, `pstack:unslop`, `pstack:interrogate`, `security-review`, `pstack:fix-ci`, `commit-commands:commit-push-pr`, and `code-review`. `claude-api`, `dataviz`, `run`, `security-review`, and `code-review` come with Claude Code.

End with one table: each tool and each skill, with "ready" or "missing", and for each missing one, what you tried and what I must do.
