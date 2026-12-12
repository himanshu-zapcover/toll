import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkBudget, toCents } from './rules.ts';

const w = { balance_cents: 500, daily_cap_cents: 200, max_per_request_cents: 300, spent_today_cents: 0, approved: '' };

test('budget rules', () => {
  assert.equal(checkBudget(w, 2, 'a'), null);
  assert.equal(checkBudget(w, 250, 'a'), 'daily_cap_exceeded');
  assert.equal(checkBudget({ ...w, spent_today_cents: 199 }, 2, 'a'), 'daily_cap_exceeded');
  assert.equal(checkBudget(w, 400, 'a'), 'per_request_limit_exceeded');
  assert.equal(checkBudget({ ...w, balance_cents: 1 }, 2, 'a'), 'insufficient_balance');
  assert.equal(checkBudget({ ...w, approved: 'a' }, 250, 'a'), null); // one-off approval
  assert.equal(checkBudget({ ...w, approved: 'b' }, 250, 'a'), 'daily_cap_exceeded');
  assert.equal(checkBudget({ ...w, approved: 'a', balance_cents: 100 }, 250, 'a'), 'insufficient_balance');
});

test('toCents', () => {
  assert.equal(toCents(0.02), 2);
  assert.equal(toCents('$2.50'), 250);
  assert.equal(toCents(-1), null);
  assert.equal(toCents('abc'), null);
});
