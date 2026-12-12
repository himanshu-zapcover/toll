# Toll review (light pre-demo pass)

**Verdict: APPROVED** — 0 blockers. Read-only review of `lib/toll.ts`, `lib/rules.ts`, `app/_http.ts` and all 8 `route.ts` files against `docs/TRD.md`. Nothing was run; no tests, no Stripe calls.

## Blockers
None. Every route matches the TRD table: status codes (200/201/202/400/401/402/403/404/502), 402 body fields, `approve_url` only for cap/per-request denials, `X-Toll-*` headers, webhook signature on the raw body, token in the URL fragment. Every handler wraps Stripe calls in try/catch and returns JSON 500.

## Non-blocking (ranked; none need fixing before the demo)

1. **`lib/toll.ts:166` — a half-finished wallet creation can never be retried.** `frozen_time: Date.now()` changes every second, but the idempotency key `toll-clock-<session>` stays the same. Stripe rejects a reused key with different params. Scenario: webhook creates the clock, then the subscription call fails; every retry and every `/claim?force=1` now returns 500 for that session, and the buyer has paid $5 with no wallet. Same cause makes overlapping `?force=1` polls return a harmless 500 (the UI ignores it). Fix: `frozen_time: session.created`. Demo workaround: start a fresh checkout.
2. **`lib/toll.ts:230-244` — charge without serve on a Stripe hiccup.** The ledger is debited first; if the meter event or product update then throws, the caller gets 500 and no content, and the meter is behind the ledger. Not covered by the existing `shortcut:` (that one is about upstream 502). Fix later: catch the `Promise.all` failure and still serve.
3. **`app/r/[id]/route.ts:17` — seed content is fetched from this same deployment.** On a Vercel preview URL with Deployment Protection the self-fetch gets 401, so the call is charged and returns 502. Demo on the production domain (or with `BASE_URL` set to it), and make sure the seed `target_url`s point at that same domain.
4. **`lib/toll.ts:235` — `spend` JSON lives in one metadata value (500 char limit).** After roughly 15-20 distinct resources on one wallet the update throws and every call 500s (nothing charged). Irrelevant for a 3-resource demo.
5. **`lib/toll.ts:165` — one test clock per wallet.** Stripe caps test clocks per account (I believe 100; not verified). If many rehearsal wallets exist, delete old clocks in the dashboard before going on stage.
6. **`app/approve/.../route.ts:10` — approval is a state-changing GET.** A chat app's link preview can approve before the human taps. Fine for the demo; make it a confirm button + POST later.
7. **`app/resources/route.ts:29` — Stripe 4xx on create (e.g. slug collision) returns 500, not 400.** Collision odds are 1 in 65k per name; ignore.
8. **`app/claim/[session_id]/route.ts:13` — any paid Checkout Session id in the account is accepted without `force`**, but it only returns a token if `wallet_customer` metadata exists, so only Toll sessions resolve. OK.

## Checked and fine
- Token and approve signatures: HMAC, constant-time compare, length-checked; customer id regex-constrained.
- `checkBudget` order: empty wallet beats approval; approval is consumed only by its own resource.
- Webhook: 400 on bad signature, 200 for other event types, 500 lets Stripe retry.
- Vercel: Node runtime (uses `node:crypto`), no filesystem or in-memory state, `connection()` on the two static-looking GETs, `.ts` import extension allowed in tsconfig.
- No secrets in code or responses; `fail()` exposes only the error message.

## Not checked
`app/page.tsx` beyond its claim polling, `scripts/`, PRD traceability table, and anything at runtime.
