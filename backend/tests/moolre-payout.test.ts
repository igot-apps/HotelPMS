import { afterAll, beforeEach, describe, expect, it, jest } from '@jest/globals';
import axios from 'axios';
import { interpretPayout, lookupHolder, payoutsAllowed, sendPayout } from '../src/modules/payment/moolre-payout.client';
import { creditGuestPayment } from '../src/modules/payment/hotel-wallet.service';

jest.mock('axios', () => ({ __esModule: true, default: { post: jest.fn() } }));
const post = axios.post as any;
const names = ['MOOLRE_ENV', 'MOOLRE_USER', 'MOOLRE_PUBKEY', 'MOOLRE_ACCOUNT', 'MOOLRE_PRIVATE_KEY', 'PAYOUT_PROXY_URL'];
const saved = names.map(name => [name, process.env[name]] as const);
const config = { user: 'u', key: 'private', account: '10203040' };
const reply = (code: string, status: number, data?: any) => ({ status, code, message: code, data });
beforeEach(() => {
  post.mockReset();
  Object.assign(process.env, { MOOLRE_ENV: 'sandbox', MOOLRE_USER: 'u', MOOLRE_PUBKEY: 'p', MOOLRE_ACCOUNT: '10203040', MOOLRE_PRIVATE_KEY: 'private' });
  delete process.env.PAYOUT_PROXY_URL;
});
afterAll(() => { for (const [name, value] of saved) { if (value === undefined) delete process.env[name]; else process.env[name] = value; } });

describe('payout replies', () => {
  it('only trusts a final answer for the same reference', () => {
    expect(interpretPayout(reply('OBGH01', 1, { txstatus: 1, externalref: 'wd-1', fee: '0.5' }), 'WD-1')).toMatchObject({ outcome: 'paid', fee: 0.5 });
    expect(interpretPayout(reply('OBGH01', 1, { txstatus: 1, externalref: 'WD-2' }), 'WD-1').outcome).toBe('pending');
    expect(interpretPayout(reply('PY05', 0, { txstatus: 2, externalref: 'WD-1' }), 'WD-1').outcome).toBe('failed');
    expect(interpretPayout(reply('PY04', 1, { txstatus: 0, externalref: 'WD-1' }), 'WD-1').outcome).toBe('pending');
    expect(interpretPayout(reply('TK01', 0), 'WD-1').outcome).toBe('refused');
    // As seen in the sandbox: a failed send is txstatus 3, confirmed with the status API.
    expect(interpretPayout(reply('OM14', 0, { txstatus: 3, externalref: 'WD-1' }), 'WD-1').outcome).toBe('pending');
    for (const code of ['TP11', 'PY01', 'TR01', 'SYS500', 'IDEM01', 'NEW99']) expect(interpretPayout(reply(code, 0), 'WD-1').outcome).toBe('pending');
  });
  it('a lost reply is pending, and the same reference is the idempotency key', async () => {
    post.mockRejectedValueOnce(new Error('timeout'));
    const p = { channel: 'MTN', receiver: '0240000111', amount: 5, reference: 'WD-1', mode: 'sandbox' as const };
    expect((await sendPayout(config, p)).outcome).toBe('pending');
    expect(post.mock.calls[0][1]).toMatchObject({ amount: '5.00', externalref: 'WD-1' });
    expect(post.mock.calls[0][2].headers).toMatchObject({ 'X-API-KEY': 'private', 'Idempotency-Key': 'WD-1' });
    expect(post.mock.calls[0][2].httpsAgent).toBeUndefined();
  });
  it('sends only the payout call through the fixed-IP proxy', async () => {
    process.env.PAYOUT_PROXY_URL = 'https://user:pass@proxy.test:443';
    post.mockResolvedValueOnce({ data: reply('OBGH01', 1, {}) }).mockResolvedValueOnce({ data: reply('AVD01', 1, 'AMA MENSAH') });
    await sendPayout(config, { channel: 'MTN', receiver: '0240000111', amount: 5, reference: 'WD-1', mode: 'sandbox' });
    expect(await lookupHolder(config, 'MTN', '0240000111')).toBe('AMA MENSAH');
    expect(post.mock.calls[0][2].httpsAgent).toBeDefined();
    expect(post.mock.calls[1][2].httpsAgent).toBeUndefined();
  });
  it('keeps live payouts off until switched on', () => {
    expect(payoutsAllowed(false)).toBe(true); // sandbox
    process.env.MOOLRE_ENV = 'live';
    expect(payoutsAllowed(false)).toBe(false);
    expect(payoutsAllowed(true)).toBe(true);
    delete process.env.MOOLRE_PRIVATE_KEY;
    expect(payoutsAllowed(true)).toBe(false);
  });
});

describe('crediting guest payments', () => {
  const tx = { hotelWalletEntry: { create: jest.fn<any>() } };
  beforeEach(() => { tx.hotelWalletEntry.create.mockReset(); });
  it('credits platform-wallet payments and shows the fee as its own line', async () => {
    await creditGuestPayment(tx, { propertyId: 1, account: '10203040', amount: 200, reference: 'RES-1', providerData: { fee: '2.00' } });
    expect(tx.hotelWalletEntry.create.mock.calls.map((c: any) => [c[0].data.type, c[0].data.amount, c[0].data.mode])).toEqual([['GuestPayment', 200, 'sandbox'], ['CollectionFee', -2, 'sandbox']]);
  });
  it('never credits money paid into the hotel\'s own wallet', async () => {
    await creditGuestPayment(tx, { propertyId: 1, account: '999', amount: 200, reference: 'RES-1' });
    expect(tx.hotelWalletEntry.create).not.toHaveBeenCalled();
  });
});
