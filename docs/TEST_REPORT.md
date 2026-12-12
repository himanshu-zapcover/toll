# Toll test report (light pass, live: https://toll-eosin.vercel.app)

Read-only curl checks, test mode. Run 2026-12-12.

| # | Test | Expected | Actual | Result |
|---|------|----------|--------|--------|
| 1 | GET /health | 200 {ok:true} | 200 {"ok":true} | PASS |
| 2 | GET /resources | 200, 3 seed resources with paid_url | 200; ev-premium-report, nordic-grid-stats, maya-ev-data, each with paid_url | PASS |
| 3 | GET /r/maya-ev-data, no token | 402 + price, topup_url, claim_url | 402 payment_required; price $0.02; topup_url checkout.stripe.com; claim_url /claim/cs_test_... | PASS |
| 4 | Forged Bearer toll_cus_FAKE.abc | 402 payment_required | 402 payment_required (same body as no token) | PASS |
| 5 | GET /r/does-not-exist | 404 | 404 {"error":"unknown_resource"} | PASS |
| 6a | GET /claim/cs_test_doesnotexist | 404 | 404 {"error":"unknown_session"} | PASS |
| 6b | GET claim_url from step 3 | 202 {status:"pending"} | 202 {"status":"pending"} | PASS |
| 7a | GET /wallets/me, no token | 401 | 401 {"error":"invalid_token"} | PASS |
| 7b | POST /demo/advance-clock, no token | 401 | 401 {"error":"invalid_token"} | PASS |
| 8 | POST /webhooks/stripe, {} no signature | 400 | 400 {"error":"invalid signature"} | PASS |
| 9 | GET /approve/cus_x/maya-ev-data/badsig | 403 | 403 "This approval link is not valid." | PASS |
| 10 | POST /resources localhost target (SSRF) | 400 | 400 {"error":"target_url must be a public https URL"} | PASS |

Stripe Checkout sessions created by unauthenticated /r calls: 3 (cap respected). No resources created.

## Verified manually
- Paying $5 with test card 4242 on the live URL created the wallet via the Stripe webhook; the dashboard showed it.
- Paid calls dropped the balance by $0.02 each.
- A $2.50 call returned 402 daily_cap_exceeded and succeeded after one-tap approval.
- Advancing the test clock produced a paid Stripe invoice with $2.56 usage; the credit grant applied ($0.00 due).

## Not covered
Declined card 4000 0000 0000 0002 and duplicate-webhook replay (not in this light pass).

## Verdict
PASS: 12/12 live checks passed, 0 FAIL. Combined with the manual end-to-end verification, the deployment is demo-ready.
