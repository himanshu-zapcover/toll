# Toll SDLC agent force

Eight Claude Code subagents, one job each. Copy `.claude/` into the root of the Toll repo; Claude Code picks them up automatically (check with `/agents`).

| # | Agent | Reads | Writes |
|---|-------|-------|--------|
| 1 | `prd-writer` (AIPM) | brief | `docs/PRD.md` |
| 2 | `technical-pm` | PRD | `docs/TRD.md`, `docs/ENG_PLAN.md` |
| 3 | `developer` | TRD, plan | code, unit tests |
| 4 | `reviewer` | code, TRD, PRD | `docs/REVIEW.md` |
| 5 | `tester` | PRD, TRD, live URL | tests, `docs/TEST_REPORT.md` |
| 6 | `deployer` | TRD | live URL, `docs/DEPLOY.md` |
| 7 | `infosec` | code, TRD, git history | `docs/SECURITY.md` (can block a deploy) |
| 8 | `devops` | repo, CI, hosting | CI config, `.env.example`, `/health`, `docs/DEVOPS.md` |

## Pipeline

0. "Use devops to set up the repo, CI and env template."
1. "Use prd-writer to write the PRD for Toll."
2. "Use technical-pm to turn the PRD into the TRD and engineering plan."
3. "Use deployer to ship a stub page now" (so hosting is proven early).
4. Loop: developer builds the next tasks, then reviewer reviews. Fix blockers before moving on. Run infosec after each review round.
5. "Use tester to run the end-to-end suite against the deployed URL."
6. "Use infosec for a final audit"; deploy only on CLEAR TO DEPLOY.
7. "Use deployer to deploy the final build and smoke-test it."

Hand-offs happen only through the files in `docs/`, so each agent can be run on its own and the jury can read the trail.

## Guardrails shared by all agents
- Stripe test mode only; keys from environment variables, never in files or logs.
- Changes to the Stripe account (webhook destinations, products) are confirmed with the user first.
- Global customers, USD pricing. No ProdE references.
