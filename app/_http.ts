// Shared by the route handlers (not a route: no route.ts here).
export const json = (body: unknown, status = 200) => Response.json(body, { status });

/** Unexpected failure (usually Stripe) -> 500 JSON. Only the message is exposed, never the error object. */
export const fail = (e: unknown) => json({ error: e instanceof Error ? e.message : 'internal error' }, 500);
