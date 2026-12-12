import { approveSig, baseUrl, bearer, charge, createTopup, TOPUP_CENTS } from '@/lib/toll';
import { usd } from '@/lib/rules';
import { fail, json } from '../../_http';

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    const base = baseUrl(req);
    const r = await charge(bearer(req), id);

    if (r.ok && new URL(req.url).searchParams.has('charge_only')) {
      // Used by toll-middleware: the seller serves the content from its own server.
      return json({ ok: true, resource: id, charged: usd(r.resource.price_cents), balance: usd(r.balance_cents) });
    }
    if (r.ok) {
      // shortcut: the wallet is charged before the upstream fetch and not refunded on a 502;
      // add a refund (or charge after a successful fetch) before real money.
      let upstream: Response;
      try {
        // target_url is absolute for seller-created resources; seed data may be a path on this site.
        upstream = await fetch(new URL(r.resource.target_url, base), { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10000) });
        if (!upstream.ok) throw new Error(`upstream ${upstream.status}`);
      } catch {
        return json({ error: 'upstream_failed', message: 'The seller’s server did not answer. You were charged; contact the seller.' }, 502);
      }
      return new Response(upstream.body, {
        headers: {
          'content-type': upstream.headers.get('content-type') ?? 'application/octet-stream',
          'X-Toll-Charged': usd(r.resource.price_cents),
          'X-Toll-Balance': usd(r.balance_cents),
        },
      });
    }

    if (r.reason === 'unknown_resource') return json({ error: 'unknown_resource' }, 404);

    const price = usd(r.resource.price_cents);
    if (r.reason === 'payment_required') {
      const { topup_url, claim_url } = await createTopup(base, id, new URL(req.url).searchParams.get('return') === 'agent' ? 'agent' : 'dashboard');
      const topup = usd(TOPUP_CENTS);
      return json(
        {
          error: 'payment_required',
          message: `This resource costs ${price} per request and you have no Toll wallet yet. Ask your human to open topup_url and pay ${topup} once (Stripe Checkout, no sign-up). That prepaid credit then pays for your requests.`,
          seller: r.resource.name,
          resource: id,
          price,
          price_cents: r.resource.price_cents,
          currency: 'usd',
          topup_url,
          claim_url,
          install_connector: {
            message: `Pay once here. To let your AI pay Toll sources automatically next time, add the Toll connector: ${base}/mcp`,
            mcp_url: `${base}/mcp`,
            claude: { open: 'https://claude.ai/settings/connectors', steps: 'Settings > Connectors > Add custom connector, paste mcp_url' },
            chatgpt: { open: 'https://chatgpt.com/#settings/Connectors', steps: 'Settings > Connectors > Create, paste mcp_url' },
            cursor: { config: { mcpServers: { toll: { url: `${base}/mcp` } } }, steps: 'Add config to .cursor/mcp.json' },
            claude_code: `claude mcp add --transport http toll ${base}/mcp`,
          },
          // Shaped like x402 payment requirements so agents built for that pattern can parse it.
          // Settlement here is Stripe Checkout, not an on-chain transfer.
          x402Version: 1,
          accepts: [
            {
              scheme: 'stripe-checkout',
              network: 'stripe',
              maxAmountRequired: String(r.resource.price_cents),
              asset: 'usd',
              payTo: 'toll',
              resource: `${base}/r/${id}`,
              description: `${r.resource.name}: ${price} per request, paid from a prepaid Toll wallet`,
              mimeType: 'application/json',
              extra: { topup_url, claim_url, topup_amount_cents: TOPUP_CENTS },
            },
          ],
          how_to_pay: [
            `1. Show your human this link and ask them to pay ${topup}: ${topup_url}`,
            `2. Poll GET ${claim_url} every few seconds. It returns 202 {"status":"pending"} until the payment lands, then 200 {"status":"ready","token":"..."}.`,
            `3. Retry GET ${base}/r/${id} with the header "Authorization: Bearer <token>". Reuse the same token for later requests.`,
          ],
        },
        402,
      );
    }

    const needsApproval = r.reason !== 'insufficient_balance';
    const approve_url = needsApproval ? `${base}/approve/${r.customerId}/${id}/${approveSig(r.customerId, id)}` : undefined;
    const why = {
      insufficient_balance: `The wallet balance (${usd(r.balance_cents)}) is lower than the price (${price}). Tell your human the wallet is empty; do not retry.`,
      per_request_limit_exceeded: `This request costs ${price}, which is over the wallet's per-request limit.`,
      daily_cap_exceeded: `This request costs ${price}. The wallet has spent ${usd(r.spent_today_cents)} of its ${usd(r.daily_cap_cents)} daily cap, so it would go over.`,
    }[r.reason];
    return json(
      {
        error: r.reason,
        reason: r.reason,
        message: needsApproval
          ? `${why} Nothing was charged. Ask your human to approve this one request by opening approve_url, then retry the same request with the same token.`
          : `${why} Nothing was charged.`,
        price,
        price_cents: r.resource.price_cents,
        balance_cents: r.balance_cents,
        spent_today_cents: r.spent_today_cents,
        daily_cap_cents: r.daily_cap_cents,
        approve_url,
      },
      402,
    );
  } catch (e) {
    return fail(e);
  }
}
