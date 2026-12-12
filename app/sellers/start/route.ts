// Seller sign-up: a seller account is a Stripe Customer tagged toll_seller.
// shortcut: email alone signs you in (no verification) and payouts are not wired,
// replace with Stripe Connect Express onboarding once Connect is enabled on the account.
import { stripe, walletToken } from '@/lib/toll';
import { fail, json } from '../../_http';

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const email = String(body?.email ?? '').trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 200) return json({ error: 'Enter a valid email' }, 400);
  try {
    const { data } = await stripe().customers.list({ email, limit: 20 });
    const seller = data.find((c) => c.metadata.toll_seller) ??
      (await stripe().customers.create({ email, name: `Toll seller ${email}`, metadata: { toll_seller: '1' } }));
    return json({ token: walletToken(seller.id), email });
  } catch (e) {
    return fail(e);
  }
}
