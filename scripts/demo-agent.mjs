// Scripted "research agent" for the live Toll demo. Zero dependencies (Node 24).
// Usage: node scripts/demo-agent.mjs [BASE_URL]      (default http://localhost:3000)
// Set TOLL_TOKEN to reuse an existing wallet and skip the top-up (venue Wi-Fi fallback).
import readline from 'node:readline/promises';
import { spawn } from 'node:child_process';

const BASE = (process.argv[2] || 'http://localhost:3000').replace(/\/+$/, '');
const c = (code) => (s) => `\x1b[${code}m${s}\x1b[0m`;
const dim = c(2), bold = c(1), red = c(31), green = c(32), yellow = c(33), cyan = c(36);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const agent = async (s) => (console.log(`🤖 ${s}`), sleep(700));
const raj = async (s) => (console.log(`\n💬 ${bold(yellow(`Raj, ${s}`))}`), sleep(700));
const link = (label, url) => console.log(`   ${label} ${cyan(url)}`);

async function call(path, token) {
  const res = await fetch(BASE + path, { headers: token ? { authorization: `Bearer ${token}` } : {} }).catch((e) => {
    console.error(red(`\n✖ Cannot reach ${BASE}${path}: ${e.cause?.message ?? e.message}`));
    process.exit(1);
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { res, text, json };
}
function fail(what, { res, text }) {
  console.error(red(`\n✖ ${what}: unexpected HTTP ${res.status}`));
  console.error(text.slice(0, 2000));
  process.exit(1);
}

let spentCents = 0;
const paidFor = [];
/** One paid call that is expected to succeed. */
async function buy(id, token) {
  await agent(`GET /r/${id}  ${dim('(Authorization: Bearer …)')}`);
  const r = await call(`/r/${id}`, token);
  if (r.res.status !== 200) fail(`GET /r/${id}`, r);
  reportPaid(id, r);
}
function reportPaid(id, { res, text }) {
  const charged = res.headers.get('x-toll-charged') ?? '?';
  spentCents += Math.round(parseFloat(charged.replace('$', '')) * 100) || 0;
  paidFor.push(id);
  console.log(`   ${green('200 OK')}  charged ${bold(charged)}  wallet balance ${bold(res.headers.get('x-toll-balance') ?? '?')}`);
  console.log(`   ${dim(text.replace(/\s+/g, ' ').slice(0, 110) + '…')}`);
}

console.log(bold('\n🤖 Task: Research: the EV charging market in Europe\n'));
await sleep(700);

let token = process.env.TOLL_TOKEN;
if (token) {
  await agent(`Using the existing wallet from TOLL_TOKEN (${token.slice(0, 12)}…)`);
} else {
  // ---- step 2: hit the paywall ----
  await agent('Found a paid source. GET /r/maya-ev-data  ' + dim('(no token)'));
  const first = await call('/r/maya-ev-data');
  if (first.res.status !== 402 || !first.json?.topup_url || !first.json?.claim_url) fail('GET /r/maya-ev-data', first);
  const p = first.json;
  console.log(`   ${red('402 Payment Required')}`);
  console.log(`   message: ${p.message}`);
  console.log(`   price:   ${bold(p.price)} per request`);
  link('topup_url:', p.topup_url);
  await raj('2 paid sources need about $0.30. Add $5 with a $2/day cap?');
  console.log(p.topup_url);
  if (process.platform === 'darwin') spawn('open', [p.topup_url], { stdio: 'ignore' }).on('error', () => {});

  // ---- step 3: wait for the wallet ----
  console.log('');
  await agent('Waiting for the payment…');
  const started = Date.now();
  for (;;) {
    const waited = Date.now() - started;
    if (waited > 5 * 60_000) {
      console.error(red('\n✖ Gave up after 5 minutes waiting for the top-up.'));
      process.exit(1);
    }
    // after 20s stop relying on the webhook and let /claim fulfil the session itself
    const r = await fetch(p.claim_url + (waited > 20_000 ? '?force=1' : ''))
      .then((x) => x.json())
      .catch(() => null);
    if (r?.status === 'ready') {
      token = r.token;
      console.log('');
      await agent(green(`wallet funded, token received (${token.slice(0, 12)}…)`));
      console.log(`Dashboard: ${r.dashboard_url}`);
      break;
    }
    process.stdout.write(dim('.'));
    await sleep(2000);
  }
}

// ---- step 4: pay per request, silently ----
console.log('');
await buy('maya-ev-data', token);
await buy('nordic-grid-stats', token);
await agent('Need one more look at the first source: paying silently from the same wallet.');
await buy('maya-ev-data', token);

// ---- step 5: the expensive one breaks the daily cap ----
console.log('');
const premium = '/r/ev-premium-report';
await agent(`One premium source left. GET ${premium}`);
let r = await call(premium, token);
if (r.res.status === 200) reportPaid('ev-premium-report', r);
else if (r.res.status !== 402) fail(`GET ${premium}`, r);
else {
  console.log(`   ${red('402')}  reason: ${bold(r.json?.reason)}`);
  console.log(`   message: ${r.json?.message}`);
  if (r.json?.approve_url) {
    await raj('Allow $2.50 for this report? Open the approve link, then press Enter (or type n to skip)');
    console.log(r.json.approve_url);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question('> ');
    rl.close();
    if (answer.trim().toLowerCase().startsWith('n')) await agent('Skipping the premium report.');
    else {
      await agent(`Retrying GET ${premium}`);
      r = await call(premium, token);
      if (r.res.status === 200) reportPaid('ev-premium-report', r);
      else if (r.res.status === 402) console.log(`   ${red('402')}  still blocked: ${r.json?.reason}. Skipping.`);
      else fail(`GET ${premium}`, r);
    }
  } else await agent('No approval link for this one. Skipping the premium report.');
}

// ---- step 6: report ----
console.log(bold('\n📄 Report: the EV charging market in Europe'));
console.log('   1. Europe has about 1.1M public charge points, growing ~27% a year; NL, DE and FR lead.');
console.log('   2. The Nordic grid has spare peak capacity, so fast-charging hubs can scale there first.');
console.log(
  paidFor.includes('ev-premium-report')
    ? '   3. 2027 outlook: 1.4M points; fast charging takes most revenue; grid connections are the bottleneck.'
    : '   3. 2027 outlook: not purchased (over the daily cap, not approved).',
);
console.log(`\n🤖 ${paidFor.length} paid requests, total spent ${bold(`$${(spentCents / 100).toFixed(2)}`)}\n`);
