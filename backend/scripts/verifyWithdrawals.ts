// Withdrawal safety check on the LOCAL database with a fake Moolre. Removes its own rows afterwards.
import 'dotenv/config';
import assert from 'node:assert/strict';
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(process.env.DATABASE_URL || '')) throw new Error('Local database only.');
Object.assign(process.env, { MOOLRE_ENV: 'sandbox', MOOLRE_USER: 'fake', MOOLRE_PUBKEY: 'fake', MOOLRE_ACCOUNT: 'fake-account', MOOLRE_PRIVATE_KEY: 'fake', MOOLRE_PAYOUT_FEE_PERCENT: '1', PAYOUT_PROXY_URL: '', VAPID_PUBLIC_KEY: '', VAPID_PRIVATE_KEY: '' });
import axios from 'axios';
import { prisma } from '../src/shared/utils/prisma';
import { hashPassword } from '../src/shared/utils/password';
import { walletBalance } from '../src/modules/payment/hotel-wallet.service';
import * as w from '../src/modules/payment/withdrawal.service';

type Mode = 'paid' | 'failed' | 'refused' | 'lost';
let mode: Mode = 'paid'; let status: 'paid' | 'failed' | 'pending' | 'none' = 'pending'; let sends = 0;
(axios as any).post = async (url: string, body: any) => {
  const data = { externalref: body.externalref ?? body.id, transactionid: 'T1', fee: '0.50' };
  if (url.endsWith('/validate')) return { data: { status: 1, code: 'AVD01', data: 'TEST HOLDER' } };
  if (url.endsWith('/transfer')) {
    sends += 1;
    await new Promise(r => setTimeout(r, 50));
    if (mode === 'lost') throw new Error('timeout');
    if (mode === 'refused') return { data: { status: 0, code: 'TK01' } };
    return { data: mode === 'paid' ? { status: 1, code: 'OBGH01', data: { ...data, txstatus: 1 } } : { status: 0, code: 'PY05', data: { ...data, txstatus: 2 } } };
  }
  if (status === 'none') return { data: { status: 0, code: 'SS07' } };
  return { data: { status: 1, code: 'SS01', data: { ...data, txstatus: { paid: 1, failed: 2, pending: 0 }[status] } } };
};

