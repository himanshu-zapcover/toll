// Discovery file: tells AI agents which sources are paid and where the paid entrance is.
import { connection } from 'next/server';
import { baseUrl, listResources } from '@/lib/toll';
import { usd } from '@/lib/rules';

export async function GET(req: Request) {
  await connection();
  const base = baseUrl(req);
  const sources = await listResources().catch(() => []);
  const text = [
    '# Toll',
    '',
    '> Paid sources for AI agents. Each link returns HTTP 402 with a price and a Stripe Checkout top-up link until your wallet token is sent as `Authorization: Bearer <token>`.',
    '',
    '## Paid sources',
    ...sources.map((r) => `- [${r.name}](${base}/r/${r.id}): ${usd(r.price_cents)} per request`),
    '',
    '## Connect',
    `- [MCP connector](${base}/mcp): tools toll_list_sources, toll_fetch, toll_claim, toll_wallet`,
    '',
  ].join('\n');
  return new Response(text, { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
