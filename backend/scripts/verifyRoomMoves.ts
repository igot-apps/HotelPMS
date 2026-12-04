// Moving a booked room before arrival, honest availability and maintenance warnings.
import { start } from './lib/deskFixture';
import { correctBooking } from '../src/modules/reservation/recovery.service';
import { findAvailableRooms } from '../src/modules/room/room.repository';
import roomRoutes from '../src/modules/room/room.routes';

start('moves', async ({ hotel, desk, desk2, otherDesk, manager, newRoom, book, state, audits, day, api, prisma, assert }) => {
  const move = async (b: any, stay: any, room: any, actor = desk) => { const input = { action: 'transfer', stayId: stay.reservationRoomId, targetRoomId: room.roomId, reason: 'Guest asked for another room' }; const p = await correctBooking(b.reservationId, actor, { ...input, preview: true }); return correctBooking(b.reservationId, actor, { ...input, expectedVersion: p.version }); };
  // Reserved move: target needs cleaning and is occupied today, but free for the booked dates.
  const r1 = await newRoom(), r2 = await newRoom({ housekeepingStatus: 'Dirty', operationalStatus: 'Occupied' });
  const inHouse = await book([{ room: r2, from: -1, to: 1, status: 'CheckedIn' }], { status: 'InHouse' });
  const b = await book([{ room: r1, from: 2, to: 5, rate: 300 }], { pay: [100] });
  await move(b, b.reservationRooms[0], r2);
  const s = await state(b.reservationId);
  assert.equal(s.reservationRooms[0].roomId, r2.roomId); assert.equal(Number(s.reservationRooms[0].agreedPricePerNight), 300); assert.equal(Number(s.totalAmount), 900); assert.equal(s.reservationRooms[0].status, 'Reserved'); assert.equal(s.reservationRooms[0].roomNumberSnapshot, r2.roomNumber);
  const [p1, p2] = [await prisma.room.findUnique({ where: { roomId: r1.roomId } }), await prisma.room.findUnique({ where: { roomId: r2.roomId } })];
  assert.deepEqual([p1!.operationalStatus, p1!.housekeepingStatus, p2!.operationalStatus, p2!.housekeepingStatus], ['Available', 'Clean', 'Occupied', 'Dirty'], 'no room status changes');
  assert((await audits(b.reservationId)).some((x: any) => x.action === 'Correction:transfer' && x.newData.value.result.summary.includes('before arrival')));
  // Refusals: overlap, maintenance, other hotel, unpaid website hold, same booking's room.
  const r3 = await newRoom(); await book([{ room: r3, from: 3, to: 4 }]);
  await assert.rejects(() => move(b, s.reservationRooms[0], r3), /already reserved/);
  await assert.rejects(() => move(b, s.reservationRooms[0], { roomId: (newRoom as any) && 999999999 }), /missing, inactive/);
  const r4 = await newRoom({ operationalStatus: 'Maintenance' }); await assert.rejects(() => move(b, s.reservationRooms[0], r4), /under maintenance/);
  await assert.rejects(() => move(b, s.reservationRooms[0], r1, otherDesk), /not found for this hotel/);
  const hold = await book([{ room: await newRoom(), from: 2, to: 3 }], { status: 'Pending' }); await assert.rejects(() => move(hold, hold.reservationRooms[0], r1), /Only a checked-in guest or a booked room/);
  // Two desks move two bookings into the same free room: exactly one succeeds.
  const t = await newRoom(), m = await book([{ room: await newRoom(), from: 6, to: 8 }]), n = await book([{ room: await newRoom(), from: 7, to: 9 }]);
  const out = await Promise.allSettled([move(m, m.reservationRooms[0], t), move(n, n.reservationRooms[0], t, desk2)]);
  assert.equal(out.filter(x => x.status === 'fulfilled').length, 1, JSON.stringify(out));
  // Checked-in transfer still frees the old room and occupies the new one.
  const r5 = await newRoom(); await move(inHouse, inHouse.reservationRooms[0], r5);
  assert.equal((await prisma.room.findUnique({ where: { roomId: r5.roomId } }))!.operationalStatus, 'Occupied'); assert.equal((await prisma.room.findUnique({ where: { roomId: r2.roomId } }))!.housekeepingStatus, 'Dirty');
  // A cancelled room of a live booking no longer holds its room.
  const r6 = await newRoom(), r7 = await newRoom(); await book([{ room: r6, from: 10, to: 12, status: 'Cancelled' }, { room: r7, from: 10, to: 12 }]);
  const free = (await findAvailableRooms(hotel.propertyId, day(10), day(12))).map((x: any) => x.roomId);
  assert(free.includes(r6.roomId)); assert(!free.includes(r7.roomId));
  // Price on a room change: "new" uses the new room's hotel price for nights not used yet; used nights keep their price.
  const moveAt = async (bk: any, stay: any, room: any, priceOption: string) => { const input = { action: 'transfer', stayId: stay.reservationRoomId, targetRoomId: room.roomId, reason: 'Guest requested a different room.', priceOption }; const p = await correctBooking(bk.reservationId, desk, { ...input, preview: true }); return { preview: p, done: await correctBooking(bk.reservationId, desk, { ...input, expectedVersion: p.version }) }; };
  const before = await book([{ room: await newRoom(), from: 2, to: 5, rate: 300 }]);
  const pb = await moveAt(before, before.reservationRooms[0], await newRoom(), 'new');
  assert.equal(pb.preview.newTotal, 1050, 'before arrival: whole stay at the new room price (3 x 350)');
  const sb = await state(before.reservationId);
  assert.equal(Number(sb.totalAmount), 1050); assert.equal(Number(sb.reservationRooms[0].agreedPricePerNight), 350); assert.equal(Number(sb.reservationRooms[0].usedNightsAdjustment), 0);
  const upgrade = await book([{ room: await newRoom(), from: -2, to: 2, rate: 300, status: 'CheckedIn' }], { status: 'InHouse' });
  const pu = await moveAt(upgrade, upgrade.reservationRooms[0], await newRoom(), 'new');
  assert.deepEqual([pu.preview.usedNights, pu.preview.remainingNights, pu.preview.newTotal], [2, 2, 1300], 'mid-stay upgrade: 2 used nights at 300 + 2 at 350');
  const su = await state(upgrade.reservationId);
  assert.equal(Number(su.totalAmount), 1300); assert.equal(Number(su.reservationRooms[0].usedNightsAdjustment), -100);
  const cheap = await prisma.roomType.create({ data: { propertyId: hotel.propertyId, typeName: 'Budget', basePrice: 200 } });
  const down = await book([{ room: await newRoom(), from: -1, to: 3, rate: 350, status: 'CheckedIn' }], { status: 'InHouse', pay: [1400] });
  const pd = await moveAt(down, down.reservationRooms[0], await newRoom({ roomTypeId: cheap.roomTypeId }), 'new');
  assert.deepEqual([pd.preview.newTotal, pd.preview.credit], [950, 450], 'mid-stay downgrade: 350 + 3 x 200, overpayment becomes credit');
  const sd = await state(down.reservationId);
  assert.equal(Number(sd.totalAmount), 950); assert.equal(Number(sd.refundDue), 450);
  const kept = await book([{ room: await newRoom(), from: -1, to: 2, rate: 300, status: 'CheckedIn' }], { status: 'InHouse' });
  await moveAt(kept, kept.reservationRooms[0], await newRoom({ roomTypeId: cheap.roomTypeId }), 'keep');
  assert.equal(Number((await state(kept.reservationId)).totalAmount), 900, 'keep: agreed price unchanged');
  // Shortening after a mid-stay upgrade removes nights at the new price only.
  const shortIn = { action: 'correct-date', stayIds: [su.reservationRooms[0].reservationRoomId], newCheckOutDate: day(1).toISOString().slice(0, 10), reason: 'Guest is leaving early.' };
  await prisma.property.update({ where: { propertyId: hotel.propertyId }, data: { allowEarlyDepartureChargeReduction: true, earlyDepartureChargeReductionPenaltyPercent: 0 } });
  assert.equal((await correctBooking(upgrade.reservationId, manager, { ...shortIn, preview: true })).newTotal, 950, 'shorten by one night after upgrade: 1300 - 350');
  // Maintenance warning lists affected bookings and stays inside the hotel.
  const a = await api('/rooms', roomRoutes);
  const warn = await a.call(desk, 'GET', `/rooms/${r7.roomId}/upcoming-bookings`); assert.equal(warn.body.data.length, 1); assert(warn.body.data[0].confirmationCode);
  assert.equal((await a.call(otherDesk, 'GET', `/rooms/${r7.roomId}/upcoming-bookings`)).status, 403);
  a.close();
});
