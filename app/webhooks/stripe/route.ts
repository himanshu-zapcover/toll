import type Stripe from 'stripe';
import { fulfillCheckout, stripe } from '@/lib/toll';
import { fail, json } from '../../_http';

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return json({ error: 'STRIPE_WEBHOOK_SECRET is not set' }, 500);
  let event: Stripe.Event;
  try {
    event = stripe().webhooks.constructEvent(await req.text(), req.headers.get('stripe-signature') ?? '', secret);
  } catch {
    return json({ error: 'invalid signature' }, 400);
  }
  try {
    // fulfillCheckout is idempotent, so a 500 here just makes Stripe retry safely.
    if (event.type === 'checkout.session.completed') await fulfillCheckout(event.data.object.id);
    return json({ received: true });
  } catch (e) {
    return fail(e);
  }
}
