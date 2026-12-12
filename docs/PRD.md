# Toll PRD (Must scope)

## Problem
AI agents are a major source of web traffic, but most of the web cannot charge them. Sellers either block agents (lose revenue) or serve them free (pay hosting). Agent owners cannot sign up and top up with every source an agent finds mid-task, and have no single cap on total spend.

Focus seller: sources too small to have an API or billing (content sites, niche datasets, docs, research). They cannot charge at all, get scraped for free, and card fees make a $0.01 charge impossible unless someone pools them.

Why a topped-up API key is not enough: sellers are found at runtime (15 sources = 15 sign-ups), many sellers have no billing, amounts are too small for an account, and there is no single budget across sellers.

## Solution
Toll lets any web source charge AI agents per request. The first time an agent is blocked (HTTP 402), its human funds one wallet through Stripe Checkout; paying IS the sign-up. A Stripe webhook creates the wallet, the agent claims a token, and can then pay any Toll source within a budget. All prices are in USD for global customers.

Personas: **Maya** (Berlin, runs a niche market-data site, seller). **Raj** (London, runs a research agent, buyer).

## User stories (steps 1-9)

**1. List a URL.** As Maya, I list a URL with a USD price and get a paid link.
- Given a target URL and price $0.02, when I submit, then I get a paid link back.
- Given a missing or invalid price, then I see a clear error and nothing is created.

**2. Agent is blocked.** As an agent with no token, I get a 402 I can understand.
- Given no token, when I call the paid link, then I get 402 with price, topup_url and claim_url.
- The message is plain English an LLM can relay to its human (pay, then poll, then retry).

**3. Raj pays.** As Raj, I pay $5 on Stripe Checkout with no sign-up.
- Given topup_url, when I open it, then I see a $5 Stripe Checkout page.
- When I pay with test card 4242 4242 4242 4242, then I am not asked to create an account.

**4. Wallet is created.** As Toll, I create the wallet when payment completes.
- When Stripe sends checkout.session.completed, then a Customer exists with a $5 balance and a $2 daily cap.
- The Customer has a Credit Grant and a metered Subscription.
- A bad webhook signature is rejected.

**5. Agent claims its token.** As the agent, I poll the claim URL and get my token.
- Given payment not yet processed, then the claim URL answers "pending".
- Given the wallet exists, then it returns a token and a dashboard link.

**6. Paid call.** As the agent, I pay per request and get the content.
- Given a valid token, when I call a $0.02 source, then balance, daily cap and per-request limit are checked first.
- Then the ledger deducts $0.02, a Stripe Meter event is sent, and the content is returned.
- The response shows the amount charged and the remaining balance.

**7. Guardrail.** As Raj, I am protected from big surprise spends.
- Given a $2.50 premium report and a $2 daily cap, when the agent calls it, then it gets 402 daily_cap_exceeded.
- The 402 includes a one-tap approve_url; after Raj approves, the retry succeeds.

**8. Dashboard.** As Raj, I see where my money goes.
- It shows balance, spend by source, today vs cap, and bill so far (Stripe invoice preview).
- Numbers update after each paid call.

**9. Month end.** As a demo presenter, I show the real invoice.
- When I press the demo button, a Stripe test clock advances to the next billing period.
- Stripe issues the invoice with the prepaid credit applied, and the app shows its status.

## Stripe usage
| Stripe feature | Used for |
|---|---|
| Checkout Session | $5 top-up that doubles as sign-up |
| Webhook | checkout.session.completed creates the wallet |
| Customer | The wallet owner |
| Credit Grant | Prepaid $5 applied to usage |
| Meter + metered USD price | One event per paid call |
| Subscription | Bills metered usage monthly |
| Invoice preview | "Bill so far" on the dashboard |
| Test clock | Month-end invoice in the demo |
| Products | Also store seller resources (URL, price, earnings) |

## Out of scope
- Connect payouts to sellers
- Seller middleware package
- Auto top-up
- Multi-currency
- Production hardening and real money

## Success metric (demo)
The 4242 test card is charged live and the app reacts: the wallet appears, the balance drops per call, and a real Stripe invoice is issued with the credit applied.
