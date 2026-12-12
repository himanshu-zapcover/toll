// Pure budget rules (Step 6/7). No I/O so it can be unit-tested.
export type WalletState = {
  balance_cents: number;
  daily_cap_cents: number;
  max_per_request_cents: number;
  spent_today_cents: number;
  approved: string; // resource id with a one-off human approval, or ''
};

export type Denial = 'insufficient_balance' | 'per_request_limit_exceeded' | 'daily_cap_exceeded';

/** Returns null when the call may proceed, otherwise why it is blocked. */
export function checkBudget(w: WalletState, priceCents: number, resourceId: string): Denial | null {
  if (w.balance_cents < priceCents) return 'insufficient_balance'; // approval never overrides an empty wallet
  if (w.approved === resourceId) return null;
  if (priceCents > w.max_per_request_cents) return 'per_request_limit_exceeded';
  if (w.spent_today_cents + priceCents > w.daily_cap_cents) return 'daily_cap_exceeded';
  return null;
}

/** "$0.02" style input or a number of dollars -> integer cents, or null if invalid. */
export function toCents(price: unknown): number | null {
  const n = typeof price === 'string' ? Number(price.replace(/^\$/, '')) : price;
  if (typeof n !== 'number' || !Number.isFinite(n) || n <= 0 || n > 100) return null;
  return Math.round(n * 100);
}

export const usd = (cents: number) => `$${(cents / 100).toFixed(2)}`;
