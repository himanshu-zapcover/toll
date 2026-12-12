// Seller dashboard data: this seller's sources and earnings, read from Stripe Product metadata.
import { baseUrl, bearer, stripe } from '@/lib/toll';
import { fail, json } from '../../_http';

const FEE_PCT = 10;

export async function GET(req: Request) {
  const id = bearer(req);
  if (!id) return json({ error: 'unauthorized' }, 401);
  try {
    const c = await stripe().customers.retrieve(id);
    if (c.deleted || !c.metadata.toll_seller) return json({ error: 'unauthorized' }, 401);
    const base = baseUrl(req);
    const { data } = await stripe().products.list({ active: true, limit: 100 });
    const sources = data
      .filter((p) => p.metadata.toll_resource && p.metadata.seller === id)
      .map((p) => {
        const rid = p.id.replace(/^toll_/, '');
        return {
          id: rid,
          name: p.name,
          price_cents: Number(p.metadata.price_cents),
          requests: Number(p.metadata.requests || 0),
          earned_cents: Number(p.metadata.earned_cents || 0),
          paid_url: `${base}/r/${rid}`,
        };
      });
    const earned = sources.reduce((n, s) => n + s.earned_cents, 0);
    const fee = Math.round((earned * FEE_PCT) / 100);
    return json({
      email: c.email,
      sources,
      requests: sources.reduce((n, s) => n + s.requests, 0),
      earned_cents: earned,
      fee_cents: fee,
      payable_cents: earned - fee,
      fee_pct: FEE_PCT,
    });
  } catch (e) {
    return fail(e);
  }
}
