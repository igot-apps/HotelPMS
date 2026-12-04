// Entering a guest who arrived before today: after midnight, or yesterday and not typed in. The booking, the
// check-in, any payment and (for a guest who already left) the check-out are saved in ONE transaction.
// Only one day back. Nights are charged from the real arrival date; money counts on the day it is entered.
import { randomUUID } from 'node:crypto';
import { atomic, audit, Actor, availableInventory, dateOnly, derive, hotelToday, lockRooms, money, noConflict, reasonText } from './recovery.service';
import { atProperty } from '../../shared/utils/property-access';
import { confirmOccupant, occupantDetails } from './occupant.service';
import { hotelWallTime, overdueOccupancyClause } from './stay-timing';
import { nightsBetween } from './stay-pricing';
import { normalizePropertyGuestPhone } from '../guest/guest.service';
import { validRate } from './booking-changes';
import { originalTerms } from './booking-creation.service';

const DAY = 86_400_000;
const CUT_OFF = '06:00';
const fail = (message: string, code = 'LATE_ENTRY_BLOCKED', details?: unknown) => Object.assign(new Error(message), { statusCode: 409, code, details });
// "2026-12-03T22:15" as the hotel's clock showed it.
export function hotelMoment(value: unknown, zone: string, label: string) {
  if (!/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(String(value || '')) || Number.isNaN(Date.parse(`${value}:00Z`))) throw new Error(`Enter a valid ${label} date and time.`);
  const [date, time] = String(value).split('T');
  return hotelWallTime(date!, time!, zone);
}

