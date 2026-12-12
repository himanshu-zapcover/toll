// Remote MCP server for Toll: stateless JSON-RPC 2.0 over Streamable HTTP (JSON responses only, no SSE, no sessions).
import { approveSig, baseUrl, charge, createTopup, fulfillCheckout, listResources, TOPUP_CENTS, verifyToken, walletToken, walletView } from '@/lib/toll';
import { usd } from '@/lib/rules';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'content-type, authorization, mcp-protocol-version, mcp-session-id',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const INSTRUCTIONS =
  'Toll lets you read paid web sources: toll_list_sources shows them and toll_fetch pays per request from a prepaid wallet with a human-set budget. ' +
  'If a tool result says payment is required, show the human the Checkout link, then call toll_claim with the session_id, then retry toll_fetch with the returned wallet_token.';

const walletArg = { wallet_token: { type: 'string', description: 'Wallet token from toll_claim. Not needed if sent as an Authorization: Bearer header.' } };
const TOOLS = [
  { name: 'toll_list_sources', description: 'List the paid web sources available through Toll, with the price per request.', inputSchema: { type: 'object', properties: {} } },
  {
    name: 'toll_fetch',
    description: 'Fetch a paid source and pay for it from the Toll wallet. Without a wallet it returns a Stripe Checkout link for the human.',
    inputSchema: {
      type: 'object',
      properties: { resource: { type: 'string', description: 'Resource id such as "maya-ev-data", or its paid URL ending in /r/<id>.' }, ...walletArg },
      required: ['resource'],
    },
  },
  {
    name: 'toll_claim',
    description: 'After the human has paid at the Checkout link, exchange the session_id for a wallet_token.',
    inputSchema: { type: 'object', properties: { session_id: { type: 'string', description: 'Checkout session id from toll_fetch (cs_test_...).' } }, required: ['session_id'] },
  },
  { name: 'toll_wallet', description: 'Show the wallet: balance, spend today against the daily cap, spend by source and the bill so far.', inputSchema: { type: 'object', properties: { ...walletArg } } },
];

type Args = Record<string, unknown>;
type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean };
const say = (text: string, fields?: object, isError = false): ToolResult => ({
  content: [{ type: 'text', text: fields ? `${text}\n${JSON.stringify(fields)}` : text }],
  ...(isError && { isError }),
});

