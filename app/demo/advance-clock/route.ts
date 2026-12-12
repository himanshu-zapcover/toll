import { advanceClock, bearer } from '@/lib/toll';
import { fail, json } from '../../_http';

export async function POST(req: Request) {
  try {
    const customerId = bearer(req);
    const clock = customerId && (await advanceClock(customerId));
    return clock ? json(clock) : json({ error: 'invalid_token' }, 401);
  } catch (e) {
    return fail(e);
  }
}
