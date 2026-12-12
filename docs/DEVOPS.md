# DevOps

- Hosting: Vercel, auto-deploys from the GitHub repo. Everything runs on Stripe test mode.
- Env vars (see `.env.example`): `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, optional `TOLL_SECRET`, `BASE_URL`.
- Where they are set: Vercel project settings (Production and Preview) and `.env.local` for local runs. Never committed.
- Stripe webhook endpoint: `<BASE_URL>/webhooks/stripe`, event `checkout.session.completed`.
- CI: `.github/workflows/ci.yml` runs typecheck, tests and build on every push and PR. No secrets needed.
- Health check: `GET /health` returns `200 {"ok":true}`.
- Rollback: `vercel rollback` (previous production deploy), or `vercel rollback <deployment-url>`.
- Pre-demo: /health is up, webhook receives events, test card 4242 flow passes.
