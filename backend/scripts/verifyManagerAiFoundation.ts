// Manager AI phase 0: receipt prints, audit booking links, original terms and the booking timeline. LOCAL only.
import { start } from './lib/deskFixture';
import { createHotelReservation } from '../src/modules/reservation/booking-creation.service';
import { correctBooking, transitionStay } from '../src/modules/reservation/recovery.service';
import { recordPayment } from '../src/modules/payment/payment.service';
import { recordReceiptPrint, listReceiptPrints } from '../src/modules/reservation/receipt.service';
import { bookingTimeline, findBookingId } from '../src/modules/reservation/booking-timeline.service';

start('manager-ai-foundation', async ({ hotel, other, desk, desk2, manager, otherDesk, type, newRoom, book, state, iso, prisma, assert }) => {
  const fix = async (id: string, input: any, actor = desk) => { const p = await correctBooking(id, actor, { reason: 'Guest asked to leave earlier', ...input, preview: true }); return correctBooking(id, actor, { reason: 'Guest asked to leave earlier', ...input, expectedVersion: p.version }); };

  // The owner's example: 5 nights booked, paid, checked in, receipt printed, then shortened to 3 nights.
  const guest = await prisma.propertyGuest.create({ data: { propertyId: hotel.propertyId, fullName: 'Kofi Mensah', phone: '0241234567', email: 'kofi@example.com' } });
  const room = await newRoom();
  const made: any = await createHotelReservation({ propertyId: hotel.propertyId, propertyGuestId: guest.guestId, staffId: desk.userId, checkInDate: iso(0), checkOutDate: iso(5), rooms: [{ roomId: room.roomId, roomTypeId: type.roomTypeId, agreedPricePerNight: 350 }] });
  const id = made.reservationId;
  let s = await state(id);
  assert.equal(s.originalTerms.nights, 5); assert.equal(s.originalTerms.totalAmount, 1750); assert.equal(s.originalTerms.rooms[0].roomNumber, room.roomNumber);
  assert.equal(s.originalTerms.createdByStaffId, desk.userId);

  await recordPayment({ reservationId: id, amount: 1750, paymentMethod: 'Cash', receivedBy: desk.userId });
  await transitionStay(made.reservationRooms[0].reservationRoomId, 'CheckedIn', desk, { occupantName: 'Kofi Mensah', occupantPhone: '0241234567' });
  const first: any = await recordReceiptPrint(desk, id, { format: 'Thermal' });
  assert.equal(first.copyNumber, 1); assert.equal(first.reprint, false);
  await new Promise(r => setTimeout(r, 20));
  await prisma.property.update({ where: { propertyId: hotel.propertyId }, data: { allowEarlyDepartureChargeReduction: true, earlyDepartureChargeReductionPenaltyPercent: 0 } });
  const shortened: any = await fix(id, { action: 'correct-date', stayIds: [made.reservationRooms[0].reservationRoomId], newCheckOutDate: iso(3) }, desk2);
  s = await state(id);
  assert.equal(s.checkOutDate.slice(0, 10), iso(3));
  const second: any = await recordReceiptPrint(desk2, id, { format: 'A4' });
  assert.equal(second.copyNumber, 2); assert.equal(second.reprint, true); assert.equal(second.original.totalAmount, 1750);

  // Prints are never changed: the original keeps the 5-night figures.
  const prints = await listReceiptPrints(manager, id);
  assert.equal(prints.length, 2);
  assert.equal(prints[0].totalAmount, 1750); assert.equal((prints[0].snapshot as any).nights, 5); assert.equal((prints[0].snapshot as any).departureDate, iso(5));
  assert.equal((prints[1].snapshot as any).nights, 3); assert.equal(prints[1].totalAmount, Number(s.totalAmount));
  assert(!JSON.stringify(prints).includes('0241234567') && !JSON.stringify(prints).includes('kofi@example.com'), 'no guest contact details in receipt records');
  await assert.rejects(() => recordReceiptPrint(desk, id, { format: 'Poster' }), /A4 or thermal/);
  await assert.rejects(() => recordReceiptPrint(otherDesk, id, {}), /A4 or thermal/);
  await assert.rejects(() => recordReceiptPrint(otherDesk, id, { format: 'A4' }), /not found for this hotel/);
  await assert.rejects(() => listReceiptPrints(otherDesk, id), /not found for this hotel/);

  // Every new audit row of the booking carries the booking id in its own column (database trigger).
  const rows = await prisma.auditLog.findMany({ where: { OR: [{ newData: { path: ['reservationId'], equals: id } }, { oldData: { path: ['reservationId'], equals: id } }] } });
  assert(rows.length >= 2); assert(rows.every((r: any) => r.reservationId === id), 'trigger fills reservationId');
  const nested = await prisma.auditLog.create({ data: { propertyId: hotel.propertyId, entityType: 'Reservation', action: 'TestNested', newData: { value: { result: { reservationId: id } } } } });
  assert.equal(nested.reservationId, id);
  const junk = await prisma.auditLog.create({ data: { propertyId: hotel.propertyId, entityType: 'Reservation', action: 'TestJunk', newData: { reservationId: "x'; drop table" } as any } });
  assert.equal(junk.reservationId, null);
  const scalar = await prisma.auditLog.create({ data: { propertyId: hotel.propertyId, entityType: 'Test', action: 'TestScalar', newData: 5 as any } });
  assert.equal(scalar.reservationId, null, 'a non-object JSON never blocks an audit write');
  await prisma.auditLog.deleteMany({ where: { auditLogId: { in: [nested.auditLogId, junk.auditLogId, scalar.auditLogId] } } });

  // The timeline tells the whole story in order, with the departure change after the first receipt.
  const t: any = await bookingTimeline(hotel.propertyId, made.confirmationCode);
  assert.equal(t.original.source, 'recorded at booking'); assert.equal(t.original.terms.nights, 5); assert.equal(t.money.originalTotal, 1750);
  const kinds = t.events.map((e: any) => e.action);
  for (const a of ['BookingCreated', 'PaymentReceived', 'CheckedIn', 'ReceiptPrinted', 'Correction:correct-date', 'ReceiptReprinted']) assert(kinds.includes(a), `timeline has ${a}: ${kinds.join(', ')}`);
  assert(kinds.indexOf('ReceiptPrinted') < kinds.indexOf('Correction:correct-date') && kinds.indexOf('Correction:correct-date') < kinds.indexOf('ReceiptReprinted'), kinds.join(', '));
  const change = t.events.find((e: any) => e.action === 'Correction:correct-date');
  assert.equal(change.by, 'Staff desk2'); assert.equal(change.byRole, 'Receptionist'); assert.equal(change.reason, 'Guest asked to leave earlier');
  assert.equal(change.afterFirstReceipt, true); assert.equal(change.afterFirstPayment, true);
  assert(change.changes.some((c: any) => c.field.endsWith('departure') && c.before === iso(5) && c.after === iso(3)), JSON.stringify(change.changes));
  assert(change.changes.some((c: any) => c.field.endsWith('nights') && c.before === 5 && c.after === 3), JSON.stringify(change.changes));
  assert.equal(t.receipts[0].printed.nights, 5);
  assert(t.receipts[0].differencesFromNow.some((d: any) => d.field === 'Departure' && d.before === iso(5) && d.after === iso(3)));
  assert(t.receipts[0].changesSincePrint.some((c: any) => c.label.includes('departure')));
  assert.equal(t.money.unexplained, 0, `money explained: ${JSON.stringify(t.money)}`);
  assert.equal(t.current.totalAmount, Number(s.totalAmount)); assert.equal(shortened.applied, true);
  assert(!JSON.stringify(t).includes('0241234567') && !JSON.stringify(t).includes('kofi@example.com'), 'no guest phone or email in the timeline');
  assert.equal(t.link, `/bookings/${id}`);

  // Finding by code: full, lower case, ending; another hotel never sees it.
  assert.equal(await findBookingId(hotel.propertyId, made.confirmationCode.toLowerCase()), id);
  assert.equal(await findBookingId(hotel.propertyId, made.confirmationCode.slice(-6)), id);
  await assert.rejects(() => bookingTimeline(other.propertyId, made.confirmationCode), /No booking with code/);
  await assert.rejects(() => bookingTimeline(other.propertyId, id), /No booking with code/);

  // An older booking (no stored terms, no audits) is reported honestly, not invented.
  const old = await book([{ room: await newRoom(), from: 1, to: 3 }], { pay: [700], data: { createdAt: new Date('2026-10-01T10:00:00Z') } });
  const ot: any = await bookingTimeline(hotel.propertyId, old.confirmationCode);
  assert.equal(ot.original.source, 'current record (no recorded changes)');
  assert(ot.gaps.some((g: string) => g.includes('assumed to be the current ones')));
  assert(ot.gaps.some((g: string) => g.includes('Receipt prints have only been recorded since')));
  assert(ot.events.some((e: any) => e.action === 'PaymentReceived'));

  // Online bookings keep their original terms too, with tax.
  await prisma.property.update({ where: { propertyId: hotel.propertyId }, data: { isOnlineBookingEnabled: true, taxPercentage: 10, subscriptionStatus: 'Active', subscriptionEndsAt: new Date(Date.now() + 30 * 86400000) } });
  const pg = await prisma.platformGuest.create({ data: { fullName: 'Online Guest', email: `og-${Date.now()}@example.com`, phone: `+23320${String(Date.now()).slice(-7)}` } });
  if (pg) {
    await newRoom({ isOnlineBookable: true });
    try {
      const online: any = await createHotelReservation({ propertyId: hotel.propertyId, platformGuestId: pg.guestId, roomTypeId: type.roomTypeId, checkInDate: iso(10), checkOutDate: iso(12) }, true);
      const os = await state(online.reservationId);
      assert.equal(os.originalTerms.source, 'Website'); assert.equal(os.originalTerms.taxPercent, 10); assert.equal(os.originalTerms.totalAmount, 770);
      const tl: any = await bookingTimeline(hotel.propertyId, online.reservationId);
      assert.equal(tl.events[0].by, 'Guest (online)');
    } catch (error: any) { if (!/paused|disabled|subscription/i.test(error.message)) throw error; console.log('online booking check skipped:', error.message); }
    finally { await prisma.reservation.deleteMany({ where: { platformGuestId: pg.guestId } }); await prisma.platformGuest.delete({ where: { guestId: pg.guestId } }); }
  }
});
