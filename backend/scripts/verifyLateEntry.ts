// After-midnight arrivals, finished stays entered late and departure time corrections. LOCAL only.
import { start } from './lib/deskFixture';
import { correctBooking } from '../src/modules/reservation/recovery.service';
import { enterLateStay } from '../src/modules/reservation/late-entry.service';

start('late', async ({ hotel, desk, desk2, manager, otherDesk, newRoom, book, state, audits, iso, prisma, assert }) => {
  const now = new Date(), y = iso(-1);
  const hm = (d: Date) => d.toISOString().slice(0, 16);
  let phone = 244000000;
  const input = (room: any, o: any = {}) => ({ guestName: 'Kofi Late', guestPhone: `0${++phone}`, roomId: room.roomId, arrivedAt: `${y}T20:00`, checkOutDate: iso(1), agreedPricePerNight: 350, reason: 'No power last night', ...o });
  // In house now: booked from last night, checked in at the real time, charged two nights, money today.
  const r1 = await newRoom();
  const a: any = await enterLateStay(desk, input(r1, { payment: { amount: 300, method: 'Cash' } }));
  let s = await state(a.reservationId);
  assert.equal(s.status, 'InHouse'); assert.equal(Number(s.totalAmount), 700); assert.equal(Number(s.amountPaid), 300); assert.equal(s.reservationRooms[0].actualCheckIn.slice(0, 16), `${y}T20:00`);
  assert.equal(s.enteredLate, now.getUTCHours() >= 6);
  assert.equal((await prisma.room.findUnique({ where: { roomId: r1.roomId } })).operationalStatus, 'Occupied');
  assert((await audits(a.reservationId)).some((x: any) => x.action === 'LateArrivalEntered'));
  assert.equal((await prisma.propertyGuest.findFirst({ where: { propertyId: hotel.propertyId, phone: { startsWith: '+233' } } }))?.fullName, 'Kofi Late');
  await assert.rejects(() => enterLateStay(desk, input(r1)), /occupied|Another guest/);
  // Departing today can still be entered in one step.
  const r2 = await newRoom(); const b: any = await enterLateStay(desk, input(r2, { checkOutDate: iso(0) })); assert.equal((await state(b.reservationId)).status, 'InHouse');
  // Finished stay: owed money must be confirmed; room needs cleaning; booking completed.
  const r3 = await newRoom(), left = hm(new Date(Date.now() - 60000));
  await assert.rejects(() => enterLateStay(desk, input(r3, { departedAt: left })), (e: any) => e.code === 'BALANCE_OWING');
  assert.equal(await prisma.reservationRoom.count({ where: { roomId: r3.roomId } }), 0, 'nothing saved');
  const c: any = await enterLateStay(desk, input(r3, { departedAt: left, payment: { amount: 350, method: 'MobileMoney' } }));
  s = await state(c.reservationId); assert.equal(s.status, 'Completed'); assert.equal(Number(s.totalAmount), 350); assert.equal(s.enteredLate, true); assert.equal(s.reservationRooms[0].status, 'CheckedOut');
  assert.equal((await prisma.room.findUnique({ where: { roomId: r3.roomId } })).housekeepingStatus, 'Dirty');
  const r4 = await newRoom(); const d: any = await enterLateStay(desk, input(r4, { departedAt: left, owingConfirmed: true }));
  assert((await audits(d.reservationId)).some((x: any) => x.action === 'CreditCheckoutApproved'));
  // Limits and refusals.
  const r5 = await newRoom();
  await assert.rejects(() => enterLateStay(desk, input(r5, { arrivedAt: `${iso(-2)}T20:00` })), /one day at most/);
  await assert.rejects(() => enterLateStay(desk, input(r5, { arrivedAt: '2099-01-01T01:00' })), /future/);
  await assert.rejects(() => enterLateStay(desk, input(r5, { agreedPricePerNight: 200 })), /differs from the hotel price/);
  await assert.rejects(() => enterLateStay(desk, input(r5, { payment: { amount: 9999, method: 'Cash' } })), /between zero/);
  await assert.rejects(() => enterLateStay(otherDesk, input(r5)), /missing, inactive/);
  await assert.rejects(() => enterLateStay(desk, input(r5, { reason: '' })), /reason/);
  await book([{ room: r5, from: 0, to: 2 }]); await assert.rejects(() => enterLateStay(desk, input(r5)), /already reserved/);
  const r6 = await newRoom({ housekeepingStatus: 'Dirty' }); await assert.rejects(() => enterLateStay(desk, input(r6)), (e: any) => e.code === 'ROOM_NOT_CLEAN');
  await enterLateStay(manager, input(r6, { uncleanRoomConfirmed: true }));
  // Two desks enter the same room: one wins.
  const r7 = await newRoom(); const race = await Promise.allSettled([enterLateStay(desk, input(r7)), enterLateStay(desk2, input(r7))]);
  assert.equal(race.filter(x => x.status === 'fulfilled').length, 1, JSON.stringify(race));
  // Departure time: charges untouched, original kept in the log, not before arrival, not future.
  const stay = s.reservationRooms[0]; const fix = async (departedAt: string) => { const q = { action: 'actual-departure', stayId: stay.reservationRoomId, departedAt, reason: 'Guest left earlier' }; const p = await correctBooking(c.reservationId, desk, { ...q, preview: true }); return correctBooking(c.reservationId, desk, { ...q, expectedVersion: p.version }); };
  await fix(`${y}T23:30`); s = await state(c.reservationId); assert.equal(s.reservationRooms[0].actualCheckOut.slice(0, 16), `${y}T23:30`); assert.equal(Number(s.totalAmount), 350);
  assert((await audits(c.reservationId)).some((x: any) => x.action === 'Correction:actual-departure' && x.oldData.value.reservationRooms[0].actualCheckOut));
  await assert.rejects(() => fix(`${y}T19:00`), /after the guest checked in/); await assert.rejects(() => fix('2099-01-01T10:00'), /future/);
});