async function main() {
  const stamp = Date.now();
  const role = await prisma.role.findFirstOrThrow({ where: { roleName: 'Manager' } });
  const property = await prisma.property.create({ data: { propertyCode: `wd-${stamp}`, propertyName: 'Withdrawal check', businessName: 'Check', propertyType: 'Hotel', country: 'Ghana' } });
  const user = await prisma.user.create({ data: { propertyId: property.propertyId, fullName: 'Check Manager', username: `wd-${stamp}`, passwordHash: await hashPassword('Check-pass-1'), roleId: role.roleId } });
  const before = await prisma.payoutSettings.findUnique({ where: { id: 1 } });
  const id = property.propertyId; const u = user.userId; const password = 'Check-pass-1';
  const balance = () => walletBalance(prisma, id, 'sandbox');
  const go = (amount: number, key?: string) => w.requestWithdrawal(u, id, { amount, password }, key);
  const last = () => prisma.hotelWithdrawal.findFirstOrThrow({ where: { propertyId: id }, orderBy: { withdrawalId: 'desc' } });
  try {
    await prisma.payoutSettings.upsert({ where: { id: 1 }, create: { id: 1, paused: false }, update: { paused: false } });
    await prisma.hotelWalletEntry.createMany({ data: [
      { propertyId: id, mode: 'sandbox', type: 'GuestPayment', amount: 100, reference: `chk-${stamp}` },
      { propertyId: id, mode: 'live', type: 'GuestPayment', amount: 900, reference: `chk-live-${stamp}` } ] });
    await assert.rejects(go(10), /mobile money number/);
    const account = { phone: '0240000111', network: 'MTN', holderName: 'TEST HOLDER', password };
    await w.savePayoutAccount(u, id, account);
    await assert.rejects(go(100), /including the transfer fee/); // fee counts; live money is not usable in sandbox
    await assert.rejects(w.requestWithdrawal(u, id, { amount: 10, password: 'wrong' }), /password/);
    assert.equal(sends, 0);

    // Five clicks at once: exactly one payout.
    const clicks = await Promise.allSettled(Array.from({ length: 5 }, () => go(20)));
    // some may run after the first finished; every success must be matched by one send and one debit
    let ok = clicks.filter(c => c.status === 'fulfilled').length;
    assert.equal(ok, sends); assert.equal(await balance(), 100 - ok * 20.5);
    console.log(`clicks ok (${ok} accepted, ${sends} sent)`);

    // Same request repeated with the same key: one payout, even after it finished.
    await prisma.hotelWalletEntry.create({ data: { propertyId: id, mode: 'sandbox', type: 'Adjustment', amount: 100 - await balance(), reference: `adj-${stamp}` } });
    sends = 0;
    const same = await Promise.allSettled([go(10, 'same-key'), go(10, 'same-key')]);
    await assert.rejects(go(10, 'same-key'), /already received/);
    assert.equal(sends, 1); assert.equal(same.filter(c => c.status === 'fulfilled').length, 1);
    assert.equal(await balance(), 89.5); console.log('same key ok');

    mode = 'failed'; assert.equal((await go(10)).status, 'Failed'); assert.equal(await balance(), 89.5);
    mode = 'refused'; assert.equal((await go(10)).status, 'Failed'); assert.equal(await balance(), 89.5); console.log('failed + refused return money');

    // Lost reply: stays pending and blocks another until Moolre answers.
    mode = 'lost'; status = 'pending';
    assert.equal((await go(10)).status, 'Pending');
    await assert.rejects(go(5), /still being processed/);
    const ref = (await last()).reference;
    await w.refreshWithdrawal(ref); assert.equal((await last()).status, 'Pending'); assert.equal(await balance(), 79.4);
    status = 'none'; await w.refreshWithdrawal(ref); assert.equal((await last()).status, 'Pending');
    // Resend uses the same reference; a refusal of the resend does not give money back.
    await prisma.hotelWithdrawal.update({ where: { reference: ref }, data: { createdAt: new Date(Date.now() - 300000) } });
    mode = 'refused'; await w.adminResend(u, (await last()).withdrawalId); assert.equal((await last()).status, 'Pending'); assert.equal((await last()).reference, ref);
    status = 'paid'; await Promise.all([w.refreshWithdrawal(ref), w.refreshWithdrawal(ref), w.refreshWithdrawal(ref.toLowerCase())]);
    assert.equal((await last()).status, 'Paid'); assert.equal(await balance(), 79); console.log('pending -> paid once ok');

    status = 'failed'; await Promise.all([w.refreshWithdrawal(ref), w.refreshWithdrawal(ref)]);
    assert.equal((await last()).status, 'Reversed'); assert.equal(await balance(), 89.5); console.log('reversal returned once ok');
    status = 'paid'; await w.refreshWithdrawal(ref); assert.equal((await last()).status, 'Paid'); assert.equal(await balance(), 79); console.log('late success re-debited ok');

    // Live switch: needs the password, blocks live withdrawals while off, and turns off without one.
    await assert.rejects(w.setLivePayouts(u, { enabled: true, password: 'wrong' }), /password/);
    await w.setLivePayouts(u, { enabled: false });
    process.env.MOOLRE_ENV = 'live'; const sent = sends;
    await assert.rejects(go(5), /not switched on/); assert.equal(sends, sent);
    process.env.MOOLRE_ENV = 'sandbox';
    await w.setLivePayouts(u, { enabled: true, password }); assert.equal((await w.getPayoutOverview()).liveEnabled, true);
    await w.setLivePayouts(u, { enabled: false }); assert.equal((await w.getPayoutOverview()).liveEnabled, false); console.log('live switch ok');

    // Changed number waits 24 hours; pause stops everything.
    await w.savePayoutAccount(u, id, { ...account, phone: '0240000222' });
    mode = 'paid'; await assert.rejects(go(5), /24 hours/);
    await prisma.hotelPayoutAccount.update({ where: { propertyId: id }, data: { usableFrom: new Date(0) } });
    await w.setPayoutsPaused(u, true); await assert.rejects(go(5), /paused/);
    for (let i = 0; i < 5; i++) await assert.rejects(w.requestWithdrawal(u, id, { amount: 5, password: 'no' }), /password/i);
    await assert.rejects(go(5), /Too many/); console.log('24h wait, pause, password limit ok');
    console.log('ALL PASSED');
  } finally {
    await prisma.hotelWalletEntry.deleteMany({ where: { propertyId: id } });
    await prisma.hotelWithdrawal.deleteMany({ where: { propertyId: id } });
    await prisma.hotelPayoutAccount.deleteMany({ where: { propertyId: id } });
    await prisma.auditLog.deleteMany({ where: { OR: [{ propertyId: id }, { userId: u }] } });
    if (before) await prisma.payoutSettings.update({ where: { id: 1 }, data: { paused: before.paused, liveEnabled: before.liveEnabled, updatedBy: before.updatedBy } });
    else await prisma.payoutSettings.deleteMany({ where: { id: 1 } });
    await prisma.user.delete({ where: { userId: u } });
    await prisma.property.delete({ where: { propertyId: id } });
    await prisma.$disconnect();
  }
}
main().catch(error => { console.error(error); process.exit(1); });
