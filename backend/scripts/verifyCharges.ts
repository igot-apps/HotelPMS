// Extra charges: totals, repricing, reversals, refunds, after checkout, hotel boundary. LOCAL only.
import { start } from './lib/deskFixture';
import { correctBooking, cancelSafely } from '../src/modules/reservation/recovery.service';
import { previewEarlyArrival } from '../src/modules/reservation/early-arrival.service';
import { getOwedAfterCheckout } from '../src/modules/dashboard/owed-after-checkout.service';
import { recordPayment } from '../src/modules/payment/payment.service';
import routes from '../src/modules/reservation/reservation.routes';

start('charges', async ({ hotel, desk, desk2, otherDesk, newRoom, book, state, audits, iso, api, prisma, assert }) => {
  const a = await api('/r', routes);
  const add = (w: any, id: string, body: any) => a.call(w, 'POST', `/r/${id}/charges`, body);
  const fix = async (b: any, input: any) => { const p = await correctBooking(b.reservationId, desk, { reason: 'Agreed with the guest', ...input, preview: true }); return correctBooking(b.reservationId, desk, { reason: 'Agreed with the guest', ...input, expectedVersion: p.version }); };
  const b = await book([{ room: await newRoom(), from: 0, to: 2, status: 'CheckedIn' }, { room: await newRoom(), from: 2, to: 4 }], { status: 'InHouse', tax: 10, pay: [1540] });
  const one = await add(desk, b.reservationId, { description: 'Laundry', amount: 50, stayId: b.reservationRooms[0].reservationRoomId }); assert.equal(one.status, 201, JSON.stringify(one.body)); assert.equal(one.body.data.totalAmount, 1590); assert.equal(one.body.data.balanceDue, 50);
  // Every repricing leaves the extra charge alone (never scaled by the tax ratio).
  assert.equal((await fix(b, { action: 'correct-date', stayIds: [b.reservationRooms[0].reservationRoomId], newCheckOutDate: iso(3) })).newTotal, 1975);
  assert.equal((await fix(b, { action: 'correct-price', stayId: b.reservationRooms[1].reservationRoomId, newPrice: 300 })).newTotal, 1865);
  const early = await previewEarlyArrival(b.reservationRooms[1].reservationRoomId, desk); assert.equal(early.options[0].addedAmount, 660); assert.equal(early.options[0].totalAmount, 2525);
  let s = await state(b.reservationId); assert.equal(Number(s.extrasTotal), 50); assert.equal(Number(s.totalAmount), 1865);
  // Reversal: linked, once even when two desks press it, reason required, total back.
  const id = one.body.data.chargeId, rev = (w: any, body: any) => a.call(w, 'POST', `/r/${b.reservationId}/charges/${id}/reverse`, body);
  assert.equal((await rev(desk, { reason: '' })).status, 400); assert.equal((await rev(otherDesk, { reason: 'Other hotel' })).status, 400);
  const both = await Promise.all([rev(desk, { reason: 'Wrong booking' }), rev(desk2, { reason: 'Wrong booking' })]); assert.deepEqual(both.map((x: any) => x.status).sort(), [201, 409], JSON.stringify(both.map((x: any) => x.body)));
  s = await state(b.reservationId); assert.equal(Number(s.extrasTotal), 0); assert.equal(Number(s.totalAmount), 1815);
  assert.equal(await prisma.reservationCharge.count({ where: { reservationId: b.reservationId } }), 2, 'original kept');
  const acts = (await audits(b.reservationId)).map((x: any) => x.action); assert(acts.includes('ChargeAdded') && acts.includes('ChargeReversed'));
  // Paid charge that is reversed becomes money to return.
  const c = await book([{ room: await newRoom(), from: 0, to: 1, status: 'CheckedIn' }], { status: 'InHouse', pay: [350] });
  const cc = await add(desk, c.reservationId, { description: 'Minibar', amount: 40 });
  await recordPayment({ reservationId: c.reservationId, amount: 40, paymentMethod: 'Cash', receivedBy: desk.userId });
  await a.call(desk, 'POST', `/r/${c.reservationId}/charges/${cc.body.data.chargeId}/reverse`, { reason: 'Guest did not use it' });
  s = await state(c.reservationId); assert.equal(Number(s.refundDue), 40); assert.equal(s.refundStatus, 'Pending');
  // After checkout: owed. Before check-in, cancelled, expired: refused. A booking with charges cannot be cancelled.
  const d = await book([{ room: await newRoom(), from: -1, to: 0, status: 'CheckedOut' }], { status: 'Completed', pay: [350] });
  assert.equal((await add(desk, d.reservationId, { description: 'Broken glass', amount: 25 })).status, 201);
  assert((await getOwedAfterCheckout(hotel.propertyId, 1, 50)).bookings.some((x: any) => x.reservationId === d.reservationId && x.balanceDue === 25));
  for (const [status, st] of [['Confirmed', 'Reserved'], ['Cancelled', 'Cancelled'], ['NoShow', 'NoShow']]) { const e = await book([{ room: await newRoom(), from: 1, to: 2, status: st }], { status }); assert.equal((await add(desk, e.reservationId, { description: 'Laundry', amount: 10 })).status, 400, status); }
  for (const body of [{ description: 'x', amount: 5 }, { description: 'Laundry', amount: -5 }, { description: 'Laundry', amount: 1.234 }, { description: 'Laundry', amount: 5, stayId: 999999 }]) assert.equal((await add(desk, d.reservationId, body)).status, 400);
  assert.equal((await add(otherDesk, d.reservationId, { description: 'Laundry', amount: 5 })).status, 400);
  const f = await book([{ room: await newRoom(), from: 0, to: 1, status: 'CheckedOut' }, { room: await newRoom(), from: 1, to: 2 }]); await add(desk, f.reservationId, { description: 'Laundry', amount: 5 });
  await assert.rejects(() => cancelSafely(f.reservationId, desk, 'Guest left'), /extra charges/);
  // Two charges at once: both counted.
  await Promise.all([add(desk, c.reservationId, { description: 'Water', amount: 3 }), add(desk2, c.reservationId, { description: 'Juice', amount: 4 })]); s = await state(c.reservationId); assert.equal(Number(s.extrasTotal), 7); assert.equal(Number(s.totalAmount), 357);
  a.close();
});
