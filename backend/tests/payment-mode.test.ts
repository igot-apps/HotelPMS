import { jest, it, expect, beforeEach, afterAll } from '@jest/globals';
const mockDb: any = { payoutSettings: { findUnique: (jest.fn as any)(), upsert: (jest.fn as any)() }, auditLog: { create: (jest.fn as any)() }, user: { findUniqueOrThrow: (jest.fn as any)() }, guestPaymentAttempt: { count: (jest.fn as any)() }, subscriptionPayment: { count: (jest.fn as any)() }, $transaction: (jest.fn as any)(async (f: any) => f(mockDb)) };
jest.mock('../src/shared/utils/prisma', () => ({ prisma: mockDb }));
jest.mock('../src/shared/utils/password', () => ({ comparePassword: async (p: string) => p === 'right' }));
jest.mock('axios', () => ({ __esModule: true, default: { post: (jest.fn as any)() } }));
import axios from 'axios';
import { moolreBaseUrl, moolreMode, setMoolreModeOverride } from '../src/modules/payment/moolre.client';
import { loadPaymentMode, setPaymentMode } from '../src/modules/payment/payment-mode.service';
const post = axios.post as any;
const old = { ...process.env };
const go = (over = {}) => setPaymentMode(1, { mode: 'live', confirm: 'LIVE', password: 'right', ...over });
beforeEach(() => {
  jest.clearAllMocks(); setMoolreModeOverride(null);
  Object.assign(process.env, { MOOLRE_ENV: 'sandbox', RENDER: 'true', MOOLRE_USER: 'u', MOOLRE_PUBKEY: 'p', MOOLRE_ACCOUNT: '1' });
  mockDb.payoutSettings.findUnique.mockResolvedValue(null); mockDb.user.findUniqueOrThrow.mockResolvedValue({ passwordHash: 'h' });
  mockDb.guestPaymentAttempt.count.mockResolvedValue(0); mockDb.subscriptionPayment.count.mockResolvedValue(0);
  post.mockResolvedValue({ data: { status: 0, code: 'SS07' } });
});
afterAll(() => { process.env = old; });
it('goes live only with the word, the password and keys live Moolre accepts; withdrawals close', async () => {
  await expect(go({ confirm: 'live' })).rejects.toThrow('Type LIVE');
  await expect(go({ password: 'no' })).rejects.toThrow('password');
  post.mockResolvedValueOnce({ data: { status: 0, code: 'AIN01' } });
  await expect(go()).rejects.toThrow('did not accept');
  expect(moolreMode()).toBe('sandbox'); expect(mockDb.payoutSettings.upsert).not.toHaveBeenCalled();
  expect((await go()).mode).toBe('live');
  expect(post.mock.calls[1][0]).toBe('https://api.moolre.com/open/transact/status');
  expect(mockDb.payoutSettings.upsert.mock.calls[0][0].update).toMatchObject({ paymentMode: 'live', liveEnabled: false });
  expect(mockDb.auditLog.create).toHaveBeenCalledTimes(1); expect(moolreBaseUrl()).toBe('https://api.moolre.com');
});
it('does not leave live while a real payment is in progress', async () => {
  mockDb.payoutSettings.findUnique.mockResolvedValue({ paymentMode: 'live' });
  mockDb.guestPaymentAttempt.count.mockResolvedValueOnce(1);
  await expect(go({ mode: 'sandbox', confirm: 'TEST' })).rejects.toThrow('in progress');
  expect(moolreMode()).toBe('live');
  expect((await go({ mode: 'sandbox', confirm: 'TEST' })).mode).toBe('sandbox');
});
it('a saved choice beats MOOLRE_ENV, but live never runs on a developer computer', async () => {
  mockDb.payoutSettings.findUnique.mockResolvedValue({ paymentMode: 'live' });
  await loadPaymentMode(); expect(moolreMode()).toBe('live');
  delete process.env.RENDER; expect(moolreMode()).toBe('sandbox');
  await expect(go()).rejects.toThrow('online server');
  mockDb.payoutSettings.findUnique.mockResolvedValue({ paymentMode: 'sandbox' }); process.env.MOOLRE_ENV = 'live';
  await loadPaymentMode(); expect(moolreMode()).toBe('sandbox');
});