async function callTool(req: Request, name: unknown, args: Args): Promise<ToolResult> {
  const base = baseUrl(req);
  const header = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '');
  const customerId = verifyToken(header || (typeof args.wallet_token === 'string' ? args.wallet_token : null));

  if (name === 'toll_list_sources') {
    const sources = (await listResources()).map((r) => ({ id: r.id, name: r.name, price: usd(r.price_cents), paid_url: `${base}/r/${r.id}` }));
    return say(`${sources.length} paid sources. Call toll_fetch with an id to read one.`, sources);
  }

  if (name === 'toll_fetch') {
    const id = String(args.resource ?? '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '').replace(/^.*\/r\//, '');
    const r = await charge(customerId, id);
    if (r.ok) {
      const head = `Paid ${usd(r.resource.price_cents)} to "${r.resource.name}". Wallet balance ${usd(r.balance_cents)}.`;
      try {
        // shortcut: charged before the upstream fetch and not refunded on failure (same as /r/[id]).
        const up = await fetch(new URL(r.resource.target_url, base), { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) });
        if (!up.ok) throw new Error(`upstream ${up.status}`);
        return say(`${head}\n\n${(await up.text()).slice(0, 20000)}`);
      } catch {
        return say(`${head} But the seller's server did not answer, so there is no content. Tell the human to contact the seller.`, undefined, true);
      }
    }
    if (r.reason === 'unknown_resource') return say(`Unknown resource "${id}". Call toll_list_sources to see the valid ids.`, undefined, true);

    const price = usd(r.resource.price_cents);
    if (r.reason === 'payment_required') {
      const { topup_url, claim_url } = await createTopup(base, id);
      const session_id = claim_url.split('/').pop();
      const topup = usd(TOPUP_CENTS);
      return say(
        `Payment required. "${r.resource.name}" costs ${price} per request and there is no Toll wallet yet. ` +
          `1. Show the human this link and ask them to pay ${topup} once (Stripe Checkout, test card 4242 4242 4242 4242, no sign-up): ${topup_url} ` +
          `2. When they say they have paid, call toll_claim with session_id "${session_id}". ` +
          `3. Retry toll_fetch with resource "${id}" and the wallet_token that toll_claim returns.`,
        { error: 'payment_required', resource: id, price, topup_url, session_id },
      );
    }
    if (r.reason === 'insufficient_balance')
      return say(`The wallet balance (${usd(r.balance_cents)}) is lower than the price (${price}). Nothing was charged. Tell the human the wallet is empty; do not retry.`, {
        error: r.reason,
        price,
        balance: usd(r.balance_cents),
      });
    const approve_url = `${base}/approve/${r.customerId}/${id}/${approveSig(r.customerId, id)}`;
    const why = r.reason === 'daily_cap_exceeded' ? 'it would go over the daily cap' : "it is over the wallet's per-request limit";
    return say(
      `Blocked by the budget: this request costs ${price} and ${why} (spent today ${usd(r.spent_today_cents)} of ${usd(r.daily_cap_cents)}). Nothing was charged. ` +
        `Ask your human to open approve_url to allow this one call, then retry: ${approve_url}`,
      { error: r.reason, reason: r.reason, price, spent_today: usd(r.spent_today_cents), daily_cap: usd(r.daily_cap_cents), approve_url },
    );
  }

  if (name === 'toll_claim') {
    let claimed: string | null;
    try {
      claimed = await fulfillCheckout(String(args.session_id ?? ''));
    } catch {
      return say('Unknown session. Use the session_id that toll_fetch returned.', undefined, true);
    }
    if (!claimed) return say('Payment not completed yet. Ask the human to finish Checkout, then call toll_claim again.', { status: 'pending' });
    const wallet_token = walletToken(claimed);
    return say('Wallet ready. Pass wallet_token on later toll_fetch and toll_wallet calls. The human can watch spend at dashboard_url.', {
      status: 'ready',
      wallet_token,
      dashboard_url: `${base}/dashboard#token=${wallet_token}`,
    });
  }

  if (name === 'toll_wallet') {
    const w = customerId ? await walletView(customerId) : null;
    if (!w) return say('No valid wallet token. Call toll_fetch on a source to get a Checkout link, have the human pay, then call toll_claim to get a wallet_token.');
    return say(
      `Balance ${usd(w.balance_cents)}. Spent today ${usd(w.spent_today_cents)} of the ${usd(w.daily_cap_cents)} daily cap. Per-request limit ${usd(w.max_per_request_cents)}.` +
        (w.bill_so_far ? ` Bill so far ${usd(w.bill_so_far.subtotal_cents)}, amount due after prepaid credit ${usd(w.bill_so_far.amount_due_cents)}.` : ''),
      {
        balance: usd(w.balance_cents),
        spent_today: usd(w.spent_today_cents),
        daily_cap: usd(w.daily_cap_cents),
        per_request_limit: usd(w.max_per_request_cents),
        spend_by_source: Object.fromEntries(Object.entries(w.spend_by_source).map(([k, v]) => [k, usd(v)])),
        bill_so_far: w.bill_so_far && { subtotal: usd(w.bill_so_far.subtotal_cents), amount_due: usd(w.bill_so_far.amount_due_cents) },
      },
    );
  }

  return say(`Unknown tool "${String(name)}".`, undefined, true);
}

type Rpc = { jsonrpc?: string; id?: unknown; method?: unknown; params?: Record<string, unknown> };
const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/** Returns the JSON-RPC response, or null for a notification. */
async function handle(req: Request, m: Rpc) {
  if (!m || typeof m !== 'object' || typeof m.method !== 'string') return rpcError((m as Rpc)?.id, -32600, 'Invalid Request');
  const note = m.id === undefined || m.id === null;
  try {
    let result: unknown;
    if (m.method === 'initialize') {
      const asked = m.params?.protocolVersion;
      result = {
        protocolVersion: VERSIONS.includes(asked as string) ? asked : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'toll', version: '0.1.0' },
        instructions: INSTRUCTIONS,
      };
    } else if (m.method === 'ping') result = {};
    else if (m.method === 'tools/list') result = { tools: TOOLS };
    else if (m.method === 'tools/call') result = await callTool(req, m.params?.name, (m.params?.arguments as Args) ?? {});
    else return note ? null : rpcError(m.id, -32601, `Method not found: ${m.method}`);
    return note ? null : { jsonrpc: '2.0', id: m.id, result };
  } catch (e) {
    return note ? null : rpcError(m.id, -32603, e instanceof Error ? e.message : 'internal error');
  }
}

const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return reply(rpcError(null, -32700, 'Parse error'), 400);
  }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => handle(req, m)))).filter(Boolean);
    return out.length ? reply(out) : new Response(null, { status: 202, headers: CORS });
  }
  const out = await handle(req, body as Rpc);
  return out ? reply(out) : new Response(null, { status: 202, headers: CORS });
}

export const GET = () => new Response(null, { status: 405, headers: { ...CORS, Allow: 'POST' } });
export const OPTIONS = () => new Response(null, { status: 204, headers: CORS });
