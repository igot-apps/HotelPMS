// Corrections that change what was booked: the price of a room, its arrival date, one room cancelled, one room added.
// Runs inside correctBookingInTransaction (booking locked, version checked, audited there).
import { availableInventory, audit, dateOnly, derive, hotelToday, lockRooms, money, noConflict, shortDate } from './recovery.service';
import { bookingSpan } from './early-arrival.service';
import { refundState } from './refund.service';
import { hotelIsNonRefundable } from './refund-policy';
import { overdueOccupancyClause } from './stay-timing';
import { chargeBase, nightsBetween, priceScale, repriceStays, roomsTotal, stayCharge } from './stay-pricing';

export const BOOKING_CHANGES = ['correct-price', 'change-arrival', 'cancel-room', 'add-room'];
const day = (value: unknown, message: string) => {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || '')) || Number.isNaN(date.getTime()) || dateOnly(date) !== value) throw new Error(message);
  return date;
};
export const validRate = (value: unknown) => {
  const rate = Number(value);
  if (!Number.isFinite(rate) || rate <= 0 || rate > 99999999 || money(rate) !== rate) throw new Error('Room price must be a positive amount with at most two decimal places.');
  return rate;
};
const gh = (value: number) => `GHS ${money(value).toFixed(2)}`;

// Save the new total and what it means for money to return, from the booking as it now stands.
export async function settleTotal(tx: any, id: string, totalAmount: number, propertyId: number, data: any = {}) {
  await tx.reservation.update({ where: { reservationId: id }, data: { totalAmount, ...data } });
  const now = await tx.reservation.findUniqueOrThrow({ where: { reservationId: id }, include: { payments: true, refunds: true } });
  await tx.reservation.update({ where: { reservationId: id }, data: await refundState(tx, now, propertyId) });
}

