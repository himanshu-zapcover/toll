# Toll TRD

Stack: Next.js (App Router, route handlers) on Vercel, `stripe` Node SDK, no database.
**All state lives in Stripe (test mode, USD):** a resource is a Product `toll_<slug>` with metadata; a wallet is a Customer with metadata. A wallet token is `toll_<cus_id>.<hmac>` so no lookup table is needed.

Core logic is already written in `lib/toll.ts` and `lib/rules.ts`. **Do not change their exported signatures**; routes, UI and scripts are thin layers over them.

Env vars (server only): `STRIPE_SECRET_KEY` (sk_test_), `STRIPE_WEBHOOK_SECRET` (whsec_), optional `TOLL_SECRET`, `BASE_URL`.
Stripe constants: meter event name `toll_request` (value = cents), metered price lookup_key `toll_request_usd` (1 cent per unit, USD, monthly).

## API contract (all JSON; amounts in the API are integer cents plus a `"$0.02"` display string where noted)

| Route | Auth | Behaviour |
|---|---|---|
| `GET /health` | none | `200 {ok:true}` |
| `GET /resources` | none | `200 {resources: Resource[]}` from `listResources()`; each also gets `paid_url` |
| `POST /resources` | none | body `{name?, target_url, price}` (price in dollars, e.g. `0.02`). `201 {id, paid_url, price_cents, ...}` via `createResource()`; `400 {error}` on its thrown Error |
| `GET /r/{id}` | Bearer optional | `charge(bearer(req), id)`. See below |
| `GET /claim/{session_id}` | none (session id is the ticket) | Looks up the wallet for a paid Checkout Session. `200 {status:"ready", token, dashboard_url}` or `202 {status:"pending"}`. With `?force=1` it calls `fulfillCheckout()` itself (fallback if the webhook is late); without it, it only reads `payment_intent.metadata.wallet_customer` |
| `POST /webhooks/stripe` | Stripe signature | Verify with `stripe().webhooks.constructEvent(await req.text(), sig, STRIPE_WEBHOOK_SECRET)`; `400` on bad signature. On `checkout.session.completed` call `fulfillCheckout(session.id)`. Always `200 {received:true}` otherwise |
| `GET /wallets/me` | Bearer | `walletView()`; `401` if token invalid |
| `GET /approve/{customer}/{resource}/{sig}` | signature in URL | If `approveSigOk` then `approveOnce()` and return a tiny HTML page "Approved. Your agent can retry."; else `403` |
| `POST /demo/advance-clock` | Bearer | `advanceClock()`; `200 {status, frozen_time}`; `401` if token invalid |

### `GET /r/{id}` responses
- `unknown_resource` -> `404 {error}`
- `payment_required` -> **402** `{error:"payment_required", message, seller, resource, price:"$0.02", price_cents, currency:"usd", topup_url, claim_url, how_to_pay}` using `createTopup(baseUrl(req), id)`. `message`/`how_to_pay` are plain English an LLM agent can relay to its human: pay at topup_url (Stripe Checkout, $5, no sign-up), then poll claim_url for a token, then retry with `Authorization: Bearer <token>`.
- budget denial -> **402** `{error: reason, reason, message, price, price_cents, balance_cents, spent_today_cents, daily_cap_cents, approve_url?}`. `approve_url = {base}/approve/{customerId}/{id}/{approveSig(customerId,id)}`, included for `daily_cap_exceeded` and `per_request_limit_exceeded` only (not `insufficient_balance`, which instead gets a fresh `topup_url`... keep it simple: just the message).
- ok -> fetch `resource.target_url` server-side and return its body with its content-type, status 200, plus headers `X-Toll-Charged: $0.02`, `X-Toll-Balance: $4.98`. If the upstream fetch fails return `502` (the charge is not refunded; shortcut noted in code).

`dashboard_url` = `{base}/#token=<token>` (fragment, so the token never reaches server logs).

## Data model (Stripe metadata)
- Product `toll_<slug>`: `toll_resource=1, target_url, price_cents, requests, earned_cents`
- Customer: `toll_wallet=1, balance_cents, daily_cap_cents (200), max_per_request_cents (300), day, spent_today_cents, spend (JSON by resource), approved, clock, subscription, checkout_session`
- Each wallet also has: a Credit Grant ($5, metered scope), a Subscription on the metered price (`send_invoice`), its own Test Clock.

## Seed data (created by `scripts/setup-stripe.mjs`, served from `public/demo-content/`)
| id | name | price | target |
|---|---|---|---|
| `maya-ev-data` | Maya's EV charging market data (Berlin) | $0.02 | `/demo-content/ev-charging-europe.json` |
| `nordic-grid-stats` | Nordic grid capacity stats | $0.02 | `/demo-content/nordic-grid.json` |
| `ev-premium-report` | EV charging 2027 premium report | $2.50 | `/demo-content/premium-report.json` |

The premium report is $2.50 so that it breaks the $2 daily cap on a fresh wallet.