export async function enterLateStay(actor: Actor, input: any) {
  const reason = reasonText(input.reason);
  const occupant = occupantDetails(input.guestName, input.guestPhone);
  const rate = validRate(input.agreedPricePerNight);
  return atomic(async tx => {
    const user = await tx.user.findFirst({ where: { userId: actor.userId, ...atProperty(actor.propertyId), isActive: true }, include: { role: true } });
    if (!user || !['Manager', 'Receptionist'].includes(user.role.roleName)) throw Object.assign(new Error('Front desk staff required.'), { statusCode: 403 });
    const hotel = await tx.property.findUnique({ where: { propertyId: actor.propertyId } });
    if (!hotel?.isActive || hotel.status !== 'Active') throw new Error('Hotel is not active.');
    const zone = hotel.timezone || 'Africa/Accra';
    const now = new Date();
    const todayText = await hotelToday(tx, actor.propertyId);
    const today = new Date(`${todayText}T00:00:00Z`), yesterday = new Date(today.getTime() - DAY);
    const finished = Boolean(input.departedAt);
    const arrivedAt = hotelMoment(input.arrivedAt, zone, 'arrival');
    const departedAt = finished ? hotelMoment(input.departedAt, zone, 'departure') : null;
    if (arrivedAt > now || (departedAt && departedAt > now)) throw new Error('The times cannot be in the future.');
    if (departedAt && departedAt <= arrivedAt) throw new Error('The departure time must be after the arrival time.');
    // The first night is the hotel day before midnight; arrivals up to 6 in the morning belong to it.
    const cutOff = hotelWallTime(todayText, CUT_OFF, zone);
    if (arrivedAt < hotelWallTime(dateOnly(yesterday), CUT_OFF, zone)) throw new Error('A stay can be entered late by one day at most.');
    if (arrivedAt >= cutOff) throw new Error('This guest arrived today. Use New booking.');
    const afterMidnight = now < cutOff;
    const to = finished ? today : new Date(`${input.checkOutDate}T00:00:00Z`);
    if (Number.isNaN(to.getTime()) || (!finished && dateOnly(to) !== input.checkOutDate) || to < today) throw new Error('Choose a departure date of today or later.');

    const roomId = Number(input.roomId);
    if (!Number.isSafeInteger(roomId) || roomId < 1) throw new Error('Choose a room.');
    await lockRooms(tx, [roomId]);
    const room = await availableInventory(tx, roomId, actor.propertyId);
    const list = Number(room.roomType.basePrice);
    const priceReason = typeof input.priceReason === 'string' ? input.priceReason.trim() : '';
    if (rate !== list && (priceReason.length < 5 || priceReason.length > 300)) throw Object.assign(new Error(`The price differs from the hotel price (GHS ${list.toFixed(2)}). Enter why it was agreed (at least 5 characters).`), { code: 'PRICE_REASON' });
    const overdue = overdueOccupancyClause(yesterday, zone);
    if (overdue && await tx.reservationRoom.findFirst({ where: { roomId, ...overdue } as any })) throw fail('This room still has a checked-in guest past their departure date. Check them out first.');
    await noConflict(tx, roomId, 0, yesterday, to, !finished);
    // Nobody else may have been in the room at that time.
    const until = departedAt || now;
    const inUse = await tx.reservationRoom.findFirst({ where: { roomId, actualCheckIn: { lt: until }, OR: [{ actualCheckOut: null, status: 'CheckedIn' }, { status: 'CheckedOut', actualCheckOut: { gt: arrivedAt } }] }, include: { reservation: { select: { confirmationCode: true } } } });
    if (inUse) throw fail(`Another guest (${inUse.reservation.confirmationCode}) was in this room at that time. Check the room and the times.`);
    if (!finished && room.operationalStatus === 'Occupied') throw fail('This room is marked as occupied.');
    const unclean = !finished && !['Clean', 'Inspected'].includes(room.housekeepingStatus);
    if (unclean && input.uncleanRoomConfirmed !== true) throw fail(`Room ${room.roomNumber} needs cleaning. Confirm to check the guest in anyway.`, 'ROOM_NOT_CLEAN', { roomNumber: room.roomNumber, housekeepingStatus: room.housekeepingStatus });

    const total = money(rate * nightsBetween(yesterday, to));
    const paying = input.payment?.amount === undefined || input.payment?.amount === '' ? 0 : Number(input.payment.amount);
    if (!Number.isFinite(paying) || paying < 0 || money(paying) !== paying || paying > total) throw new Error(`The payment must be between zero and the total of GHS ${total.toFixed(2)}.`);
    if (paying > 0 && !['Cash', 'Card', 'MobileMoney'].includes(input.payment.method)) throw new Error('Choose Cash, Card or Mobile Money.');
    const balanceDue = money(total - paying);
    if (finished && balanceDue > 0.009 && input.owingConfirmed !== true) throw fail(`GHS ${balanceDue.toFixed(2)} is not paid. Confirm to save the stay as left with money owed.`, 'BALANCE_OWING', { balanceDue });

    const phone = normalizePropertyGuestPhone(occupant.occupantPhone);
    const guest = (phone && await tx.propertyGuest.findFirst({ where: { propertyId: actor.propertyId, phone } }))
      || await tx.propertyGuest.create({ data: { propertyId: actor.propertyId, fullName: occupant.occupantName, phone } });
    const created = await tx.reservation.create({ data: {
      propertyId: actor.propertyId, propertyGuestId: guest.guestId, staffId: actor.userId, source: 'Walk-in', checkInDate: yesterday, checkOutDate: to, status: 'Confirmed',
      notes: '', guestNameSnapshot: occupant.occupantName, guestPhoneSnapshot: phone, totalAmount: total, amountPaid: paying, confirmationCode: `RES-${randomUUID().slice(0, 12).toUpperCase()}`,
      enteredLate: finished || !afterMidnight,
      originalTerms: originalTerms({ source: 'Walk-in', staffId: actor.userId, checkInDate: yesterday, checkOutDate: to, totalAmount: total, taxPercent: 0, amountPaidAtCreation: paying, enteredLate: finished || !afterMidnight,
        rooms: [{ roomId, roomNumberSnapshot: room.roomNumber, roomTypeNameSnapshot: room.roomType.typeName, agreedPricePerNight: rate, listPricePerNight: list }], priceReason: rate !== list ? priceReason : null }),
      reservationRooms: { create: [{ roomId, roomTypeId: room.roomTypeId, checkInDate: yesterday, checkOutDate: to, agreedPricePerNight: rate, listPricePerNight: list, roomNumberSnapshot: room.roomNumber, roomTypeNameSnapshot: room.roomType.typeName }] },
    }, include: { reservationRooms: true } });
    const stay = created.reservationRooms[0];
    const duplicates = finished ? {} : await confirmOccupant(tx, actor.propertyId, stay, occupant, input.duplicateOccupantConfirmation, true);
    if (paying > 0) await tx.payment.create({ data: { reservationId: created.reservationId, propertyId: actor.propertyId, amount: paying, paymentMethod: input.payment.method, gatewayReference: input.payment.reference || null, receivedBy: actor.userId, status: 'Completed', notes: 'Payment for a stay entered late' } });
    await tx.auditLog.create({ data: { propertyId: actor.propertyId, userId: actor.userId, entityType: 'Reservation', action: 'BookingCreated',
      newData: { reservationId: created.reservationId, source: 'Walk-in', amount: total, roomNumbers: [room.roomNumber], ...(rate !== list ? { priceReason, reason: priceReason, agreedPrices: [{ roomNumber: room.roomNumber, listPrice: list, agreedPrice: rate }] } : {}) } } });
    const updated = await tx.reservationRoom.update({ where: { reservationRoomId: stay.reservationRoomId }, data: { ...occupant, status: finished ? 'CheckedOut' : 'CheckedIn', actualCheckIn: arrivedAt, actualCheckOut: departedAt } });
    if (!finished) {
      await tx.room.update({ where: { roomId }, data: { operationalStatus: 'Occupied', ...(unclean ? { housekeepingStatus: 'Clean' } : {}) } });
      if (unclean) await tx.auditLog.create({ data: { propertyId: actor.propertyId, userId: actor.userId, entityType: 'Room', action: 'HousekeepingStatusChanged', oldData: { roomId, status: room.housekeepingStatus },
        newData: { roomId, propertyId: actor.propertyId, status: 'Clean', reason: 'Staff confirmed the room was ready during a late entry', reservationId: created.reservationId } } });
    } else if (room.operationalStatus === 'Available' && room.housekeepingStatus !== 'Dirty') {
      // The guest has left; nobody has the room now, so it needs cleaning.
      await tx.room.update({ where: { roomId }, data: { housekeepingStatus: 'Dirty', cleaningStartedById: null, cleaningStartedAt: null } });
      await tx.auditLog.create({ data: { propertyId: actor.propertyId, userId: actor.userId, entityType: 'Room', action: 'HousekeepingStatusChanged', oldData: { roomId, status: room.housekeepingStatus },
        newData: { roomId, propertyId: actor.propertyId, status: 'Dirty', reason: 'Finished stay entered late', reservationId: created.reservationId } } });
    }
    await derive(tx, created.reservationId);
    const summary = `${occupant.occupantName}, ${dateOnly(yesterday)} to ${dateOnly(to)}, total GHS ${total.toFixed(2)}, paid GHS ${paying.toFixed(2)}`;
    await audit(tx, actor, created.reservationId, finished ? 'LateStayEntered' : 'LateArrivalEntered', reason, null, { ...updated, ...duplicates, summary, roomNumberSnapshot: room.roomNumber, arrivedAt, departedAt, afterMidnight, enteredAt: now, staffName: user.fullName });
    if (finished && balanceDue > 0.009) await audit(tx, actor, created.reservationId, 'CreditCheckoutApproved', reason, { status: 'Confirmed' }, { status: 'Completed', via: 'late-entry', balanceDue });
    return tx.reservation.findUniqueOrThrow({ where: { reservationId: created.reservationId }, include: { reservationRooms: true, payments: true } });
  });
}

