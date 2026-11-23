# Reflow

Reflow turns a patient's full medicine list into a pharmacist-approved fasting schedule for Ramadan, helps the patient take it at the right time, and checks live that it is working. It works in three steps: Plan, Take, Check.

Built for the QU HealthTech Hackathon 2026, Launchpad track, 26 to 28 November.

## Plan

Read [the software plan](docs/software-plan.md). It splits the software work into 41 units, each with a check, in three lanes. [The project brief](docs/project-brief.md) holds the product, the clinical rules, the hardware, and the demo script. [The brief review](docs/brief-review.md) checks its facts. [The verified facts](docs/verified-facts.md) hold what real sources confirmed. [AGENTS.md](AGENTS.md) holds the rules for every AI agent and the review loop.

## Run the demo clock locally

Start local Supabase and load the [demo seed](supabase/README.md). Set `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` in the web server environment using the local Project URL and Publishable key from `supabase status`. Set `SUPABASE_SERVICE_ROLE_KEY` in the server environment for case submission. Run `npm run dev` from `web/`.

Open `/console/demo` or `/ar/console/demo` and sign in with a Supabase account that has the `admin` role in `public.app_users`. The seed supplies the demo pharmacy accounts. An admin account is provisioned separately. In a separate browser profile, sign in as a seeded demo account on the same route to open the patient app and see its clock follow jumps and resets.
