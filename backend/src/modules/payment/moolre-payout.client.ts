import axios from 'axios';
import { HttpsProxyAgent } from 'https-proxy-agent';
import { moolreBaseUrl, moolreMode } from './moolre.client';

// Money going OUT of the platform's Moolre wallet. Needs the private key, which must never reach the
// browser or the logs: only short provider codes are kept, never request or error objects.
export type PayoutConfig = { user: string; key: string; account: string };
export type PayoutMode = 'sandbox' | 'live';

export const payoutMode = (): PayoutMode => moolreMode();

export function payoutConfig(): PayoutConfig | null {
  const user = process.env.MOOLRE_USER?.trim();
  const key = process.env.MOOLRE_PRIVATE_KEY?.trim();
  const account = process.env.MOOLRE_ACCOUNT?.trim();
  return user && key && account ? { user, key, account } : null;
}

/** Live payouts stay off until a Super Admin switches them on. */
export const payoutsAllowed = (liveEnabled: boolean) => Boolean(payoutConfig()) && (payoutMode() !== 'live' || liveEnabled);

/** Share of a withdrawal set aside for Moolre's transfer fee until the real fee is known. */
export function payoutFeePercent(): number {
  const raw = process.env.MOOLRE_PAYOUT_FEE_PERCENT?.trim();
  const value = raw ? Number(raw) : 1;
  return Number.isFinite(value) && value >= 0 && value <= 20 ? value : 1;
}

type Reply = { status: number; code: string; message: string; data?: any };

async function call(config: PayoutConfig, path: string, body: object, options: { idempotencyKey?: string; proxy?: boolean; mode?: PayoutMode } = {}): Promise<Reply> {
  const proxyUrl = options.proxy ? process.env.PAYOUT_PROXY_URL?.trim() : undefined;
  let response;
  try {
    response = await axios.post(moolreBaseUrl(options.mode) + path, body, {
      headers: { 'Content-Type': 'application/json', 'X-API-USER': config.user, 'X-API-KEY': config.key, ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {}) },
      timeout: 25000,
      validateStatus: () => true,
      proxy: false, // the tunnel below is used instead, so TLS stays end to end with Moolre
      ...(proxyUrl ? { httpsAgent: new HttpsProxyAgent(proxyUrl) as any } : {}),
    });
  } catch {
    // The original error carries the key and proxy password in its config: never pass it on.
    throw Object.assign(new Error('No reply from Moolre. Try again shortly.'), { statusCode: 502 });
  }
  const json = response.data && typeof response.data === 'object' ? response.data : { status: 0, code: `HTTP${response.status}`, message: 'Non-JSON response' };
  return { ...json, status: Number(json.status), code: String(json.code || '').slice(0, 30) };
}

// Moolre refused before sending anything. Only trusted for the FIRST send of a reference.
const REFUSED_CODES = new Set(['TK01', 'AIN01', 'AIN02', 'AIN04', 'AIN05', 'AIN06', 'AIN12', 'APY21']);

export type PayoutResult = { outcome: 'paid' | 'failed' | 'refused' | 'pending'; code: string; transactionId: string | null; fee: number | null };

const feeOf = (data: any): number | null => {
  if (data?.fee === undefined || data.fee === null || data.fee === '') return null;
  const fee = Number(data.fee);
  return Number.isFinite(fee) && fee >= 0 ? Math.round(fee * 100) / 100 : null;
};
const txOf = (data: any): number | null =>
  data?.txstatus === undefined || data.txstatus === null || data.txstatus === '' ? null : Number(data.txstatus);
const matches = (data: any, reference: string) => Boolean(data?.externalref) && String(data.externalref).toLowerCase() === reference.toLowerCase();

export function interpretPayout(reply: Reply, reference: string): PayoutResult {
  const data = reply.data && typeof reply.data === 'object' ? reply.data : {};
  const base = { code: reply.code, transactionId: data.transactionid ? String(data.transactionid).slice(0, 100) : null, fee: feeOf(data) };
  const tx = txOf(data);
  if (matches(data, reference) && tx === 1 && reply.status === 1) return { ...base, outcome: 'paid' };
  if (matches(data, reference) && tx === 2) return { ...base, outcome: 'failed' };
  if (reply.status !== 1 && (tx === null || tx === 3) && REFUSED_CODES.has(reply.code)) return { ...base, outcome: 'refused' };
  return { ...base, outcome: 'pending' }; // anything unclear is checked again, never treated as failed
}

/** Sends money. A lost reply is 'pending': the same reference is checked, never replaced. */
export async function sendPayout(config: PayoutConfig, p: { channel: string; receiver: string; amount: number; reference: string; mode: PayoutMode }): Promise<PayoutResult> {
  const body = {
    type: 1, channel: p.channel, currency: 'GHS', amount: p.amount.toFixed(2), receiver: p.receiver,
    externalref: p.reference, reference: 'Hotel withdrawal', accountnumber: config.account,
  };
  try {
    return interpretPayout(await call(config, '/open/transact/transfer', body, { idempotencyKey: p.reference, proxy: true, mode: p.mode }), p.reference);
  } catch {
    return { outcome: 'pending', code: 'NETWORK', transactionId: null, fee: null };
  }
}

export type PayoutStatus = { status: 'paid' | 'failed' | 'pending' | 'not_found'; code: string; transactionId: string | null; fee: number | null; amount: number | null };

export async function checkPayout(config: PayoutConfig, reference: string, mode: PayoutMode): Promise<PayoutStatus> {
  const reply = await call(config, '/open/transact/status', { type: 1, idtype: '1', id: reference, accountnumber: config.account }, { mode });
  const data = reply.data && typeof reply.data === 'object' ? reply.data : {};
  const result = {
    code: reply.code, transactionId: data.transactionid ? String(data.transactionid).slice(0, 100) : null,
    fee: feeOf(data), amount: data.amount === undefined || data.amount === null ? null : Number(data.amount),
  };
  const tx = txOf(data);
  if (matches(data, reference) && reply.status === 1 && tx === 1) return { ...result, status: 'paid' };
  if (matches(data, reference) && tx === 2) return { ...result, status: 'failed' };
  if (reply.code === 'SS07') return { ...result, status: 'not_found' };
  return { ...result, status: 'pending' };
}

/** Registered name on the mobile money number; null when Moolre does not know the number. */
export async function lookupHolder(config: PayoutConfig, channel: string, receiver: string): Promise<string | null> {
  const reply = await call(config, '/open/transact/validate', { type: 1, receiver, channel, currency: 'GHS', accountnumber: config.account });
  if (reply.code === 'AVD02') return null;
  const name = typeof reply.data === 'string' ? reply.data.trim() : '';
  if (reply.status === 1 && reply.code === 'AVD01' && name) return name.slice(0, 200);
  throw Object.assign(new Error(`The name on this number could not be checked right now (${reply.code || 'no code'}).`), { statusCode: 503 });
}

/** Platform wallet balance at Moolre, or null when it cannot be read. */
export async function moolreBalance(config: PayoutConfig): Promise<number | null> {
  try {
    const reply = await call(config, '/open/account/status', { type: 1, accountnumber: config.account });
    const balance = reply.data?.balance;
    const value = balance === undefined || balance === null || balance === '' ? NaN : Number(String(balance).replace(/,/g, ''));
    return reply.status === 1 && Number.isFinite(value) ? value : null;
  } catch { return null; }
}
