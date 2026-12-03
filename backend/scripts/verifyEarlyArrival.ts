// End-to-end check of early arrival and its undo, against the LOCAL database only.
// Creates throwaway fixture hotels, runs the scenarios, then deletes them.
import 'dotenv/config';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import express from 'express';
import { prisma } from '../src/shared/utils/prisma';
import { requirePermission } from '../src/shared/middleware/auth.middleware';
import { transitionStay, correctBooking, checkoutBooking } from '../src/modules/reservation/recovery.service';
import { confirmEarlyArrival, previewEarlyArrival, previewUndoEarlyArrival, undoEarlyArrival } from '../src/modules/reservation/early-arrival.service';
import { createHotelReservation } from '../src/modules/reservation/booking-creation.service';
import { requestRefund } from '../src/modules/reservation/refund.service';
import { extendReservationRoom } from '../src/modules/reservation/reservation.service';
import { recordPayment } from '../src/modules/payment/payment.service';
import { onlineBookableRoom } from '../src/modules/reservation/stay-timing';
import { hotelDate } from '../src/modules/reports/daily-overview.service';

async function main() {
  assert(['localhost', '127.0.0.1'].includes(new URL(process.env.DATABASE_URL!).hostname), 'Local database only.');
  const code = 'ear-' + randomUUID().slice(0, 8);
  const mk = (c: string) => prisma.property.create({ data: { propertyCode: c, propertyName: 'Early fixture', businessName: 'Test', country: 'Ghana', propertyType: 'Hotel', timezone: 'Africa/Accra', isNonRefundable: false } });
  const hotel = await mk(code), other = await mk(`${code}-x`);
  const userIds: number[] = [];
  try {
    const role = await prisma.role.findUniqueOrThrow({ where: { roleName: 'Receptionist' } });
    const mkUser = async (p: number, n: string, roleId = role.roleId) => { const u = await prisma.user.create({ data: { propertyId: p, username: `${code}-${n}`, fullName: `Staff ${n}`, roleId, passwordHash: 'no-login' } }); userIds.push(u.userId); return u; };
    const desk = await mkUser(hotel.propertyId, 'desk'), otherDesk = await mkUser(other.propertyId, 'other');
    const A = { userId: desk.userId, propertyId: hotel.propertyId }, B = { userId: otherDesk.userId, propertyId: other.propertyId };
    const type = await prisma.roomType.create({ data: { propertyId: hotel.propertyId, typeName: 'Executive', basePrice: 350 } });
    let n = 300;
    const newRoom = (data: any = {}) => prisma.room.create({ data: { propertyId: hotel.propertyId, roomTypeId: type.roomTypeId, roomNumber: String(++n), housekeepingStatus: 'Clean', ...data } });
    const today = hotelDate(new Date(), 'Africa/Accra');
    const day = (x: number) => new Date(Date.parse(`${today}T00:00:00Z`) + x * 86400000);
    const iso = (x: number) => day(x).toISOString().slice(0, 10);
    let k = 0;
    const book = async (stays: { room: any; from: number; to: number; rate?: number; status?: string }[], o: { total?: number; pay?: number[]; online?: number[]; status?: string; tax?: number } = {}) => {
      const base = stays.reduce((s, x) => s + (x.rate ?? 350) * (x.to - x.from), 0);
      const paid = [...(o.pay || []), ...(o.online || [])].reduce((a, b) => a + b, 0);
      return prisma.reservation.create({ data: { propertyId: hotel.propertyId, confirmationCode: `${code}-${++k}`, guestNameSnapshot: `Guest ${k}`, source: 'Walk-in', status: (o.status || 'Confirmed') as any,
        totalAmount: o.total ?? Math.round(base * (1 + (o.tax || 0) / 100) * 100) / 100, amountPaid: paid, checkInDate: day(Math.min(...stays.map(s => s.from))), checkOutDate: day(Math.max(...stays.map(s => s.to))),
        reservationRooms: { create: stays.map(s => ({ roomId: s.room.roomId, roomTypeId: type.roomTypeId, roomNumberSnapshot: s.room.roomNumber, checkInDate: day(s.from), checkOutDate: day(s.to), agreedPricePerNight: s.rate ?? 350, status: s.status || 'Reserved', ...(s.status === 'CheckedIn' ? { actualCheckIn: new Date(), occupantName: 'In Room' } : {}) })) },
        payments: { create: [...(o.pay || []).map(amount => ({ propertyId: hotel.propertyId, amount, paymentMethod: 'Cash', receivedBy: desk.userId, paymentDate: day(-3) })), ...(o.online || []).map(amount => ({ propertyId: hotel.propertyId, amount, paymentMethod: 'MobileMoney', verifiedProvider: 'Moolre', verifiedAt: new Date(), paymentDate: day(-3) }))] },
      }, include: { reservationRooms: { orderBy: { reservationRoomId: 'asc' } } } });
    };
    const state = async (id: string) => JSON.parse(JSON.stringify(await prisma.reservation.findUniqueOrThrow({ where: { reservationId: id }, include: { reservationRooms: { orderBy: { reservationRoomId: 'asc' } }, payments: { orderBy: { paymentId: 'asc' } }, refunds: true } })));
    const audits = (id: string) => prisma.auditLog.findMany({ where: { newData: { path: ['reservationId'], equals: id } }, orderBy: { auditLogId: 'asc' } }) as Promise<any[]>;
    const arrive = async (stayId: number, option: string, extra: any = {}, actor = A) => { const p = await previewEarlyArrival(stayId, actor); return confirmEarlyArrival(stayId, actor, { option, expectedVersion: p.version, reason: 'Guest came early', occupantName: 'Isaac Guest', ...extra }); };
    const undo = async (stayId: number) => { const p = await previewUndoEarlyArrival(stayId, A); await undoEarlyArrival(stayId, A, { expectedVersion: p.version, reason: 'Recorded by mistake' }); return p; };
    const D = (s: any) => [s.checkInDate.slice(0, 10), s.checkOutDate.slice(0, 10)];
    const strip = (s: any) => { const { updatedAt, ...rest } = s; return { ...rest, reservationRooms: rest.reservationRooms.map(({ updatedAt: _, ...r }: any) => r) }; };

    // 1. Full payment, keep departure.
    let r = await newRoom(); let b = await book([{ room: r, from: 2, to: 16 }], { pay: [4900] }); let id = b.reservationRooms[0].reservationRoomId;
    let before = await state(b.reservationId);
    const pv = await previewEarlyArrival(id, A);
    assert.deepEqual(pv.options.map((o: any) => [o.checkInDate, o.checkOutDate, o.nights, o.addedAmount, o.totalAmount, o.balanceDue, o.blocked]), [[iso(0), iso(16), 16, 700, 5600, 700, null], [iso(0), iso(14), 14, 0, 4900, 0, null]]);
    assert.deepEqual(await state(b.reservationId), before, 'preview changes nothing');
    const free = () => prisma.room.count({ where: { roomId: r.roomId, ...onlineBookableRoom(day(0), day(2)) } });
    assert.equal(await free(), 1);
    await arrive(id, 'keepDeparture');
    let after = await state(b.reservationId);
    assert.equal(Number(after.totalAmount), 5600); assert.equal(after.status, 'InHouse'); assert.deepEqual(D(after), [iso(0), iso(16)]);
    const s = after.reservationRooms[0];
    assert.deepEqual(D(s), [iso(0), iso(16)]); assert.equal(s.originalCheckInDate.slice(0, 10), iso(2)); assert.equal(s.originalCheckOutDate, null); assert.equal(s.status, 'CheckedIn'); assert(s.actualCheckIn);
    assert.deepEqual(after.payments, before.payments); assert.equal(Number(after.amountPaid), 4900); assert.equal(Number(after.refundDue), 0); assert.equal(after.refundStatus, 'None');
    assert.equal(await free(), 0, 'early nights are no longer sold online');
    const log = (await audits(b.reservationId)).find(x => x.action === 'Correction:early-arrival');
    assert.equal(log.userId, desk.userId); assert.equal(log.newData.value.staffName, 'Staff desk'); assert.equal(log.newData.reason, 'Guest came early'); assert.equal(log.newData.value.option, 'keepDeparture');
    assert.equal(log.newData.value.before.totalAmount, 4900); assert.equal(log.newData.value.after.totalAmount, 5600); assert.equal(log.newData.value.before.room.checkInDate, iso(2)); assert.equal(log.newData.value.ledger.payments[0].amount, 4900);
    assert((await audits(b.reservationId)).some(x => x.action === 'CheckedIn'));
    await assert.rejects(() => arrive(id, 'keepDeparture'), /only for a reserved room/);
    console.log('1 ok: full payment, keep departure: 16 nights, 5600, due 700; payments untouched; availability and audit correct');

    // 2. Undo after the extra 700 was paid: exact restoration, 700 credit, refundable through normal refunds.
    await recordPayment({ reservationId: b.reservationId, amount: 700, paymentMethod: 'Cash', receivedBy: desk.userId } as any);
    await undo(id);
    let back = await state(b.reservationId);
    assert.equal(Number(back.totalAmount), 4900); assert.equal(Number(back.amountPaid), 5600); assert.equal(Number(back.refundDue), 700); assert.equal(back.refundStatus, 'Pending'); assert.equal(back.status, 'Confirmed');
    { const { updatedAt: _a, ...x } = back.reservationRooms[0], { updatedAt: _b, ...y } = before.reservationRooms[0]; assert.deepEqual(x, y, 'room restored exactly'); }
    assert.equal((await prisma.room.findUniqueOrThrow({ where: { roomId: r.roomId } })).housekeepingStatus, 'Dirty');
    assert.equal(back.payments.length, 2); assert.deepEqual(back.payments[0], before.payments[0]);
    // Redo: the credit counts towards the new total. Unclean room must be confirmed; refusal rolls everything back.
    const snap = await state(b.reservationId);
    const auditCount = (await audits(b.reservationId)).length;
    await assert.rejects(() => arrive(id, 'keepDeparture'), (e: any) => e.code === 'ROOM_NOT_CLEAN');
    assert.deepEqual(await state(b.reservationId), snap, 'failed check-in leaves dates, total and room untouched'); assert.equal((await audits(b.reservationId)).length, auditCount);
    await arrive(id, 'keepDeparture', { uncleanRoomConfirmed: true });
    back = await state(b.reservationId); assert.equal(Number(back.totalAmount), 5600); assert.equal(Number(back.refundDue), 0); assert.equal(back.refundStatus, 'None');
    await undo(id);
    const rp: any = await requestRefund(A, b.reservationId, { amount: 700, reason: 'Guest credit returned', preview: true });
    await requestRefund(A, b.reservationId, { amount: 700, reason: 'Guest credit returned', expectedVersion: rp.version, recordDirectly: true, moneyReturned: true, method: 'Cash' });
    back = await state(b.reservationId); assert.equal(Number(back.amountPaid), 4900); assert.equal(back.refundStatus, 'Processed'); assert.equal(back.payments.length, 2);
    console.log('2 ok: undo restores exactly and leaves a 700 credit; redo uses it; refund works; failed check-in rolls back');

    // 3. Processed refund status survives a later early arrival; refund after it blocks undo only when newer.
    await arrive(id, 'keepDeparture', { uncleanRoomConfirmed: true });
    back = await state(b.reservationId); assert.equal(back.refundStatus, 'Processed');
    await undo(id); back = await state(b.reservationId); assert.equal(back.refundStatus, 'Processed'); assert.equal(Number(back.refundDue), 0);
    console.log('3 ok: "Processed" refund status is kept');

    // 4. Keep nights, partial payment; undo.
    r = await newRoom(); b = await book([{ room: r, from: 2, to: 16 }], { pay: [2000] }); id = b.reservationRooms[0].reservationRoomId; before = await state(b.reservationId);
    const p4 = await previewEarlyArrival(id, A); assert.deepEqual(p4.options.map((o: any) => o.balanceDue), [3600, 2900]);
    await arrive(id, 'keepNights'); after = await state(b.reservationId);
    assert.deepEqual(D(after), [iso(0), iso(14)]); assert.equal(Number(after.totalAmount), 4900); assert.equal(after.reservationRooms[0].originalCheckOutDate.slice(0, 10), iso(16)); assert.equal(Number(after.reservationRooms[0].earlyDeparturePenalty), 0);
    await undo(id); assert.deepEqual(strip(await state(b.reservationId)), strip(before));
    console.log('4 ok: partial payment, same nights; undo exact');

    // 5. Undo of "keep nights" refused when the freed nights were sold.
    r = await newRoom(); b = await book([{ room: r, from: 2, to: 16 }]); id = b.reservationRooms[0].reservationRoomId; await arrive(id, 'keepNights');
    await book([{ room: r, from: 14, to: 16 }]); await assert.rejects(() => undo(id), (e: any) => e.code === 'ROOM_CONFLICT');
    console.log('5 ok: undo refused when the original nights were resold');

    // 6. Tax: ratio kept, and a later Extend prices correctly.
    r = await newRoom(); b = await book([{ room: r, from: 2, to: 16 }], { tax: 15, pay: [5635] }); id = b.reservationRooms[0].reservationRoomId;
    await arrive(id, 'keepDeparture'); after = await state(b.reservationId); assert.equal(Number(after.totalAmount), 6440);
    await extendReservationRoom(id, iso(17), A); after = await state(b.reservationId); assert.equal(Number(after.totalAmount), 6842.5);
    await assert.rejects(() => undo(id), /changed after the early arrival/);
    console.log('6 ok: 15% tax kept (6440), Extend afterwards 6842.50, undo refused after later change');

    // 7. Two rooms, different rates: only the chosen room moves.
    const r1 = await newRoom(), r2 = await newRoom(); b = await book([{ room: r1, from: 2, to: 16 }, { room: r2, from: 2, to: 16, rate: 500 }], { pay: [11900] }); before = await state(b.reservationId);
    const [a1, a2] = b.reservationRooms.map(x => x.reservationRoomId);
    await arrive(a1, 'keepDeparture'); after = await state(b.reservationId);
    assert.equal(Number(after.totalAmount), 12600); assert.deepEqual(after.reservationRooms[1], before.reservationRooms[1], 'other room row identical'); assert.deepEqual(D(after), [iso(0), iso(16)]);
    await assert.rejects(() => transitionStay(a2, 'CheckedIn', A, { occupantName: 'Second Guest' }), (e: any) => e.code === 'ARRIVAL_NOT_DUE');
    await arrive(a2, 'keepNights', { occupantName: 'Second Guest' }); after = await state(b.reservationId); assert.equal(Number(after.totalAmount), 12600); assert.deepEqual(D(after), [iso(0), iso(16)]); assert.deepEqual(D(after.reservationRooms[1]), [iso(0), iso(14)]);
    await undo(a2); await undo(a1); assert.deepEqual(strip(await state(b.reservationId)), strip(before));
    const r3 = await newRoom(), r4 = await newRoom(); b = await book([{ room: r3, from: 2, to: 16 }, { room: r4, from: 2, to: 16, rate: 500 }], { tax: 15 }); await arrive(b.reservationRooms[0].reservationRoomId, 'keepDeparture'); assert.equal(Number((await state(b.reservationId)).totalAmount), 14490);
    const r5 = await newRoom(), r6 = await newRoom(); b = await book([{ room: r5, from: 2, to: 16 }, { room: r6, from: 2, to: 16 }]); await arrive(b.reservationRooms[0].reservationRoomId, 'keepNights'); after = await state(b.reservationId); assert.deepEqual(D(after), [iso(0), iso(16)]); 
    console.log('7 ok: multi-room totals 12600 / 14490; other room rows identical; booking dates span the rooms');

    // 8. Room unavailable.
    r = await newRoom(); await book([{ room: r, from: -1, to: 1, status: 'CheckedIn' }], { status: 'InHouse' }); b = await book([{ room: r, from: 2, to: 5 }]); id = b.reservationRooms[0].reservationRoomId; before = await state(b.reservationId);
    const p8 = await previewEarlyArrival(id, A); assert(p8.options.every((o: any) => /still occupied/.test(o.blocked))); await assert.rejects(() => arrive(id, 'keepNights'), (e: any) => e.code === 'ROOM_CONFLICT'); assert.deepEqual(await state(b.reservationId), before);
    r = await newRoom(); await book([{ room: r, from: 1, to: 2 }]); b = await book([{ room: r, from: 2, to: 3 }]); id = b.reservationRooms[0].reservationRoomId;
    const p8b = await previewEarlyArrival(id, A); assert(/already reserved/.test(p8b.options[0].blocked!)); assert.equal(p8b.options[1].blocked, null);
    await arrive(id, 'keepNights');
    r = await newRoom({ operationalStatus: 'Maintenance' }); b = await book([{ room: r, from: 2, to: 3 }]); assert(/maintenance/.test((await previewEarlyArrival(b.reservationRooms[0].reservationRoomId, A)).options[0].blocked!)); await assert.rejects(() => arrive(b.reservationRooms[0].reservationRoomId, 'keepNights'), /maintenance/);
    console.log('8 ok: occupied, reserved and maintenance rooms refused; an unblocked option still works');

    // 9. Online money is never offered as a refund.
    r = await newRoom(); b = await book([{ room: r, from: 2, to: 16 }], { online: [4900] }); id = b.reservationRooms[0].reservationRoomId; await arrive(id, 'keepDeparture');
    await prisma.payment.create({ data: { reservationId: b.reservationId, propertyId: hotel.propertyId, amount: 700, paymentMethod: 'MobileMoney', verifiedProvider: 'Moolre', verifiedAt: new Date() } }); await prisma.reservation.update({ where: { reservationId: b.reservationId }, data: { amountPaid: 5600 } });
    const u9 = await undo(id); assert.equal(u9.credit, 700); assert.equal(u9.onlineCredit, 700); assert.equal(u9.refundableCredit, 0); after = await state(b.reservationId); assert.equal(Number(after.refundDue), 0); assert.equal(after.refundStatus, 'None');
    r = await newRoom(); b = await book([{ room: r, from: 2, to: 16 }], { online: [4900] }); id = b.reservationRooms[0].reservationRoomId; await arrive(id, 'keepDeparture'); await recordPayment({ reservationId: b.reservationId, amount: 700, paymentMethod: 'Cash', receivedBy: desk.userId } as any); await undo(id); assert.equal(Number((await state(b.reservationId)).refundDue), 700);
    console.log('9 ok: online credit not refundable, mixed payment refunds only the cash part');

    // 10. Money state and stale previews.
    r = await newRoom(); b = await book([{ room: r, from: 2, to: 4 }], { pay: [100] }); id = b.reservationRooms[0].reservationRoomId; let pz = await previewEarlyArrival(id, A);
    await recordPayment({ reservationId: b.reservationId, amount: 50, paymentMethod: 'Cash', receivedBy: desk.userId } as any);
    await assert.rejects(() => confirmEarlyArrival(id, A, { option: 'keepNights', expectedVersion: pz.version, reason: 'Guest came early', occupantName: 'X' }), (e: any) => e.code === 'PREVIEW_STALE');
    pz = await previewEarlyArrival(id, A); await assert.rejects(() => confirmEarlyArrival(id, A, { option: 'keepNights', expectedVersion: pz.version.replace(today, iso(-1)), reason: 'Guest came early', occupantName: 'X' }), (e: any) => e.code === 'PREVIEW_STALE');
    await assert.rejects(() => confirmEarlyArrival(id, A, { option: 'keepNights', expectedVersion: pz.version, reason: 'x', occupantName: 'X' }), /reason/);
    await assert.rejects(() => confirmEarlyArrival(id, A, { option: 'free', expectedVersion: pz.version, reason: 'Guest came early' }), /Choose how/);
    await assert.rejects(() => confirmEarlyArrival(id, A, { option: 'keepNights', expectedVersion: pz.version, reason: 'Guest came early' }), /occupant name/);
    await prisma.reservation.update({ where: { reservationId: b.reservationId }, data: { amountPaid: 999 } }); await assert.rejects(() => previewEarlyArrival(id, A), /differ/);
    await prisma.reservation.update({ where: { reservationId: b.reservationId }, data: { amountPaid: 150 } });
    const req = await prisma.correctionRequest.create({ data: { propertyId: hotel.propertyId, reservationId: b.reservationId, requestedBy: desk.userId, action: 'refund', input: { amount: 1 }, expectedVersion: 'x', status: 'Approved' } }); await assert.rejects(() => previewEarlyArrival(id, A), /open refund/); await prisma.correctionRequest.delete({ where: { requestId: req.requestId } });
    await prisma.reservation.update({ where: { reservationId: b.reservationId }, data: { totalAmount: 0 } }); 
    r = await newRoom(); const zero = await book([{ room: r, from: 2, to: 4 }], { status: 'Cancelled' }); await assert.rejects(() => previewEarlyArrival(zero.reservationRooms[0].reservationRoomId, A), /confirmed booking/);
    r = await newRoom(); const due = await book([{ room: r, from: 0, to: 4 }]); await assert.rejects(() => previewEarlyArrival(due.reservationRooms[0].reservationRoomId, A), /Use Check in/);
    console.log('10 ok: stale preview, new day, missing reason/option/occupant and unsettled money refused');

    // 11. Simultaneous requests: one wins. Concurrent booking for the same nights: never both.
    r = await newRoom(); b = await book([{ room: r, from: 2, to: 16 }], { pay: [4900] }); id = b.reservationRooms[0].reservationRoomId; pz = await previewEarlyArrival(id, A);
    const body = { option: 'keepDeparture', expectedVersion: pz.version, reason: 'Guest came early', occupantName: 'Two Clicks' };
    const twice = await Promise.allSettled([confirmEarlyArrival(id, A, body), confirmEarlyArrival(id, A, body)]);
    assert.equal(twice.filter(x => x.status === 'fulfilled').length, 1); assert.equal(Number((await state(b.reservationId)).totalAmount), 5600);
    r = await newRoom(); b = await book([{ room: r, from: 2, to: 16 }]); id = b.reservationRooms[0].reservationRoomId; pz = await previewEarlyArrival(id, A);
    const guest = await prisma.propertyGuest.create({ data: { propertyId: hotel.propertyId, fullName: 'Walk In', phone: '0240000000' } as any });
    const race = await Promise.allSettled([confirmEarlyArrival(id, A, { ...body, expectedVersion: pz.version }), createHotelReservation({ propertyId: hotel.propertyId, propertyGuestId: guest.guestId, staffId: desk.userId, checkInDate: iso(0), checkOutDate: iso(2), source: 'Walk-in', rooms: [{ roomId: r.roomId, roomTypeId: type.roomTypeId, agreedPricePerNight: 350 }] } as any)]);
    const overlap = await prisma.reservationRoom.count({ where: { roomId: r.roomId, status: { in: ['Reserved', 'CheckedIn'] }, checkInDate: { lt: day(2) }, checkOutDate: { gt: day(0) } } });
    assert.equal(overlap, 1, JSON.stringify(race.map((x: any) => x.reason?.message)));
    console.log('11 ok: double click applies once; a competing booking can never share the nights');

    // 12. Other hotel, permission, generic route.
    r = await newRoom(); b = await book([{ room: r, from: 2, to: 4 }]); id = b.reservationRooms[0].reservationRoomId;
    await assert.rejects(() => previewEarlyArrival(id, B), /not found for this hotel/); await assert.rejects(() => confirmEarlyArrival(id, B, { option: 'keepNights', reason: 'Guest came early', expectedVersion: 'x' }), /not found for this hotel/);
    for (const action of ['early-arrival', 'undo-early-arrival']) await assert.rejects(() => correctBooking(b.reservationId, A, { action, reason: 'Trying the old route', preview: true, stayIds: [id] }));
    const perm = async (roleId: number) => { const app = express(); app.use((q: any, _s, nx) => { q.user = { userId: 1, roleId }; nx(); }); app.get('/', requirePermission('CanCheckInGuest') as any, (_q, s) => { s.json({}); }); const srv = app.listen(0); const st = (await fetch(`http://127.0.0.1:${(srv.address() as any).port}/`)).status; srv.close(); return st; };
    assert.equal(await perm(role.roleId), 200); const hk = await prisma.role.findFirst({ where: { roleName: 'Housekeeper' } }); if (hk) assert.equal(await perm(hk.roleId), 403);
    console.log('12 ok: other hotels, missing permission and the general corrections route are refused');

    // 13. Undo limits: next day, moved room, newer refund; undo after the normal undo check-in.
    r = await newRoom(); b = await book([{ room: r, from: 2, to: 16 }]); id = b.reservationRooms[0].reservationRoomId; before = await state(b.reservationId); await arrive(id, 'keepDeparture');
    const c = await correctBooking(b.reservationId, A, { action: 'undo-checkin', stayIds: [id], reason: 'Wrong guest', preview: true }); await correctBooking(b.reservationId, A, { action: 'undo-checkin', stayIds: [id], reason: 'Wrong guest', expectedVersion: c.version });
    await undo(id); assert.deepEqual(strip(await state(b.reservationId)), strip(before)); await assert.rejects(() => undo(id), /no early arrival to undo/);
    await prisma.room.update({ where: { roomId: r.roomId }, data: { housekeepingStatus: 'Clean' } }); await arrive(id, 'keepDeparture');
    await prisma.reservationRoom.update({ where: { reservationRoomId: id }, data: { checkInDate: day(-1) } }); await assert.rejects(() => undo(id), /on the day it was made/); await prisma.reservationRoom.update({ where: { reservationRoomId: id }, data: { checkInDate: day(0) } });
    const rq = await prisma.correctionRequest.create({ data: { propertyId: hotel.propertyId, reservationId: b.reservationId, requestedBy: desk.userId, action: 'refund', input: { amount: 1 }, expectedVersion: 'x', status: 'Completed' } });
    const pay = await prisma.payment.create({ data: { reservationId: b.reservationId, propertyId: hotel.propertyId, amount: 1, paymentMethod: 'Cash' } });
    const rf = await prisma.refund.create({ data: { requestId: rq.requestId, propertyId: hotel.propertyId, reservationId: b.reservationId, paymentId: pay.paymentId, amount: 1, method: 'Cash', returnedByName: 'Staff desk', returnedAt: new Date() } });
    await assert.rejects(() => undo(id), /refund was recorded after/);
    await prisma.refund.delete({ where: { refundId: rf.refundId } }); await prisma.payment.delete({ where: { paymentId: pay.paymentId } });
    const target = await newRoom(); const t = await correctBooking(b.reservationId, A, { action: 'transfer', stayId: id, targetRoomId: target.roomId, reason: 'Room change', preview: true }); await correctBooking(b.reservationId, A, { action: 'transfer', stayId: id, targetRoomId: target.roomId, reason: 'Room change', expectedVersion: t.version }); await assert.rejects(() => undo(id), /moved to another room/);
    await assert.rejects(() => checkoutBooking(b.reservationId, A), /Outstanding balance/);
    await transitionStay(id, 'CheckedOut', A, { overrideReason: 'Guest will pay later' });
    console.log('13 ok: undo limits, undo after normal undo check-in, and checkout rules unchanged');
    console.log('\nAll early-arrival checks passed.');
  } finally {
    const ids = [hotel.propertyId, other.propertyId], where = { propertyId: { in: ids } };
    await prisma.auditLog.deleteMany({ where: { OR: [where, { userId: { in: userIds } }] } });
    await prisma.refund.deleteMany({ where }); await prisma.correctionRequest.deleteMany({ where });
    await prisma.payment.deleteMany({ where: { reservation: where } }); await prisma.reservation.deleteMany({ where });
    await prisma.room.deleteMany({ where }); await prisma.roomType.deleteMany({ where }); await prisma.propertyGuest.deleteMany({ where });
    await prisma.user.deleteMany({ where: { userId: { in: userIds } } }); await prisma.property.deleteMany({ where });
    await prisma.$disconnect();
  }
}
main().catch(e => { console.error(e); process.exit(1); });
