import type Stripe from 'stripe';
import { baseUrl, fulfillCheckout, stripe, walletToken } from '@/lib/toll';
import { fail, json } from '../../_http';

export async function GET(req: Request, { params }: { params: Promise<{ session_id: string }> }) {
  const { session_id } = await params;
  try {
    let customerId: string | null | undefined;
    if (new URL(req.url).searchParams.get('force') === '1') {
      customerId = await fulfillCheckout(session_id); // fallback when the webhook is late
    } else {
      const session = await stripe().checkout.sessions.retrieve(session_id, { expand: ['payment_intent'] });
      customerId = (session.payment_intent as Stripe.PaymentIntent | null)?.metadata.wallet_customer;
    }
    if (!customerId) return json({ status: 'pending' }, 202);
    const token = walletToken(customerId);
    return json({ status: 'ready', token, dashboard_url: `${baseUrl(req)}/dashboard#token=${token}` });
  } catch (e) {
    if ((e as { code?: unknown })?.code === 'resource_missing') return json({ error: 'unknown_session' }, 404);
    return fail(e);
  }
}
