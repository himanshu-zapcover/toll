# toll-middleware

Put a Toll paywall for AI agents on your own URL. Zero dependencies.

```js
import express from 'express';
import { toll } from 'toll-middleware';

const app = express();
// List the source once on https://toll-eosin.vercel.app/dashboard to get its id and price.
app.use('/ev-report', toll({ resource: 'maya-ev-data' }));
app.get('/ev-report', (req, res) => res.json({ report: '...' }));
```

- No `Authorization: Bearer <wallet token>`: the caller gets Toll's 402 JSON with `price`, `topup_url` (Stripe Checkout) and `claim_url`.
- Valid token within budget: Toll charges the wallet, sends the Stripe Meter event, and your handler runs.
- Over the daily cap: 402 with `reason` and an `approve_url` for the human.

For fetch-style handlers (Next.js, Hono, Workers) use `tollGate(request, { resource })`. See `examples/seller-express` and the live demo route `/demo-seller/ev-report`.
