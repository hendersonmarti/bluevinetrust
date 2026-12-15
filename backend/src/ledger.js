import { one } from './db.js';
import { fail, reference } from './http.js';

// Every balance change is a movement from one account to another.
const MOVES = {
  deposit: ['platform_cash', 'available'],
  deposit_reversal: ['available', 'platform_cash'],
  investment: ['available', 'invested'],
  investment_refund: ['invested', 'available'],
  principal_return: ['invested', 'available'],
  return: ['platform_returns', 'available'],
  // Newer plans keep returns in the investment until it ends, then release them.
  return_held: ['platform_returns', 'invested'],
  earnings_release: ['invested', 'available'],
  loss: ['invested', 'platform_returns'],
  withdrawal_request: ['available', 'withdrawal_hold'],
  withdrawal_release: ['withdrawal_hold', 'available'],
  withdrawal_paid: ['withdrawal_hold', 'platform_cash'],
};
export const LEDGER_KINDS = Object.keys(MOVES);

/**
 * Post a movement inside the caller's transaction. `key` makes it idempotent:
 * the same event can never be posted twice. The user row lock serialises
 * concurrent movements for one customer so balance checks cannot race.
 */
export async function post(c, { userId, kind, amount, key, description, sourceReference = null, investmentId = null, actorId = null }) {
  const [from, to] = MOVES[kind];
  if (!Number.isSafeInteger(amount) || amount <= 0) throw new Error(`Invalid ledger amount ${amount}`);
  // NO KEY: rows just inserted for this user already hold a key-share lock on it, and a full lock here would deadlock two requests.
  await c.query('SELECT id FROM users WHERE id = $1 FOR NO KEY UPDATE', [userId]);
  if (!from.startsWith('platform')) {
    const b = await balances(c, userId);
    if (b[from] < amount) fail(409, from === 'available' ? 'The available balance is not enough for this.' : 'Insufficient funds for this operation.');
  }
  const tx = await one(c,
    `INSERT INTO ledger_transactions (reference, idempotency_key, user_id, kind, amount_cents, description, source_reference, investment_id, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (idempotency_key) DO NOTHING RETURNING *`,
    [reference('TXN'), key, userId, kind, amount, description, sourceReference, investmentId, actorId]);
  if (!tx) fail(409, 'This transaction has already been recorded.');
  for (const [account, value] of [[from, -amount], [to, amount]]) {
    await c.query('INSERT INTO ledger_entries (transaction_id, account, user_id, amount_cents) VALUES ($1,$2,$3,$4)',
      [tx.id, account, account.startsWith('platform') ? null : userId, value]);
  }
  return tx;
}

export async function balances(c, userId) {
  const b = await one(c,
    `SELECT coalesce(sum(amount_cents) FILTER (WHERE account='available'),0)::bigint AS available,
            coalesce(sum(amount_cents) FILTER (WHERE account='invested'),0)::bigint AS invested,
            coalesce(sum(amount_cents) FILTER (WHERE account='withdrawal_hold'),0)::bigint AS withdrawal_hold
     FROM ledger_entries WHERE user_id = $1`, [userId]);
  return { ...b, total: b.available + b.invested + b.withdrawal_hold };
}
