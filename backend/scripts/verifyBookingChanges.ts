// Agreed prices, price corrections, arrival changes, cancelling or adding one room. LOCAL only.
import { start } from './lib/deskFixture';
import { correctBooking, cancelSafely } from '../src/modules/reservation/recovery.service';
import { createHotelReservation } from '../src/modules/reservation/booking-creation.service';
import { getFinancialSummary } from '../src/modules/reports/report.repository';

start('changes', async ({ hotel, desk, desk2, otherDesk, newRoom, book, state, audits, day, iso, prisma, type, assert }) => {
  const fix = async (b: any, input: any, actor = desk) => { const p = await correctBooking(b.reservationId, actor, { reason: 'Agreed with the guest', ...input, preview: true }); return correctBooking(b.reservationId, actor, { reason: 'Agreed with the guest', ...input, expectedVersion: p.version }); };
  const sid = (b: any, i = 0) => b.reservationRooms[i].reservationRoomId;
  // Agreed price at booking: reason needed, list price kept, flagged.
  const guest = await prisma.propertyGuest.create({ data: { propertyId: hotel.propertyId, fullName: 'Ama', phone: '0240000000' } });
  const room = await newRoom();
  const make = (extra: any) => createHotelReservation({ propertyId: hotel.propertyId, propertyGuestId: guest.guestId, staffId: desk.userId, checkInDate: iso(1), checkOutDate: iso(3), rooms: [{ roomId: room.roomId, roomTypeId: type.roomTypeId, agreedPricePerNight: 300 }], ...extra });
  await assert.rejects(() => make({}), /differs from the hotel price/);
  const made: any = await make({ priceReason: 'Two-night regular guest' });
  const ms = await state(made.reservationId);
  assert.equal(Number(ms.totalAmount), 600); assert.equal(Number(ms.reservationRooms[0].listPricePerNight), 350);
  assert((await audits(made.reservationId)).some((a: any) => a.action === 'BookingCreated' && a.newData.priceReason && a.newData.agreedPrices[0].listPrice === 350));
  // Price correction keeps tax ratio, other rooms, and turns an excess into money to refund.
  const b = await book([{ room: await newRoom(), from: 0, to: 2, status: 'CheckedIn' }, { room: await newRoom(), from: 0, to: 2 }], { status: 'InHouse', tax: 10, pay: [1540] });
  const r = await fix(b, { action: 'correct-price', stayId: sid(b), newPrice: 300 });
  assert.equal(r.newTotal, 1430); assert.equal(r.credit, 110);
  let s = await state(b.reservationId); assert.equal(Number(s.totalAmount), 1430); assert.equal(Number(s.refundDue), 110); assert.equal(Number(s.reservationRooms[1].agreedPricePerNight), 350);
  await assert.rejects(() => fix(b, { action: 'correct-price', stayId: sid(b), newPrice: 0 }), /positive amount/);
  await assert.rejects(() => fix(b, { action: 'correct-price', stayId: sid(b), newPrice: 320 }, otherDesk), /not found for this hotel/);
  const back = await fix(b, { action: 'correct-price', stayId: sid(b), newPrice: 350 }); assert.equal(back.newTotal, 1540);
  s = await state(b.reservationId); assert.equal(Number(s.refundDue), 0); assert.equal(s.refundStatus, 'None');
  // Arrival change: keep nights (same money), keep departure (fewer/more nights), refusals.
  const c = await book([{ room: await newRoom(), from: 3, to: 5 }], { pay: [700] });
  await fix(c, { action: 'change-arrival', stayIds: [sid(c)], newCheckInDate: iso(1), option: 'keepNights' });
  s = await state(c.reservationId); assert.equal(s.checkInDate.slice(0, 10), iso(1)); assert.equal(s.checkOutDate.slice(0, 10), iso(3)); assert.equal(Number(s.totalAmount), 700); assert.equal(s.reservationRooms[0].originalCheckInDate, null);
  await fix(c, { action: 'change-arrival', stayIds: [sid(c)], newCheckInDate: iso(0), option: 'keepDeparture' });
  s = await state(c.reservationId); assert.equal(Number(s.totalAmount), 1050);
  await assert.rejects(() => fix(c, { action: 'change-arrival', stayIds: [sid(c)], newCheckInDate: iso(2), option: 'keepDeparture' }), /policy keeps the original/);
  await prisma.property.update({ where: { propertyId: hotel.propertyId }, data: { allowEarlyDepartureChargeReduction: true, earlyDepartureChargeReductionPenaltyPercent: 0 } });
  await fix(c, { action: 'change-arrival', stayIds: [sid(c)], newCheckInDate: iso(2), option: 'keepDeparture' });
  s = await state(c.reservationId); assert.equal(Number(s.totalAmount), 350); assert.equal(Number(s.refundDue), 350);
  await assert.rejects(() => fix(c, { action: 'change-arrival', stayIds: [sid(c)], newCheckInDate: iso(-1) }), /in the past/);
  await assert.rejects(() => fix(c, { action: 'change-arrival', stayIds: [sid(c)], newCheckInDate: iso(3) }), /before the departure/);
  await book([{ room: { ...(await prisma.room.findUnique({ where: { roomId: c.reservationRooms[0].roomId } })) }, from: 4, to: 6 }]);
  await assert.rejects(() => fix(c, { action: 'change-arrival', stayIds: [sid(c)], newCheckInDate: iso(4), option: 'keepNights' }), /already reserved/);
  await assert.rejects(() => fix(b, { action: 'change-arrival', stayIds: [sid(b)], newCheckInDate: iso(1) }), /not checked in yet/);
  // Cancel one room, report it as not occupied, restore keeps it cancelled.
  const before = await getFinancialSummary(hotel.propertyId, day(20), new Date(day(22).getTime() - 1));
  const g = await book([{ room: await newRoom(), from: 20, to: 22 }, { room: await newRoom(), from: 20, to: 24 }], { pay: [2100] });
  const x = await fix(g, { action: 'cancel-room', stayId: sid(g, 1) }); assert.equal(x.newTotal, 700); assert.equal(x.paidOnBooking, 2100);
  s = await state(g.reservationId); assert.equal(Number(s.totalAmount), 700); assert.equal(Number(s.refundDue), 1400); assert.equal(s.reservationRooms[1].status, 'Cancelled'); assert(s.reservationRooms[1].removedAt); assert.equal(s.checkOutDate.slice(0, 10), iso(22)); assert.equal(s.status, 'Confirmed');
  const after = await getFinancialSummary(hotel.propertyId, day(20), new Date(day(22).getTime() - 1)); assert.equal(after.actualOccupiedNights - before.actualOccupiedNights, 2, 'cancelled room is not occupied');
  await assert.rejects(() => fix(g, { action: 'cancel-room', stayId: sid(g, 0) }), /last room/);
  await cancelSafely(g.reservationId, desk, 'Guest cancelled'); await fix(g, { action: 'restore' });
  s = await state(g.reservationId); assert.deepEqual(s.reservationRooms.map((q: any) => q.status), ['Reserved', 'Cancelled']);
  // The removed room can be added back; a later price change stays exact.
  const back2 = await fix(g, { action: 'add-room', targetRoomId: g.reservationRooms[1].roomId, newCheckOutDate: iso(24) }); assert.equal(back2.newTotal, 2100);
  s = await state(g.reservationId); assert.equal(s.reservationRooms.length, 3); assert.equal(s.checkOutDate.slice(0, 10), iso(24)); assert.equal(Number(s.refundDue), 0);
  // Non-refundable hotel: paid money is kept, unpaid money is not charged, later repricing stays correct.
  await prisma.property.update({ where: { propertyId: hotel.propertyId }, data: { isNonRefundable: true } });
  const n = await book([{ room: await newRoom(), from: 5, to: 7 }, { room: await newRoom(), from: 5, to: 7 }], { tax: 10, pay: [1000] });
  const nr = await fix(n, { action: 'cancel-room', stayId: sid(n, 1) }); assert.equal(nr.newTotal, 1000); assert.equal(nr.keptByPolicy, 230);
  s = await state(n.reservationId); assert.equal(Number(s.refundDue), 0);
  const ext = await fix(n, { action: 'correct-date', stayIds: [sid(n, 0)], newCheckOutDate: iso(8) }); assert(Math.abs(ext.newTotal - 1385) < 0.02, String(ext.newTotal));
  const u = await book([{ room: await newRoom(), from: 5, to: 7 }, { room: await newRoom(), from: 5, to: 7 }]);
  assert.equal((await fix(u, { action: 'cancel-room', stayId: sid(u, 1) })).newTotal, 700);
  // Add a room: conflict, other price, race.
  const t = await newRoom(), a1 = await book([{ room: await newRoom(), from: 5, to: 7 }]), a2 = await book([{ room: await newRoom(), from: 6, to: 8 }]);
  const race = await Promise.allSettled([fix(a1, { action: 'add-room', targetRoomId: t.roomId, newPrice: 250 }), fix(a2, { action: 'add-room', targetRoomId: t.roomId }, desk2)]);
  assert.equal(race.filter(q => q.status === 'fulfilled').length, 1, JSON.stringify(race));
  // Two desks apply the same preview: one wins.
  const d = await book([{ room: await newRoom(), from: 1, to: 2 }]); const pv = await correctBooking(d.reservationId, desk, { action: 'correct-price', stayId: sid(d), newPrice: 200, reason: 'Agreed price', preview: true });
  const twice = await Promise.allSettled([desk, desk2].map(w => correctBooking(d.reservationId, w, { action: 'correct-price', stayId: sid(d), newPrice: 200, reason: 'Agreed price', expectedVersion: pv.version })));
  assert.equal(twice.filter(q => q.status === 'fulfilled').length, 1);
  assert.equal(Number((await state(d.reservationId)).totalAmount), 200);
});