export async function changeBooking(tx: any, actor: any, res: any, input: any, stays: any[], result: any, preview: boolean) {
  const id = res.reservationId;
  if (!['Confirmed', 'InHouse'].includes(res.status)) throw new Error('Only a confirmed or in-house booking can be changed this way.');
  if (res.totalAmount === null || !Number.isFinite(Number(res.totalAmount))) throw new Error('The booking total must be reconciled first.');
  const open = await tx.correctionRequest.findFirst({ where: { reservationId: id, action: 'refund', status: { in: ['Pending', 'Approved'] } } });
  if (open) throw new Error('This booking has an open refund request. Complete or withdraw it first.');
  const stay = stays[0];
  const today = await hotelToday(tx, actor.propertyId);
  const figures = (totalAmount: number) => Object.assign(result, { oldTotal: money(res.totalAmount), newTotal: totalAmount, credit: Math.max(0, money(Number(res.amountPaid) - totalAmount)), balanceDue: Math.max(0, money(totalAmount - Number(res.amountPaid))) });

  if (input.action === 'correct-price') {
    if (!['Reserved', 'CheckedIn'].includes(stay.status)) throw new Error('The price can only be changed before the room is checked out.');
    const rate = validRate(input.newPrice);
    const old = Number(stay.agreedPricePerNight);
    if (rate === old) throw new Error('The price is unchanged.');
    // Every night takes the new price, so an earlier room change's hold on used nights is cleared.
    const { totalAmount } = repriceStays(res, new Map([[stay.reservationRoomId, { agreedPricePerNight: rate, usedNightsAdjustment: 0 }]]));
    figures(totalAmount);
    result.oldPrice = old; result.newPrice = rate; result.listPrice = stay.listPricePerNight === null ? null : Number(stay.listPricePerNight);
    result.summary = `price per night ${gh(old)} to ${gh(rate)}`;
    result.message = `Change the price for every night of this room's stay from ${gh(old)} to ${gh(rate)}. Payments are not changed.`;
    if (preview) return;
    await tx.reservationRoom.update({ where: { reservationRoomId: stay.reservationRoomId }, data: { agreedPricePerNight: rate, usedNightsAdjustment: 0 } });
    await settleTotal(tx, id, totalAmount, actor.propertyId);
    return;
  }

  if (input.action === 'change-arrival') {
    if (stays.some(s => s.status !== 'Reserved')) throw new Error('Only a room that is not checked in yet can have its arrival date changed. Undo the check-in first if it was a mistake.');
    const from = day(input.newCheckInDate, 'Choose a valid arrival date.');
    if (dateOnly(from) < today) throw new Error('The arrival date cannot be in the past.');
    const keepNights = input.option === 'keepNights';
    if (input.option !== undefined && input.option !== '' && !['keepNights', 'keepDeparture'].includes(input.option)) throw new Error('Choose to keep the departure date or the number of nights.');
    const changes = new Map<number, any>();
    for (const s of stays) {
      if (dateOnly(s.checkInDate) === dateOnly(from)) throw new Error(`Room ${s.roomNumberSnapshot || ''} already arrives on that date.`);
      const to = keepNights ? new Date(s.checkOutDate.getTime() + from.getTime() - s.checkInDate.getTime()) : s.checkOutDate;
      if (to <= from) throw new Error('The new arrival must be before the departure date. Choose to keep the number of nights instead.');
      changes.set(s.reservationRoomId, { checkInDate: from, checkOutDate: to });
    }
    let penalty = 0;
    if (!keepNights && stays.some(s => from > s.checkInDate)) { // fewer nights: the same hotel rule as shortening a stay
      const policy = await tx.property.findUnique({ where: { propertyId: actor.propertyId }, select: { allowEarlyDepartureChargeReduction: true, earlyDepartureChargeReductionPenaltyPercent: true } });
      if (policy?.allowEarlyDepartureChargeReduction === false) throw new Error("Your hotel's policy keeps the original booking charges, so nights cannot be removed. Keep the number of nights instead.");
      penalty = Number(policy?.earlyDepartureChargeReductionPenaltyPercent ?? 0);
    }
    await lockRooms(tx, stays.map(s => s.roomId).filter((roomId: any) => roomId !== null));
    for (const s of stays) {
      const next = changes.get(s.reservationRoomId);
      await availableInventory(tx, s.roomId, actor.propertyId);
      await noConflict(tx, s.roomId, s.reservationRoomId, next.checkInDate, next.checkOutDate);
    }
    const { revised, totalAmount, penaltyKept } = repriceStays(res, changes, penalty);
    figures(totalAmount);
    const first = changes.get(stay.reservationRoomId);
    if (penaltyKept > 0) Object.assign(result, { penaltyPercent: penalty, penaltyKept });
    result.summary = `arrival ${shortDate(stay.checkInDate)} to ${shortDate(from)}, departure ${shortDate(stay.checkOutDate)} to ${shortDate(first.checkOutDate)}`;
    result.message = `New stay: ${dateOnly(from)} to ${dateOnly(first.checkOutDate)} (${nightsBetween(from, first.checkOutDate)} night(s)). ${keepNights ? 'The number of nights and the charges stay the same.' : 'Nights are added or removed at the agreed price.'}${penaltyKept > 0 ? ` Hotel policy keeps ${gh(penaltyKept)} of the removed nights.` : ''}`;
    if (preview) return;
    for (const s of stays) {
      const next = changes.get(s.reservationRoomId);
      const shifted = s.originalCheckOutDate && keepNights ? new Date(s.originalCheckOutDate.getTime() + next.checkInDate.getTime() - s.checkInDate.getTime()) : s.originalCheckOutDate;
      await tx.reservationRoom.update({ where: { reservationRoomId: s.reservationRoomId }, data: { ...next, originalCheckInDate: null, originalCheckOutDate: shifted && shifted > next.checkInDate ? shifted : null,
        earlyDeparturePenalty: revised.find((r: any) => r.reservationRoomId === s.reservationRoomId).earlyDeparturePenalty } });
    }
    await settleTotal(tx, id, totalAmount, actor.propertyId, bookingSpan(revised));
    return;
  }

  if (input.action === 'cancel-room') {
    if (stay.status !== 'Reserved') throw new Error('Only a room that is not checked in can be cancelled. For a room in use, use Check out.');
    const others = res.reservationRooms.filter((r: any) => r !== stay && ['Reserved', 'CheckedIn', 'CheckedOut'].includes(r.status));
    if (!others.length) throw new Error('This is the last room on the booking. Use Cancel booking instead.');
    if (stay.roomId !== null) await lockRooms(tx, [stay.roomId]);
    const scale = priceScale(res);
    const reduced = money(roomsTotal(res) - stayCharge(stay) * scale + Number(res.extrasTotal || 0));
    // A non-refundable hotel keeps money already paid for the room, but never charges for what was not paid.
    const nonRefundable = await hotelIsNonRefundable(tx, actor.propertyId);
    const totalAmount = nonRefundable ? Math.min(money(res.totalAmount), Math.max(reduced, money(res.amountPaid))) : reduced;
    const kept = money(totalAmount - reduced);
    figures(totalAmount);
    Object.assign(result, { paidOnBooking: money(res.amountPaid), keptByPolicy: kept, summary: `Room ${stay.roomNumberSnapshot || ''} cancelled, total ${gh(Number(res.totalAmount))} to ${gh(totalAmount)}`,
      message: `Cancel this room only. The other room(s) stay booked and the room becomes free for these dates.${kept > 0 ? ` The hotel does not refund cancellations, so ${gh(kept)} already paid for it is kept.` : ''}` });
    if (preview) return;
    const removed = await tx.reservationRoom.update({ where: { reservationRoomId: stay.reservationRoomId }, data: { status: 'Cancelled', removedAt: new Date(), removedBy: actor.userId, earlyDeparturePenalty: kept > 0 && scale > 0 ? money(kept / scale) : 0 } });
    await settleTotal(tx, id, totalAmount, actor.propertyId, bookingSpan(res.reservationRooms.map((r: any) => r === stay ? removed : r)));
    await derive(tx, id);
    const after = await tx.reservation.findUniqueOrThrow({ where: { reservationId: id } });
    // Everyone else already left: the booking closes now, so money still owed must show as owed after checkout.
    if (after.status === 'Completed' && result.balanceDue > 0.009) await audit(tx, actor, id, 'CreditCheckoutApproved', result.reason, { status: res.status }, { status: after.status, via: 'room-cancelled', balanceDue: result.balanceDue });
    return;
  }

  // add-room
  const from = input.newCheckInDate ? day(input.newCheckInDate, 'Choose a valid arrival date.') : new Date(Math.max(res.checkInDate.getTime(), Date.parse(`${today}T00:00:00Z`)));
  const to = input.newCheckOutDate ? day(input.newCheckOutDate, 'Choose a valid departure date.') : res.checkOutDate;
  if (dateOnly(from) < today || to <= from) throw new Error('Arrival cannot be in the past and departure must be after arrival.');
  const roomId = Number(input.targetRoomId);
  if (!Number.isSafeInteger(roomId) || roomId < 1) throw new Error('Choose a room to add.');
  await lockRooms(tx, [roomId]);
  const room = await availableInventory(tx, roomId, actor.propertyId);
  const same = res.reservationRooms.find((r: any) => r.roomId === roomId);
  if (same && !(same.status === 'Cancelled' && same.removedAt)) throw new Error('This room is already on this booking.');
  await noConflict(tx, roomId, 0, from, to);
  const zone = (await tx.property.findUnique({ where: { propertyId: actor.propertyId }, select: { timezone: true } }))?.timezone || 'Africa/Accra';
  const overdue = overdueOccupancyClause(from, zone);
  if (overdue && await tx.reservationRoom.findFirst({ where: { roomId, ...overdue } as any })) throw new Error('This room still has a checked-in guest past their departure date. Check them out or verify their departure first.');
  const list = Number(room.roomType.basePrice);
  const rate = input.newPrice === undefined || input.newPrice === '' ? validRate(list) : validRate(input.newPrice);
  const scale = chargeBase(res.reservationRooms) > 0 ? priceScale(res) : 1;
  const added = money(rate * nightsBetween(from, to) * scale);
  const totalAmount = money(Number(res.totalAmount) + added);
  figures(totalAmount);
  Object.assign(result, { roomLabel: `Room ${room.roomNumber}`, roomLabels: [`Room ${room.roomNumber}`], newPrice: rate, listPrice: list, addedAmount: added,
    summary: `Room ${room.roomNumber} added, ${shortDate(from)} to ${shortDate(to)}, ${gh(rate)} a night${rate !== list ? ` (list ${gh(list)})` : ''}`,
    message: `Add Room ${room.roomNumber} from ${dateOnly(from)} to ${dateOnly(to)} at ${gh(rate)} a night${rate !== list ? ` instead of ${gh(list)}` : ''}. ${gh(added)} is added to the booking total.` });
  if (preview) return;
  if (same) await tx.reservationRoom.update({ where: { reservationRoomId: same.reservationRoomId }, data: { roomId: null } }); // one row per room; the cancelled row keeps its room number
  const created = await tx.reservationRoom.create({ data: { reservationId: id, roomId, roomTypeId: room.roomTypeId, checkInDate: from, checkOutDate: to, agreedPricePerNight: rate, listPricePerNight: list, roomNumberSnapshot: room.roomNumber, roomTypeNameSnapshot: room.roomType.typeName } });
  result.stayIds = [created.reservationRoomId];
  await settleTotal(tx, id, totalAmount, actor.propertyId, bookingSpan([...res.reservationRooms, created]));
  await derive(tx, id);
}
