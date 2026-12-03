// Payment corrections (method, date, booking), refund reversals, overpayments and duplicates.
import { start } from './lib/deskFixture';
import { correctBooking, cancelSafely, expireUnarrivedStays } from '../src/modules/reservation/recovery.service';
import { reverseRefund, requestRefund, netPaid, refundOverview } from '../src/modules/reservation/refund.service';
import { recordPayment } from '../src/modules/payment/payment.service';
import { cashReconciliation, cashReconciliationRange, recordCashCount } from '../src/modules/reports/cash-reconciliation.service';
import { dailyOverview } from '../src/modules/reports/daily-overview.service';

start('money', async ({ hotel, desk, desk2, manager, otherDesk, newRoom, book, state, audits, iso, today, code, prisma, assert }) => {
  const num = Number;
  const ok = async (id: string) => { const s = await state(id); assert.equal(await netPaid(prisma, id), num(s.amountPaid), 'ledger equals balance'); return s; };
  const fix = async (b: any, extra: any, actor = desk) => { const input = { action: 'correct-payment', paymentId: b.payments[0].paymentId, reason: 'Entered incorrectly', ...extra }; const p = await correctBooking(b.reservationId, actor, { ...input, preview: true }); const r = await correctBooking(b.reservationId, actor, { ...input, expectedVersion: p.version }); return r; };
  const pay = (b: any, amount: number, extra: any = {}) => recordPayment({ reservationId: b.reservationId, amount, paymentMethod: 'Cash', receivedBy: desk.userId, ...extra });
  const refund = async (b: any, amount: number, extra: any = {}) => { const base = { amount, reason: 'Guest left early', mode: 'Manual' }; const p: any = await requestRefund(desk, b.reservationId, { ...base, preview: true }); return requestRefund(desk, b.reservationId, { ...base, expectedVersion: p.version, recordDirectly: true, method: 'Cash', moneyReturned: true, policyException: true, ...extra }); };
  const reverse = async (refundId: number, extra: any = {}, actor = desk2) => { const p = await reverseRefund(actor, refundId, { reason: 'Recorded by mistake', ...extra, preview: true }); return reverseRefund(actor, refundId, { reason: 'Recorded by mistake', ...extra, expectedVersion: p.version }); };
  const cash = async () => (await cashReconciliation(manager)).staff.find((s: any) => s.userId === desk.userId)?.expectedCash ?? 0;

  // 1. Method correction: cash to MoMo moves out of expected cash; receiver kept; original kept as voided.
  let b = await book([{ room: await newRoom(), from: 0, to: 2 }], { pay: [200] });
  assert.equal(await cash(), 200);
  await fix(b, { newMethod: 'MobileMoney' }, desk2);
  let s = await ok(b.reservationId);
  assert.deepEqual(s.payments.map((p: any) => [p.status, p.paymentMethod, num(p.amount), p.receivedBy]), [['Voided', 'Cash', 200, desk.userId], ['Completed', 'MobileMoney', 200, desk.userId]]);
  assert.equal(s.payments[1].replacesPaymentId, s.payments[0].paymentId); assert.equal(await cash(), 0);
  await assert.rejects(() => fix(b, { newAmount: 100 }), /completed payment/);
  const day = await dailyOverview(manager.userId, hotel.propertyId); assert.equal(day.byMethod.find((m: any) => m.method === 'MobileMoney')!.total, 200); assert.equal(day.byStaff.find((x: any) => x.key === `staff:${desk.userId}`)!.total, 200);

  // 2. Date correction: money moves to the other day, never to the future.
  b = await book([{ room: await newRoom(), from: 0, to: 2 }], { pay: [50] });
  await assert.rejects(() => fix(b, { newPaymentDate: iso(1) }), /future/);
  await fix(b, { newPaymentDate: iso(-1) });
  assert.equal(await cash(), 0); const range = await cashReconciliationRange(manager, iso(-1), today); assert.equal(range.totals.expectedCash, 50); assert.equal((await cashReconciliation(manager, iso(-1))).staff[0].expectedCash, 50);

  // 3. Move to another booking: both balances, both audits, stale target refused, other hotel never found.
  const from = await book([{ room: await newRoom(), from: 0, to: 2 }], { pay: [300] }), to = await book([{ room: await newRoom(), from: 0, to: 2 }]);
  await assert.rejects(() => fix(from, { targetConfirmationCode: 'NOPE' }), /No booking with that code/);
  await assert.rejects(() => fix(from, { targetConfirmationCode: to.confirmationCode }, otherDesk), /No booking with that code|not found/);
  const stale = await correctBooking(from.reservationId, desk, { action: 'correct-payment', paymentId: from.payments[0].paymentId, reason: 'Wrong guest chosen', targetConfirmationCode: to.confirmationCode, preview: true });
  await prisma.reservation.update({ where: { reservationId: to.reservationId }, data: { notes: 'changed' } });
  await assert.rejects(() => correctBooking(from.reservationId, desk, { action: 'correct-payment', paymentId: from.payments[0].paymentId, reason: 'Wrong guest chosen', targetConfirmationCode: to.confirmationCode, expectedVersion: stale.version }), /changed after the preview/);
  await fix(from, { targetConfirmationCode: to.confirmationCode.toLowerCase() });
  assert.equal(num((await ok(from.reservationId)).amountPaid), 0); assert.equal(num((await ok(to.reservationId)).amountPaid), 300);
  assert((await audits(to.reservationId)).some((x: any) => x.action === 'PaymentMovedIn')); assert((await audits(from.reservationId)).some((x: any) => x.newData.value.result?.targetReservationId === to.reservationId));
  assert.equal(await cash(), 300, 'cash unchanged by a move');
  // Opposite moves at the same time never deadlock or lose money.
  const x = await book([{ room: await newRoom(), from: 0, to: 2 }], { pay: [10] }), y = await book([{ room: await newRoom(), from: 0, to: 2 }], { pay: [20] });
  await Promise.allSettled([fix(x, { targetConfirmationCode: y.confirmationCode }), fix(y, { targetConfirmationCode: x.confirmationCode }, desk2)]);
  assert.equal(num((await ok(x.reservationId)).amountPaid) + num((await ok(y.reservationId)).amountPaid), 30);

  // 4. Overpayment only after confirmation, then becomes money to refund; duplicates ask once.
  b = await book([{ room: await newRoom(), from: 0, to: 1 }]);
  await assert.rejects(() => pay(b, 400), (e: any) => e.code === 'OVERPAYMENT' && e.details.excess === 50);
  await pay(b, 400, { overpaymentConfirmed: true }); s = await ok(b.reservationId); assert.deepEqual([num(s.amountPaid), num(s.refundDue), s.refundStatus], [400, 50, 'Pending']);
  assert((await audits(b.reservationId)).some((a: any) => a.action === 'OverpaymentAccepted'));
  b = await book([{ room: await newRoom(), from: 0, to: 2 }]);
  await pay(b, 100); await assert.rejects(() => pay(b, 100), (e: any) => e.code === 'DUPLICATE_PAYMENT'); await pay(b, 100, { duplicateConfirmed: true }); await pay(b, 100, { paymentMethod: 'Card' });
  assert.equal(num((await ok(b.reservationId)).amountPaid), 300);
  { const now = await state(b.reservationId); await assert.rejects(() => fix({ ...b, payments: now.payments }, { newAmount: 900 }), /exceeds the reservation total/); }

  // 5. Refund reversal: linked negative entry, balance and refund-due restored, only once, same hotel only.
  await prisma.property.update({ where: { propertyId: hotel.propertyId }, data: { isNonRefundable: false } });
  b = await book([{ room: await newRoom(), from: 1, to: 3 }], { pay: [500] });
  await cancelSafely(b.reservationId, desk, 'Guest changed plans'); await refund(b, 500);
  s = await ok(b.reservationId); assert.deepEqual([num(s.amountPaid), num(s.refundDue), s.refundStatus], [0, 0, 'Processed']);
  const rid = s.refunds[0].refundId; const before = await cash();
  await assert.rejects(() => reverse(rid, {}, otherDesk), /not found for this hotel/);
  const both = await Promise.allSettled([reverse(rid), reverse(rid, {}, desk)]); assert.equal(both.filter(r => r.status === 'fulfilled').length, 1, JSON.stringify(both));
  s = await ok(b.reservationId); assert.deepEqual([num(s.amountPaid), num(s.refundDue), s.refundStatus, s.refunds.length], [500, 500, 'Pending', 2]);
  assert.deepEqual(s.refunds.map((r: any) => num(r.amount)), [500, -500]); assert.equal(s.refunds[1].reversesRefundId, rid); assert.equal(s.refunds[1].returnedBy, desk.userId); assert.equal(await cash(), before + 500);
  await assert.rejects(() => reverse(rid), /already reversed/); await assert.rejects(() => reverse(s.refunds[1].refundId), /itself a reversal/);
  // Fully reversed: the payment can be corrected again and the booking restored.
  await fix(b, { newAmount: 450 }); s = await ok(b.reservationId); assert.deepEqual([num(s.amountPaid), num(s.refundDue)], [450, 450]);
  const rp = await correctBooking(b.reservationId, desk, { action: 'restore', reason: 'Guest is coming after all', preview: true }); await correctBooking(b.reservationId, desk, { action: 'restore', reason: 'Guest is coming after all', expectedVersion: rp.version });
  assert.equal((await ok(b.reservationId)).status, 'Confirmed');
  // Wrong amount and method typed on a real refund.
  b = await book([{ room: await newRoom(), from: 1, to: 3 }], { pay: [500] }); await cancelSafely(b.reservationId, desk, 'Guest changed plans'); await refund(b, 300);
  s = await state(b.reservationId); await assert.rejects(() => reverse(s.refunds[0].refundId, { newAmount: 600 }), /exceeds the available/);
  await reverse(s.refunds[0].refundId, { newAmount: 200, newMethod: 'MobileMoney' }); s = await ok(b.reservationId);
  assert.deepEqual(s.refunds.map((r: any) => [num(r.amount), r.method]), [[300, 'Cash'], [-300, 'Cash'], [200, 'MobileMoney']]); assert.deepEqual([num(s.amountPaid), num(s.refundDue), s.refundStatus], [300, 300, 'Pending']);
  assert.equal((await refundOverview(desk, b.reservationId)).returnedTotal, 200);
  await assert.rejects(() => fix({ ...b, payments: s.payments }, { newAmount: 100 }), /linked refund records/);
  // Non-refundable hotel: reversing an exception never creates a refund due.
  await prisma.property.update({ where: { propertyId: hotel.propertyId }, data: { isNonRefundable: true } });
  b = await book([{ room: await newRoom(), from: 1, to: 3 }], { pay: [100] }); await cancelSafely(b.reservationId, desk, 'Guest changed plans'); await refund(b, 100); s = await state(b.reservationId);
  await reverse(s.refunds[0].refundId); s = await ok(b.reservationId); assert.deepEqual([num(s.amountPaid), num(s.refundDue), s.refundStatus], [100, 0, 'None']);

  // 6. Expired booking: no new payments; desk money can be corrected, moved or returned; online money never.
  b = await book([{ room: await newRoom(), from: -2, to: 0 }], { pay: [100], online: [60] }); await expireUnarrivedStays(hotel.propertyId, { force: true });
  assert.equal((await state(b.reservationId)).status, 'NoShow');
  await assert.rejects(() => pay(b, 10), /expired/); await assert.rejects(() => correctBooking(b.reservationId, desk, { action: 'restore', reason: 'Try to restore', preview: true }), /expired/);
  await assert.rejects(() => fix({ ...b, payments: [b.payments[1]] }, { newAmount: 10 }), /Verified online/);
  await assert.rejects(() => refund(b, 101), /exceeds the available/);
  const dest = await book([{ room: await newRoom(), from: 0, to: 2 }]); await fix(b, { targetConfirmationCode: dest.confirmationCode });
  assert.equal(num((await ok(b.reservationId)).amountPaid), 60); assert.equal(num((await ok(dest.reservationId)).amountPaid), 100);

  // 7. A correction after a cash count is shown as a change.
  b = await book([{ room: await newRoom(), from: 0, to: 2 }]); const card: any = await pay(b, 70, { paymentMethod: 'Card' });
  await recordCashCount(desk, { countedAmount: 0 }); await fix({ ...b, payments: [card] }, { newMethod: 'Cash' });
  const mine = (await cashReconciliation(manager)).staff.find((r: any) => r.userId === desk.userId)!; assert(mine.changedSinceCount); assert(mine.changesAfterCount.some((c: any) => c.effect === 70), JSON.stringify(mine.changesAfterCount));
  void code;
});
