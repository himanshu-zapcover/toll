import { approveOnce, approveSigOk } from '@/lib/toll';
import { fail } from '../../../../_http';

const page = (text: string, status: number) =>
  new Response(
    `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Toll</title><body style="font:20px system-ui;margin:20vh auto;max-width:24em;text-align:center">${text}</body>`,
    { status, headers: { 'content-type': 'text/html; charset=utf-8' } },
  );

export async function GET(_req: Request, { params }: { params: Promise<{ customer: string; resource: string; sig: string }> }) {
  const { customer, resource, sig } = await params;
  try {
    if (!approveSigOk(customer, resource, sig) || !(await approveOnce(customer, resource)))
      return page('This approval link is not valid.', 403);
    return page('Approved. Your agent can retry.', 200);
  } catch (e) {
    return fail(e);
  }
}