// The time a guest really left, when check-out was pressed later (or earlier) than that. Charges never change.
export async function correctDepartureTime(tx: any, actor: Actor, stay: any, input: any, result: any, preview: boolean) {
  if (stay.status !== 'CheckedOut' || !stay.actualCheckOut || !stay.actualCheckIn) throw new Error('Choose a room that is already checked out.');
  const zone = (await tx.property.findUnique({ where: { propertyId: actor.propertyId }, select: { timezone: true } }))?.timezone || 'Africa/Accra';
  const at = hotelMoment(input.departedAt, zone, 'departure');
  if (at > new Date()) throw new Error('The departure time cannot be in the future.');
  if (at <= stay.actualCheckIn) throw new Error('The departure time must be after the guest checked in.');
  if (at.getTime() === stay.actualCheckOut.getTime()) throw new Error('This is already the recorded departure time.');
  if (stay.roomId !== null) {
    const next = await tx.reservationRoom.findFirst({ where: { roomId: stay.roomId, reservationRoomId: { not: stay.reservationRoomId }, actualCheckIn: { gte: stay.actualCheckIn, lt: at } }, include: { reservation: { select: { confirmationCode: true } } } });
    if (next) throw new Error(`The next guest (${next.reservation.confirmationCode}) was already in the room at that time.`);
  }
  const text = (value: Date) => value.toLocaleString('en-GB', { timeZone: zone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  Object.assign(result, { oldDepartedAt: stay.actualCheckOut, newDepartedAt: at, summary: `departure time ${text(stay.actualCheckOut)} to ${text(at)}`, message: `Change the recorded departure from ${text(stay.actualCheckOut)} to ${text(at)}. Charges, payments and the room status do not change.` });
  if (!preview) await tx.reservationRoom.update({ where: { reservationRoomId: stay.reservationRoomId }, data: { actualCheckOut: at } });
}
