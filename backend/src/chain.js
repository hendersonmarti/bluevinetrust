import { config } from './config.js';

const getJson = async (url, init) => {
  const r = await fetch(url, { ...init, signal: AbortSignal.timeout(12000) });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Blockchain service returned ${r.status}`);
  return r.json();
};
export function formatUnits(value, decimals) {
  const s = BigInt(value).toString().padStart(decimals + 1, '0');
  const frac = decimals ? s.slice(-decimals).replace(/0+$/, '') : '';
  return s.slice(0, s.length - decimals) + (frac ? `.${frac}` : '');
}
/** Networks without a configured lookup are still accepted, but staff must check them by hand. */
export const canVerify = (m) => m.kind === 'crypto' && Boolean(m.address) && (m.network === 'bitcoin' || Boolean(config.rpcUrls[m.network]));
export function validHash(network, h) {
  if (network === 'bitcoin' || network === 'tron') return /^[0-9a-f]{64}$/i.test(h);
  if (network === 'ethereum' || network === 'bsc') return /^0x[0-9a-f]{64}$/i.test(h);
  return /^[\w-]{10,200}$/.test(h);
}

async function bitcoin(m, hash) {
  const tx = await getJson(`${config.btcApiUrl}/tx/${hash}`);
  if (!tx) return { found: false };
  const sats = tx.vout.filter((o) => o.scriptpubkey_address === m.address).reduce((n, o) => n + BigInt(o.value), 0n);
  const confirmations = tx.status.confirmed ? (await getJson(`${config.btcApiUrl}/blocks/tip/height`)) - tx.status.block_height + 1 : 0;
  return { found: true, received: formatUnits(sats, 8), paid: sats > 0n, confirmations, required: 2, time: tx.status.block_time ?? null };
}

const TRANSFER = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
async function evm(m, hash) {
  const rpc = async (method, params) => {
    const r = await getJson(config.rpcUrls[m.network], { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) });
    if (r?.error) throw new Error(r.error.message);
    return r?.result ?? null;
  };
  const receipt = await rpc('eth_getTransactionReceipt', [hash]);
  if (!receipt) return { found: false };
  const [tx, tip, block] = await Promise.all([rpc('eth_getTransactionByHash', [hash]), rpc('eth_blockNumber', []), rpc('eth_getBlockByNumber', [receipt.blockNumber, false])]);
  const to = m.address.toLowerCase();
  let value = 0n;
  if (receipt.status === '0x1') {
    if (m.token_contract) {
      for (const l of receipt.logs) {
        const isOurs = l.address.toLowerCase() === m.token_contract.toLowerCase() && l.topics[0] === TRANSFER && l.topics.length === 3 && `0x${l.topics[2].slice(26)}`.toLowerCase() === to;
        if (isOurs) value += BigInt(l.data);
      }
    } else if (tx.to?.toLowerCase() === to) value = BigInt(tx.value);
  }
  return { found: true, received: formatUnits(value, m.token_decimals ?? 18), paid: value > 0n, confirmations: Number(BigInt(tip) - BigInt(receipt.blockNumber)) + 1, required: 12, time: Number(BigInt(block.timestamp)) };
}

/** Look the payment up on-chain: did this transaction really pay our address, and is it final? */
export async function verifyDeposit(deposit) {
  const m = deposit.method_snapshot;
  const r = await (m.network === 'bitcoin' ? bitcoin : evm)(m, deposit.tx_hash);
  const warnings = [];
  if (!r.found) warnings.push('Transaction not found on the network.');
  else {
    if (!r.paid) warnings.push('This transaction did not pay the platform address.');
    if (r.confirmations < r.required) warnings.push(`Only ${r.confirmations} of ${r.required} required confirmations.`);
    if (r.time && r.time * 1000 < new Date(deposit.created_at).getTime() - 600e3) warnings.push('The payment was made before this deposit was requested. It may belong to someone else.');
    if (deposit.pay_amount && Number(r.received) < Number(deposit.pay_amount) * 0.99) warnings.push(`Received ${r.received} ${m.currency}, less than the ${deposit.pay_amount} expected.`);
  }
  return { ...r, currency: m.currency, confirmed: Boolean(r.paid && r.confirmations >= r.required), warnings, checked_at: new Date().toISOString() };
}
