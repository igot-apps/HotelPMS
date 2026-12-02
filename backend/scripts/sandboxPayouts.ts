// Sends test payouts to Moolre's SANDBOX and prints how our client reads each reply. Never runs in live mode.
import 'dotenv/config';
import axios from 'axios';
process.env.MOOLRE_ENV = 'sandbox';
import { checkPayout, lookupHolder, moolreBalance, payoutConfig, sendPayout } from '../src/modules/payment/moolre-payout.client';
import { moolreBaseUrl } from '../src/modules/payment/moolre.client';

async function main() {
  if (moolreBaseUrl() !== 'https://sandbox.moolre.com') throw new Error('Sandbox only.');
  const config = payoutConfig();
  if (!config) throw new Error('MOOLRE_PRIVATE_KEY is not set.');
  const real = axios.post.bind(axios);
  (axios as any).post = async (url: string, body: any, options: any) => {
    const r = await real(url, body, options);
    const d: any = r.data?.data;
    if (url.endsWith('/transfer') || url.endsWith('/status')) console.log('   raw', r.data?.code, '|', r.data?.message, '|', d && typeof d === 'object' ? JSON.stringify({ txstatus: d.txstatus, amount: d.amount, fee: d.fee, amountfee: d.amountfee, networkfee: d.networkfee, refMatch: String(d.externalref ?? '').toLowerCase() === String(body.externalref ?? body.id ?? '').toLowerCase() }) : d);
    return r;
  };
  const balance = () => moolreBalance(config);
  const run = Date.now().toString(36);
  for (const [label, receiver] of [['success', '0240000111'], ['pending then success', '0240000222'], ['insufficient', '0240000333'], ['timeout', '0240000444'], ['stays pending', '0240000555'], ['provider error', '0240000666'], ['declined', '0240000777'], ['not registered', '0240000888'], ['wrong pin', '0240000999']]) {
    const reference = `WD-TEST-${run}-${receiver.slice(-3)}`;
    console.log(`\n== ${label} ${receiver}`);
    console.log('   name', await lookupHolder(config, 'MTN', receiver).catch(e => `error: ${e.message}`));
    const before = await balance();
    const send = await sendPayout(config, { channel: 'MTN', receiver, amount: 10, reference, mode: 'sandbox' });
    console.log('   send ->', send.outcome, send.code, 'fee', send.fee);
    console.log('   check ->', (await checkPayout(config, reference, 'sandbox')).status, '| balance change', Math.round(((await balance())! - before!) * 100) / 100);
    if (receiver.endsWith('111')) {
      const b = await balance();
      console.log('   again ->', (await sendPayout(config, { channel: 'MTN', receiver, amount: 10, reference, mode: 'sandbox' })).outcome, '| balance change', (await balance())! - b!);
    }
  }
  console.log('\nwaiting 75s for delayed results'); await new Promise(r => setTimeout(r, 75000));
  for (const n of ['222', '444', '555', '666']) console.log(n, (await checkPayout(config, `WD-TEST-${run}-${n}`, 'sandbox')).status);
  console.log('unknown reference ->', (await checkPayout(config, `WD-NONE-${run}`, 'sandbox')).status);
}
main().catch(e => { console.error(e.message); process.exit(1); });
