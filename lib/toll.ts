// Toll core. All state lives in Stripe: resources are Products, wallets are Customers.
// shortcut: metadata read-modify-write is not atomic, so concurrent calls on one wallet can
// under-charge; move the ledger to a real DB with transactions before real money.
import Stripe from 'stripe';
import crypto from 'node:crypto';
import { checkBudget, toCents, type Denial } from './rules.ts';

export const METER_EVENT = 'toll_request';
export const PRICE_LOOKUP_KEY = 'toll_request_usd';
export const TOPUP_CENTS = 500;
export const DEFAULT_DAILY_CAP_CENTS = 200;
export const DEFAULT_MAX_PER_REQUEST_CENTS = 300;

let _stripe: Stripe | undefined;
export function stripe(): Stripe {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error('STRIPE_SECRET_KEY is not set');
  if (!key.startsWith('sk_test_') && !key.startsWith('rk_test_')) throw new Error('Toll runs in Stripe test mode only');
  return (_stripe ??= new Stripe(key));
}

export const baseUrl = (req: Request) => process.env.BASE_URL || new URL(req.url).origin;

// ---------- tokens (stateless: HMAC over the Stripe customer id) ----------
function sign(msg: string): string {
  const secret = process.env.TOLL_SECRET || process.env.STRIPE_SECRET_KEY;
  if (!secret) throw new Error('TOLL_SECRET is not set');
  return crypto.createHmac('sha256', secret).update(msg).digest('base64url');
}
function sigOk(msg: string, sig: string): boolean {
  const a = Buffer.from(sign(msg)), b = Buffer.from(sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const walletToken = (customerId: string) => `toll_${customerId}.${sign(`wallet:${customerId}`)}`;

/** Returns the Stripe customer id for a valid bearer token, else null. */
export function verifyToken(token: string | null | undefined): string | null {
  const m = /^toll_(cus_[A-Za-z0-9]+)\.([A-Za-z0-9_-]+)$/.exec(token ?? '');
  return m && sigOk(`wallet:${m[1]}`, m[2]) ? m[1] : null;
}
export const bearer = (req: Request) => verifyToken(req.headers.get('authorization')?.replace(/^Bearer\s+/i, ''));

export const approveSig = (customerId: string, resourceId: string) => sign(`approve:${customerId}:${resourceId}`);
export const approveSigOk = (customerId: string, resourceId: string, sig: string) =>
  sigOk(`approve:${customerId}:${resourceId}`, sig);

// ---------- resources (Stripe Products with id toll_<slug>) ----------
export type Resource = { id: string; name: string; target_url: string; price_cents: number; requests: number; earned_cents: number };

const toResource = (p: Stripe.Product): Resource => ({
  id: p.id.replace(/^toll_/, ''),
  name: p.name,
  target_url: p.metadata.target_url,
  price_cents: Number(p.metadata.price_cents),
  requests: Number(p.metadata.requests || 0),
  earned_cents: Number(p.metadata.earned_cents || 0),
});

export async function getResource(id: string): Promise<Resource | null> {
  if (!/^[a-z0-9-]{1,40}$/.test(id)) return null;
  try {
    const p = await stripe().products.retrieve(`toll_${id}`);
    return p.active && p.metadata.toll_resource ? toResource(p) : null;
  } catch {
    return null;
  }
}

export async function listResources(): Promise<Resource[]> {
  const { data } = await stripe().products.list({ active: true, limit: 100 });
  return data.filter((p) => p.metadata.toll_resource).map(toResource);
}

/** Throws Error with a user-facing message on invalid input. */
export async function createResource(input: { name?: unknown; target_url?: unknown; price?: unknown }): Promise<Resource> {
  const cents = toCents(input.price);
  if (cents === null) throw new Error('price must be a USD amount between 0.01 and 100');
  let url: URL;
  try {
    url = new URL(String(input.target_url));
  } catch {
    throw new Error('target_url must be a valid URL');
  }
  // Toll fetches target_url server-side, so refuse anything that could point inside our network (SSRF).
  // shortcut: hostname check only, no DNS-rebinding defence; resolve and pin IPs before production.
  if (url.protocol !== 'https:' || /^(localhost|\[|[\d.]+$)|\.(local|internal)$/i.test(url.hostname))
    throw new Error('target_url must be a public https URL');
  const name = String(input.name || url.hostname).slice(0, 80);
  const slug = `${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30)}-${crypto.randomBytes(2).toString('hex')}`;
  const p = await stripe().products.create({
    id: `toll_${slug}`,
    name,
    metadata: { toll_resource: '1', target_url: url.toString(), price_cents: String(cents), requests: '0', earned_cents: '0' },
  });
  return toResource(p);
}

// ---------- wallets (Stripe Customers) ----------
const today = () => new Date().toISOString().slice(0, 10);

function walletState(c: Stripe.Customer) {
  const m = c.metadata;
  return {
    balance_cents: Number(m.balance_cents || 0),
    daily_cap_cents: Number(m.daily_cap_cents || 0),
    max_per_request_cents: Number(m.max_per_request_cents || 0),
    spent_today_cents: m.day === today() ? Number(m.spent_today_cents || 0) : 0, // cap resets each UTC day
    approved: m.approved || '',
    spend_by_source: JSON.parse(m.spend || '{}') as Record<string, number>,
  };
}

async function getWalletCustomer(customerId: string): Promise<Stripe.Customer | null> {
  try {
    const c = await stripe().customers.retrieve(customerId);
    return !c.deleted && c.metadata.toll_wallet ? c : null;
  } catch (e) {
    // Only "no such customer" means "no wallet". A rate limit or network blip must not look like
    // an invalid token, or clients throw away a good wallet.
    if ((e as { code?: string }).code === 'resource_missing') return null;
    throw e;
  }
}

async function meteredPriceId(): Promise<string> {
  if (process.env.STRIPE_PRICE_ID) return process.env.STRIPE_PRICE_ID;
  const { data } = await stripe().prices.list({ lookup_keys: [PRICE_LOOKUP_KEY], limit: 1 });
  if (!data[0]) throw new Error('Metered price not found. Run scripts/setup-stripe.mjs');
  return data[0].id;
}

/** Step 2: a Checkout Session for the top-up. Its id doubles as the claim ticket. */
export async function createTopup(base: string, resourceId: string, returnTo: 'dashboard' | 'agent' = 'dashboard') {
  const s = await stripe().checkout.sessions.create({
    mode: 'payment',
    line_items: [
      {
        quantity: 1,
        price_data: {
          currency: 'usd',
          unit_amount: TOPUP_CENTS,
          product_data: { name: 'Toll wallet top-up', description: 'Prepaid credit your AI agent spends per request. Daily cap $2.00.' },
        },
      },
    ],
    metadata: { toll_topup: '1', resource: resourceId },
    success_url: `${base}/${returnTo}?session={CHECKOUT_SESSION_ID}`,
    cancel_url: `${base}/agent`,
  });
  return { topup_url: s.url!, claim_url: `${base}/claim/${s.id}` };
}

/**
 * Step 4: turn a paid Checkout Session into a wallet. Idempotent: Stripe idempotency keys make
 * webhook retries (and a racing claim) return the same objects instead of duplicates.
 * Returns the wallet's customer id, or null if the session is not paid / not a Toll top-up.
 */
export async function fulfillCheckout(sessionId: string): Promise<string | null> {
  const s = stripe();
  const session = await s.checkout.sessions.retrieve(sessionId, { expand: ['payment_intent'] });
  if (session.payment_status !== 'paid' || !session.metadata?.toll_topup) return null;
  const pi = session.payment_intent as Stripe.PaymentIntent;
  if (pi.metadata.wallet_customer) return pi.metadata.wallet_customer;

  const amount = session.amount_total ?? TOPUP_CENTS;
  const key = (step: string) => ({ idempotencyKey: `toll-${step}-${session.id}` });
  // Each wallet's customer sits on its own test clock so the demo can jump to month end (Step 9).
  const clock = await s.testHelpers.testClocks.create(
    { frozen_time: Math.floor(Date.now() / 1000), name: `toll ${session.id.slice(-8)}` },
    key('clock'),
  );
  const customer = await s.customers.create(
    {
      email: session.customer_details?.email ?? undefined,
      name: session.customer_details?.name ?? undefined,
      test_clock: clock.id,
      metadata: {
        toll_wallet: '1',
        balance_cents: String(amount),
        daily_cap_cents: String(DEFAULT_DAILY_CAP_CENTS),
        max_per_request_cents: String(DEFAULT_MAX_PER_REQUEST_CENTS),
        day: today(),
        spent_today_cents: '0',
        spend: '{}',
        approved: '',
        clock: clock.id,
        checkout_session: session.id,
      },
    },
    key('customer'),
  );
  await s.billing.creditGrants.create(
    {
      customer: customer.id,
      name: 'Toll wallet top-up',
      category: 'paid',
      amount: { type: 'monetary', monetary: { currency: 'usd', value: amount } },
      applicability_config: { scope: { price_type: 'metered' } },
    },
    key('grant'),
  );
  const sub = await s.subscriptions.create(
    { customer: customer.id, items: [{ price: await meteredPriceId() }], collection_method: 'send_invoice', days_until_due: 30 },
    key('sub'),
  );
  await s.customers.update(customer.id, { metadata: { subscription: sub.id } });
  await s.paymentIntents.update(pi.id, { metadata: { wallet_customer: customer.id } });
  return customer.id;
}

export type ChargeResult =
  | { ok: true; resource: Resource; balance_cents: number }
  | { ok: false; reason: 'unknown_resource' }
  | { ok: false; reason: 'payment_required'; resource: Resource }
  | { ok: false; reason: Denial; resource: Resource; customerId: string; balance_cents: number; spent_today_cents: number; daily_cap_cents: number };

/** Step 6/7: gate one paid call. Deducts the ledger first, then reports usage to Stripe. */
export async function charge(customerId: string | null, resourceId: string): Promise<ChargeResult> {
  const resource = await getResource(resourceId);
  if (!resource) return { ok: false, reason: 'unknown_resource' };
  const c = customerId ? await getWalletCustomer(customerId) : null;
  if (!c) return { ok: false, reason: 'payment_required', resource };

  const w = walletState(c);
  const price = resource.price_cents;
  const denial = checkBudget(w, price, resource.id);
  if (denial)
    return { ok: false, reason: denial, resource, customerId: c.id, balance_cents: w.balance_cents, spent_today_cents: w.spent_today_cents, daily_cap_cents: w.daily_cap_cents };

  const s = stripe();
  const balance = w.balance_cents - price;
  w.spend_by_source[resource.id] = (w.spend_by_source[resource.id] || 0) + price;
  await s.customers.update(c.id, {
    metadata: {
      balance_cents: String(balance),
      day: today(),
      spent_today_cents: String(w.spent_today_cents + price),
      spend: JSON.stringify(w.spend_by_source),
      approved: w.approved === resource.id ? '' : w.approved, // a one-off approval is used up only by its own resource
    },
  });
  await Promise.all([
    s.billing.meterEvents.create({ event_name: METER_EVENT, payload: { stripe_customer_id: c.id, value: String(price) } }),
    s.products.update(`toll_${resource.id}`, {
      metadata: { requests: String(resource.requests + 1), earned_cents: String(resource.earned_cents + price) },
    }),
  ]);
  return { ok: true, resource, balance_cents: balance };
}

/** Step 7: the human's one-tap approval for one over-budget call. */
export async function approveOnce(customerId: string, resourceId: string): Promise<boolean> {
  if (!(await getWalletCustomer(customerId))) return false;
  await stripe().customers.update(customerId, { metadata: { approved: resourceId } });
  return true;
}

/** Step 8: everything the buyer dashboard shows. */
export async function walletView(customerId: string) {
  const c = await getWalletCustomer(customerId);
  if (!c) return null;
  const s = stripe();
  const w = walletState(c);
  const [preview, invoices, clock] = await Promise.all([
    s.invoices.createPreview({ customer: c.id, subscription: c.metadata.subscription }).catch(() => null),
    s.invoices.list({ customer: c.id, limit: 5 }).catch(() => null),
    s.testHelpers.testClocks.retrieve(c.metadata.clock).catch(() => null),
  ]);
  return {
    email: c.email,
    balance_cents: w.balance_cents,
    daily_cap_cents: w.daily_cap_cents,
    max_per_request_cents: w.max_per_request_cents,
    spent_today_cents: w.spent_today_cents,
    spend_by_source: w.spend_by_source,
    // "bill so far": metered usage this period, before and after the prepaid credit
    bill_so_far: preview && { subtotal_cents: preview.subtotal, amount_due_cents: preview.amount_due },
    clock: clock && { status: clock.status, frozen_time: clock.frozen_time },
    invoices: (invoices?.data ?? [])
      .filter((i) => i.subtotal > 0)
      .map((i) => ({ id: i.id, status: i.status, subtotal_cents: i.subtotal, amount_due_cents: i.amount_due, url: i.hosted_invoice_url })),
  };
}

/** Step 9: jump the wallet's test clock past period end so Stripe cuts the real invoice. */
export async function advanceClock(customerId: string) {
  const c = await getWalletCustomer(customerId);
  if (!c) return null;
  const s = stripe();
  const sub = await s.subscriptions.retrieve(c.metadata.subscription);
  const periodEnd = sub.items.data[0].current_period_end;
  // +2h: Stripe finalizes a draft invoice about an hour after creating it, and credits apply at finalization.
  const clock = await s.testHelpers.testClocks.advance(c.metadata.clock, { frozen_time: periodEnd + 2 * 3600 });
  return { status: clock.status, frozen_time: clock.frozen_time };
}
