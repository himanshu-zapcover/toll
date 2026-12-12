// toll-middleware: put a Toll paywall for AI agents on your own URL.
// Zero dependencies. Works with Express/Connect (toll) and with fetch-style handlers such as
// Next.js route handlers (tollGate). Humans are not affected unless you mount it on their routes.
const DEFAULT_TOLL_URL = 'https://toll-eosin.vercel.app';

/** Ask Toll to charge the caller's wallet for one request to `resource`. */
export async function tollCheck({ resource, authorization, tollUrl = DEFAULT_TOLL_URL }) {
  const r = await fetch(`${tollUrl}/r/${encodeURIComponent(resource)}?charge_only=1`, {
    headers: authorization ? { authorization } : {},
  });
  const body = await r.json().catch(() => ({ error: 'toll_unavailable' }));
  return { paid: r.status === 200, status: r.status, body };
}

/** Express/Connect: app.use('/ev-report', toll({ resource: 'maya-ev-data' })) */
export function toll(options) {
  return async function tollMiddleware(req, res, next) {
    let check;
    try {
      check = await tollCheck({ ...options, authorization: req.headers.authorization });
    } catch {
      check = { paid: false, status: 502, body: { error: 'toll_unavailable' } }; // fail closed: never serve unpaid
    }
    if (check.paid) {
      res.setHeader('X-Toll-Charged', check.body.charged);
      res.setHeader('X-Toll-Balance', check.body.balance);
      return next();
    }
    res.statusCode = check.status;
    res.setHeader('content-type', 'application/json');
    res.end(JSON.stringify(check.body));
  };
}

/**
 * Fetch-style handlers: const gate = await tollGate(request, { resource });
 * if (!gate.paid) return gate.response; // the 402 with price, topup_url and claim_url
 */
export async function tollGate(request, options) {
  let check;
  try {
    check = await tollCheck({ ...options, authorization: request.headers.get('authorization') });
  } catch {
    check = { paid: false, status: 502, body: { error: 'toll_unavailable' } };
  }
  if (check.paid) return { paid: true, charged: check.body.charged, balance: check.body.balance };
  return { paid: false, response: Response.json(check.body, { status: check.status }) };
}
