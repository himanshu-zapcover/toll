CLEAR TO DEPLOY

Light pre-deploy pass, 2026-12-12. Scope: secrets, webhook, tokens, SSRF, error leakage. Stripe TEST mode only.
Counts: critical 0, high 0, medium 3, low 5. Not run: `npm audit`, live requests, Vercel env review.

## Passed
- Secrets: no real `sk_`/`rk_`/`whsec_` value in the tree or in `git log -p --all` (only the guard code and `sk_test_...` placeholders in `.env.example`). `.env*` and `.vercel` are ignored (`.gitignore:34,38`) and untracked.
- Webhook (`app/webhooks/stripe/route.ts:10`): `constructEvent` on the raw `req.text()` body before any action; bad signature returns 400.
- Fulfilment (`lib/toll.ts:155-206`): no double credit. Marker on the PaymentIntent (`:160`) plus per-session idempotency keys (`:163`); amount comes from Stripe (`:162`); the success URL and plain `/claim` grant nothing unless the session is paid.
- Tokens (`lib/toll.ts:25-45`): HMAC-SHA256, `timingSafeEqual` after a length check, `wallet:` / `approve:` prefixes so a wallet signature cannot be used as an approval or the reverse; customer id is regex-bound (`:38`).
- Key guard (`lib/toll.ts:18`): refuses anything not `sk_test_` / `rk_test_`. No secret reaches the client bundle.
- Errors (`app/_http.ts:5`): message only, no stack, no error object.

## Medium
- M1 SSRF via redirect and DNS, `lib/toll.ts:86` + `app/r/[id]/route.ts:17`. The guard checks the hostname string only; a public https URL that 302s to an internal address, or a DNS name that resolves to a private IP, is fetched and the body returned to the caller. Fix: `fetch(url, { redirect: 'error', signal: AbortSignal.timeout(10000) })`, then resolve and pin the IP before production. Impact on Vercel is small (no private network behind the function).
- M2 Agent can approve itself, `app/r/[id]/route.ts:59,77` + `app/approve/[customer]/[resource]/[sig]/route.ts:13`. `approve_url` is returned to the agent and approval is a plain GET, so the agent (or a chat link preview) can open it; the link also never expires and can be reused. Fix: make approval a POST from a confirm page and add an expiry or nonce to the signed message. Loss is bounded by the wallet balance.
- M3 Stuck top-up after a partial failure, `lib/toll.ts:166`. `frozen_time: Date.now()` changes on each retry, so reusing key `toll-clock-<session>` makes Stripe reject the retry (idempotency parameter mismatch): paid, but no wallet until the key expires (24h). Fix: derive `frozen_time` from `session.created`. Not a double-spend.

## Low
- L1 `app/r/[id]/route.ts:17`: no timeout or size limit on the upstream fetch. Fix: timeout as in M1.
- L2 `app/r/[id]/route.ts:24`: upstream `content-type` is served from Toll's origin, where the wallet token sits in `localStorage` (`app/page.tsx:26`). Not reachable by navigation (needs a Bearer header). Fix: add `X-Content-Type-Options: nosniff` and `Content-Disposition: attachment`.
- L3 `lib/toll.ts:26`: token secret falls back to `STRIPE_SECRET_KEY`, so rotating the Stripe key voids every wallet token. Fix: set `TOLL_SECRET` in Vercel.
- L4 `app/_http.ts:5`, `app/webhooks/stripe/route.ts:7`: 500s return raw Stripe and config messages (object ids, "not set"). Fix: log the message, return `internal error`.
- L5 `lib/toll.ts:22`: with `BASE_URL` unset, links are built from the request origin. Safe on Vercel; set `BASE_URL` anywhere else.

## Relative target URLs (`app/r/[id]/route.ts:17`)
Not attacker-reachable: `createResource` only stores absolute https URLs (`lib/toll.ts:80,86`), and an absolute URL ignores the base. Only seed data written straight to Stripe can be relative. A seller can point at Toll's own URLs, but no credentials are forwarded.

## Accepted demo-grade risks
- `GET/POST /resources` are unauthenticated: anyone can list or create resources (and trigger M1).
- Ledger is a non-atomic read-modify-write on Stripe metadata (`lib/toll.ts:2-3`): concurrent calls can under-charge or pass the daily cap.
- No rate limiting: each unauthenticated `GET /r/<id>` creates a Checkout Session; `/claim?force=1` and `/resources` are unthrottled.
- Wallet is charged before the upstream fetch and not refunded on a 502 (`app/r/[id]/route.ts:12`).
- The Checkout Session id is the claim ticket; wallet tokens do not expire and cannot be revoked.
