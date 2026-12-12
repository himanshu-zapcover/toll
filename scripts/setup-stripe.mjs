// One-off, idempotent Stripe test-mode setup for Toll (TRD "Seed data" + Stripe constants).
// Usage: node scripts/setup-stripe.mjs <BASE_URL>      e.g. https://toll.vercel.app
import fs from 'node:fs';
import Stripe from 'stripe';

const ENV_FILE = '.env.local';
const ACCOUNT = 'acct_1UiBQFSGhcVgG72p';
const METER_EVENT = 'toll_request'; // keep in sync with lib/toll.ts
const PRICE_LOOKUP_KEY = 'toll_request_usd';
const SEED = [
  ['maya-ev-data', "Maya's EV charging market data (Berlin)", 2, '/demo-content/ev-charging-europe.json'],
  ['nordic-grid-stats', 'Nordic grid capacity stats', 2, '/demo-content/nordic-grid.json'],
  ['ev-premium-report', 'EV charging 2027 premium report', 250, '/demo-content/premium-report.json'],
];

const die = (msg) => {
  console.error(msg);
  process.exit(1);
};

if (fs.existsSync(ENV_FILE)) process.loadEnvFile(ENV_FILE);

let base;
try {
  base = new URL(process.argv[2]).origin;
} catch {
  die('Usage: node scripts/setup-stripe.mjs <BASE_URL>   (e.g. https://toll.vercel.app)');
}
const key = process.env.STRIPE_SECRET_KEY;
if (!key?.startsWith('sk_test_')) die('STRIPE_SECRET_KEY must be set and start with sk_test_ (test mode only).');

const stripe = new Stripe(key);
const account = await stripe.accounts.retrieveCurrent();
if (account.id !== ACCOUNT) die(`Refusing to run: key belongs to account ${account.id}, expected ${ACCOUNT}.`);
console.log(`account   ${account.id} (test mode)`);

const missing = (e) => e?.code === 'resource_missing';

// ---- meter ----
let meter;
for await (const m of stripe.billing.meters.list({ status: 'active', limit: 100 })) {
  if (m.event_name === METER_EVENT) {
    meter = m;
    break;
  }
}
meter ??= await stripe.billing.meters.create({
  display_name: 'Toll request (cents)',
  event_name: METER_EVENT,
  default_aggregation: { formula: 'sum' },
  customer_mapping: { type: 'by_id', event_payload_key: 'stripe_customer_id' },
  value_settings: { event_payload_key: 'value' },
});

// ---- metered product + price ----
const apiProduct = await stripe.products.retrieve('toll_api_calls').catch((e) => {
  if (!missing(e)) throw e;
  return stripe.products.create({ id: 'toll_api_calls', name: 'Toll API calls' });
});
let [price] = (await stripe.prices.list({ lookup_keys: [PRICE_LOOKUP_KEY], limit: 1 })).data;
price ??= await stripe.prices.create({
  product: apiProduct.id,
  currency: 'usd',
  unit_amount: 1,
  lookup_key: PRICE_LOOKUP_KEY,
  recurring: { interval: 'month', usage_type: 'metered', meter: meter.id },
});
if (price.recurring?.meter !== meter.id)
  console.warn(`WARNING: price ${price.id} is linked to meter ${price.recurring?.meter}, not ${meter.id}`);

// ---- seed resources ----
const products = [];
for (const [slug, name, cents, path] of SEED) {
  const id = `toll_${slug}`;
  const meta = { target_url: base + path, price_cents: String(cents) };
  let existed = true;
  await stripe.products.retrieve(id).catch((e) => {
    if (!missing(e)) throw e;
    existed = false;
  });
  if (existed) await stripe.products.update(id, { metadata: meta }); // keeps requests / earned_cents
  else await stripe.products.create({ id, name, metadata: { toll_resource: '1', ...meta, requests: '0', earned_cents: '0' } });
  products.push(`${id} (${existed ? 'updated' : 'created'})`);
}

// ---- webhook ----
const hookUrl = `${base}/webhooks/stripe`;
let hook;
for await (const h of stripe.webhookEndpoints.list({ limit: 100 })) {
  if (h.url === hookUrl) {
    hook = h;
    break;
  }
}
let hookNote;
if (hook) {
  hookNote = 'already exists; its signing secret cannot be re-read (find it in the Stripe dashboard)';
} else {
  hook = await stripe.webhookEndpoints.create({ url: hookUrl, enabled_events: ['checkout.session.completed'] });
  const line = `STRIPE_WEBHOOK_SECRET=${hook.secret}`;
  const env = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, 'utf8') : '';
  const next = /^STRIPE_WEBHOOK_SECRET=.*$/m.test(env)
    ? env.replace(/^STRIPE_WEBHOOK_SECRET=.*$/m, () => line)
    : env + (env && !env.endsWith('\n') ? '\n' : '') + line + '\n';
  fs.writeFileSync(ENV_FILE, next, { mode: 0o600 });
  hookNote = 'webhook secret written to .env.local';
}

console.log(`meter     ${meter.id} (${METER_EVENT})`);
console.log(`price     ${price.id} (${PRICE_LOOKUP_KEY}) on product ${apiProduct.id}`);
for (const p of products) console.log(`resource  ${p}`);
console.log(`webhook   ${hook.id} -> ${hookUrl}`);
console.log(`          ${hookNote}`);
