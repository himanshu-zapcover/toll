import { bearer, walletView } from '@/lib/toll';
import { fail, json } from '../../_http';

export async function GET(req: Request) {
  try {
    const customerId = bearer(req);
    const view = customerId && (await walletView(customerId));
    return view ? json(view) : json({ error: 'invalid_token' }, 401);
  } catch (e) {
    return fail(e);
  }
}
