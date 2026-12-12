# Toll

Toll lets any web source charge AI agents per request. The first 402 response becomes the onboarding: the agent's human pays once, and from then on one wallet, one budget and one Stripe invoice cover every source the agent uses.

## Live demo

Live URL: https://toll-eosin.vercel.app

## How it works

1. A seller registers a resource (`POST /resources`) and gets a paid URL, `/r/{id}`.
2. An agent calls `GET /r/{id}` with no token and gets a `402` with a price, a `topup_url` and a `claim_url`.
3. The human pays $5 at `topup_url` (Stripe Checkout). Paying is the sign-up.
4. Stripe sends `checkout.session.completed` to `/webhooks/stripe`, and Toll creates the wallet.
5. The agent polls `claim_url` and receives a bearer token.
6. The agent retries `GET /r/{id}` with the token, gets the content and pays the price from the wallet.
7. Each paid call records one Stripe meter event; budget rules (daily cap, per-request limit) can deny a call with an `approve_url` for the human.
8. The dashboard shows balance, spend per source and the "bill so far" from an invoice preview.
9. At month end (a Test Clock jump in the demo) Stripe issues one invoice for all usage, net of the prepaid credit.

## How Stripe is used

| Stripe object | Role in Toll |
|---|---|
| Checkout Session | Top-up. Payment is the sign-up (USD). |
| Webhook `checkout.session.completed` | Creates the wallet. |
| Customer | One per wallet. Also stores the real-time ledger in metadata. |
| Credit Grant | Prepaid $5, applied at invoice time. |
| Billing Meter `toll_request` + metered USD price | One meter event per paid call, value in cents. |
| Subscription | Turns usage into a monthly invoice. |
| Invoice preview | Dashboard "bill so far". |
| Test Clock | Jumps to month end in the demo to produce the real invoice. |
| Products | Seller resources, their price, request and earnings counters. |

All state lives in Stripe, with no separate database. The real-time balance is kept in Toll's ledger because Credit Grants only apply at invoice time.

## Connect via MCP

Toll is also a remote MCP server, so Claude, Cursor, ChatGPT and agent frameworks can use it as a connector:

```
https://toll-eosin.vercel.app/mcp
```

- Claude Code: `claude mcp add --transport http toll https://toll-eosin.vercel.app/mcp`
- Cursor (`.cursor/mcp.json`):

  ```json
  {
    "mcpServers": {
      "toll": { "url": "https://toll-eosin.vercel.app/mcp" }
    }
  }
  ```

- ChatGPT and Claude apps: Settings, Connectors, Add custom connector, paste the URL above.

Tools: `toll_list_sources`, `toll_fetch`, `toll_claim`, `toll_wallet`.

The server is stateless Streamable HTTP (JSON-RPC over `POST /mcp`, no sessions). The wallet token is passed as an `Authorization: Bearer` header or as a `wallet_token` argument.

## For sellers: put Toll on your site

List a source on the dashboard to get its paid link, then pick one of three ways, from simplest to strongest:

1. **Point AI agents to it.** Add the paid link to your `llms.txt` and as a `<link rel="alternate">` tag. Live example: `/llms.txt` on the demo site lists every source.
2. **Redirect AI bots to it.** Five lines on your server send GPTBot, ClaudeBot and PerplexityBot to the paid link while humans read for free.
3. **Toll middleware on your own URL.** `app.use('/ev-report', toll({ resource: 'maya-ev-data' }))` makes your own route return the 402 and charge per request. Code: `packages/toll-middleware`, example: `examples/seller-express`, live: `/demo-seller/ev-report`.

## Run locally

```bash
npm i
cp .env.example .env.local   # fill in your Stripe test keys
node scripts/setup-stripe.mjs <BASE_URL>
npm run dev
node scripts/demo-agent.mjs
```

## Try it with curl

```bash
curl -i $BASE_URL/r/maya-ev-data          # 402 with topup_url and claim_url
# open topup_url, pay with test card 4242 4242 4242 4242
curl $BASE_URL/claim/<session_id>         # poll until {"status":"ready","token":...}
curl -H "Authorization: Bearer <token>" $BASE_URL/r/maya-ev-data
```

## Built with an agent force

The product was built by a team of specialised Claude Code agents. Their roles are in `.claude/agents/`.
The design and API contract they worked from are in `docs/`.

## Limits

- Stripe test mode only.
- Demo-grade ledger: Stripe metadata without transactions, so concurrent calls can race.
- No seller payouts yet.
