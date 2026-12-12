import { connection } from 'next/server';
import { baseUrl, bearer, createResource, listResources, stripe, type Resource } from '@/lib/toll';
import { fail, json } from '../_http';

const withUrl = (r: Resource, base: string) => ({ ...r, paid_url: `${base}/r/${r.id}` });

export async function GET(req: Request) {
  await connection(); // never prerender: the list is live Stripe data
  try {
    const base = baseUrl(req);
    return json({ resources: (await listResources()).map((r) => withUrl(r, base)) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    body = null;
  }
  if (!body || typeof body !== 'object') return json({ error: 'body must be JSON: {name?, target_url, price}' }, 400);
  try {
    const r = await createResource(body);
    // A signed-in seller owns the source: its earnings then show on /seller.
    const seller = bearer(req);
    if (seller) await stripe().products.update('toll_' + r.id, { metadata: { seller } });
    return json(withUrl(r, baseUrl(req)), 201);
  } catch (e) {
    // Stripe SDK errors carry a `type` like "StripeConnectionError"; anything else is createResource's validation.
    if (String((e as { type?: unknown })?.type).startsWith('Stripe')) return fail(e);
    return json({ error: e instanceof Error ? e.message : 'invalid input' }, 400);
  }
}
