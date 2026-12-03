// Early arrival: the guest is here before the booked arrival date. Staff choose to keep the departure date
// (extra nights at the agreed rate) or keep the number of nights (departure moves earlier, same total).
// The dates and the check-in are saved in ONE transaction: if any check fails, nothing changes.
// Payments are never created, edited or voided here. There is no approval step: the CanCheckInGuest
// permission, a reason and the audit log are the control.
import { Actor, atomic, audit, availableInventory, booking, checkInStay, correctionVersion, dateOnly, derive, hotelToday, lockRooms, money, noConflict, reasonText, releaseOccupiedRoom, shortDate } from './recovery.service';
import { netPaid, refundableAtHotel } from './refund.service';
import { hotelIsNonRefundable } from './refund-policy';

const DAY = 86_400_000;
const ACTION = 'Correction:early-arrival';
export const EARLY_OPTIONS = ['keepDeparture', 'keepNights'] as const;
export type EarlyOption = typeof EARLY_OPTIONS[number];
const fail = (message: string, code = 'EARLY_ARRIVAL_BLOCKED') => Object.assign(new Error(message), { statusCode: 409, code });
const midnight = (day: string) => new Date(`${day}T00:00:00.000Z`);
const nightsOf = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY);

// Adds only the chosen room's extra nights to the stored total, keeping the booking's original
// tax/adjustment ratio (same maths as extending a stay). No other room is ever re-priced.
export function earlyArrivalPlan(res: any, stay: any, today: string, option: EarlyOption) {
  const total = Number(res.totalAmount);
  if (res.totalAmount === null || !Number.isFinite(total) || total < 0) throw fail('The booking total must be reconciled before an early arrival.');
  const base = res.reservationRooms.filter((r: any) => r.status !== 'Cancelled')
    .reduce((sum: number, r: any) => sum + Number(r.agreedPricePerNight) * nightsOf(r.checkInDate, r.checkOutDate) + Number(r.earlyDeparturePenalty || 0), 0);
  if (base <= 0) throw fail('This booking needs financial reconciliation before an early arrival.');
  const checkInDate = midnight(today);
  const oldNights = nightsOf(stay.checkInDate, stay.checkOutDate);
  const checkOutDate = option === 'keepDeparture' ? stay.checkOutDate : new Date(checkInDate.getTime() + oldNights * DAY);
  const nights = nightsOf(checkInDate, checkOutDate);
  const addedNights = nights - oldNights;
  const addedAmount = addedNights > 0 ? money(Number(stay.agreedPricePerNight) * addedNights * (total / base)) : 0;
  return { option, checkInDate, checkOutDate, oldNights, nights, addedNights, addedAmount, totalAmount: money(total + addedAmount) };
}

// Booking dates always span its rooms: earliest arrival to latest departure (cancelled rooms ignored).
export function bookingSpan(rooms: any[]) {
  const live = rooms.filter(r => r.status !== 'Cancelled');
  return {
    checkInDate: new Date(Math.min(...live.map(r => r.checkInDate.getTime()))),
    checkOutDate: new Date(Math.max(...live.map(r => r.checkOutDate.getTime()))),
  };
}

// Credit the hotel can actually hand back (online payments are never refunded), as the refund rules see it.
function creditFields(res: any, totalAmount: number) {
  const refundDue = Math.max(0, Math.min(money(Number(res.amountPaid) - totalAmount), money(refundableAtHotel(res) / 100)));
  return { refundDue, refundStatus: refundDue > 0 ? 'Pending' : res.refundStatus === 'Processed' || res.refunds.length ? 'Processed' : 'None' };
}

async function load(tx: any, stayId: number, actor: Actor) {
  const initial = Number.isSafeInteger(stayId) && stayId > 0
    ? await tx.reservationRoom.findFirst({ where: { reservationRoomId: stayId, reservation: { propertyId: actor.propertyId } }, select: { reservationId: true } }) : null;
  if (!initial) throw Object.assign(new Error('Room booking not found for this hotel.'), { statusCode: 404 });
  const { res, user } = await booking(tx, initial.reservationId, actor);
  res.refunds = await tx.refund.findMany({ where: { reservationId: res.reservationId } });
  const stay = res.reservationRooms.find((r: any) => r.reservationRoomId === stayId);
  if (stay.roomId === null) throw fail('This stay has no room assigned.');
  await lockRooms(tx, [stay.roomId]);
  const room = await tx.room.findUnique({ where: { roomId: stay.roomId }, select: { roomNumber: true } });
  const today = await hotelToday(tx, actor.propertyId);
  return { res, user, stay, roomNumber: room?.roomNumber || stay.roomNumberSnapshot, today, version: `${today}|${correctionVersion(res)}` };
}
async function moneySettled(tx: any, res: any) {
  if (Math.abs(await netPaid(tx, res.reservationId) - Number(res.amountPaid)) > 0.01) throw fail('Payment history and booking balance differ. Reconcile them first.');
  const open = await tx.correctionRequest.findFirst({ where: { reservationId: res.reservationId, OR: [{ status: 'Pending' }, { action: 'refund', status: 'Approved' }] } });
  if (open) throw fail('This booking has an open refund or correction request. Complete or withdraw it first.');
}
const figures = (res: any, stay: any, total: number, paid: number) => ({
  room: { checkInDate: dateOnly(stay.checkInDate), checkOutDate: dateOnly(stay.checkOutDate), nights: nightsOf(stay.checkInDate, stay.checkOutDate), agreedPricePerNight: Number(stay.agreedPricePerNight),
    status: stay.status, roomId: stay.roomId, originalCheckInDate: stay.originalCheckInDate, originalCheckOutDate: stay.originalCheckOutDate, occupantName: stay.occupantName, occupantPhone: stay.occupantPhone },
  booking: { checkInDate: dateOnly(res.checkInDate), checkOutDate: dateOnly(res.checkOutDate), status: res.status },
  totalAmount: money(total), amountPaid: money(paid), balanceDue: Math.max(0, money(total - paid)), credit: Math.max(0, money(paid - total)),
  refundDue: money(res.refundDue), refundStatus: res.refundStatus,
});
// Every room and payment as it stood, so the earlier financial position can be rebuilt from the audit log.
const ledger = (res: any) => ({
  rooms: res.reservationRooms.map((r: any) => ({ reservationRoomId: r.reservationRoomId, roomNumber: r.roomNumberSnapshot, status: r.status, checkInDate: dateOnly(r.checkInDate), checkOutDate: dateOnly(r.checkOutDate), agreedPricePerNight: Number(r.agreedPricePerNight), earlyDeparturePenalty: Number(r.earlyDeparturePenalty || 0) })),
  payments: res.payments.map((p: any) => ({ paymentId: p.paymentId, amount: Number(p.amount), paymentMethod: p.paymentMethod, paymentDate: p.paymentDate, status: p.status, verifiedProvider: p.verifiedProvider, gatewayReference: p.gatewayReference, receivedBy: p.receivedBy })),
  refunds: res.refunds.map((r: any) => ({ refundId: r.refundId, paymentId: r.paymentId, amount: Number(r.amount), method: r.method, returnedAt: r.returnedAt })),
});

async function eligible(tx: any, context: any) {
  const { res, stay, today, roomNumber } = context;
  if (!['Confirmed', 'InHouse'].includes(res.status) || stay.status !== 'Reserved') throw fail('Early arrival is only for a reserved room on a confirmed booking.');
  if (dateOnly(stay.checkInDate) <= today) throw fail(`Room ${roomNumber} is already due for arrival. Use Check in.`);
  await moneySettled(tx, res);
}
async function roomFree(tx: any, actor: Actor, stay: any, plan: any) {
  await availableInventory(tx, stay.roomId, actor.propertyId);
  await noConflict(tx, stay.roomId, stay.reservationRoomId, plan.checkInDate, plan.checkOutDate, true);
}

export async function previewEarlyArrival(stayId: number, actor: Actor) {
  return atomic(async tx => {
    const context = await load(tx, stayId, actor);
    await eligible(tx, context);
    const { res, stay, today, version, roomNumber } = context;
    const room = await tx.room.findUniqueOrThrow({ where: { roomId: stay.roomId } });
    const options = [];
    for (const option of EARLY_OPTIONS) {
      const plan = earlyArrivalPlan(res, stay, today, option);
      let blocked: string | null = null;
      try { await roomFree(tx, actor, stay, plan); } catch (error: any) { if (error.code && error.code !== 'ROOM_CONFLICT') throw error; blocked = error.message; }
      options.push({ option, checkInDate: dateOnly(plan.checkInDate), checkOutDate: dateOnly(plan.checkOutDate), nights: plan.nights, addedNights: plan.addedNights, addedAmount: plan.addedAmount,
        totalAmount: plan.totalAmount, balanceDue: Math.max(0, money(plan.totalAmount - Number(res.amountPaid))), credit: Math.max(0, money(Number(res.amountPaid) - plan.totalAmount)), blocked });
    }
    return { version, roomNumber, today, housekeepingStatus: room.housekeepingStatus, roomCount: res.reservationRooms.filter((r: any) => r.status !== 'Cancelled').length,
      current: { checkInDate: dateOnly(stay.checkInDate), checkOutDate: dateOnly(stay.checkOutDate), nights: nightsOf(stay.checkInDate, stay.checkOutDate), agreedPricePerNight: Number(stay.agreedPricePerNight),
        totalAmount: money(res.totalAmount), amountPaid: money(res.amountPaid), balanceDue: Math.max(0, money(Number(res.totalAmount) - Number(res.amountPaid))) }, options };
  });
}

export async function confirmEarlyArrival(stayId: number, actor: Actor, input: any) {
  const reason = reasonText(input?.reason);
  if (!EARLY_OPTIONS.includes(input.option)) throw new Error('Choose how to handle the early arrival.');
  return atomic(async tx => {
    const context = await load(tx, stayId, actor);
    const { res, user, stay, today, version, roomNumber } = context;
    if (input.expectedVersion !== version) throw fail('The booking changed after the preview. Review the figures again before confirming.', 'PREVIEW_STALE');
    await eligible(tx, context);
    const plan = earlyArrivalPlan(res, stay, today, input.option);
    await roomFree(tx, actor, stay, plan);
    // Dates first, then the normal check-in rules run against them. Any failure rolls everything back.
    const moved = await tx.reservationRoom.update({ where: { reservationRoomId: stayId }, data: {
      checkInDate: plan.checkInDate, originalCheckInDate: stay.originalCheckInDate || stay.checkInDate,
      ...(plan.checkOutDate.getTime() !== stay.checkOutDate.getTime() ? { checkOutDate: plan.checkOutDate, originalCheckOutDate: stay.originalCheckOutDate || stay.checkOutDate } : {}),
    } });
    const { data, occupantConfirmation } = await checkInStay(tx, actor, res, moved, input);
    const checkedIn = await tx.reservationRoom.update({ where: { reservationRoomId: stayId }, data });
    const rooms = res.reservationRooms.map((r: any) => r.reservationRoomId === stayId ? checkedIn : r);
    await tx.reservation.update({ where: { reservationId: res.reservationId }, data: { ...bookingSpan(rooms),
      // Same total (nights kept): money fields are not touched. Higher total: any outstanding credit counts towards it.
      ...(plan.addedAmount > 0 ? { totalAmount: plan.totalAmount, ...(Number(res.refundDue) > 0 ? creditFields(res, plan.totalAmount) : {}) } : {}) } });
    await derive(tx, res.reservationId);
    const after = await tx.reservation.findUniqueOrThrow({ where: { reservationId: res.reservationId } });
    const before = figures(res, stay, Number(res.totalAmount), Number(res.amountPaid));
    const now = figures(after, checkedIn, Number(after.totalAmount), Number(after.amountPaid));
    const summary = `Arrival ${shortDate(stay.checkInDate)} → ${shortDate(plan.checkInDate)}, departure ${shortDate(stay.checkOutDate)} → ${shortDate(plan.checkOutDate)}, total GHS ${before.totalAmount.toFixed(2)} → ${now.totalAmount.toFixed(2)}`;
    await audit(tx, actor, res.reservationId, ACTION, reason, { ...before, ...ledger(res) }, {
      reservationRoomId: stayId, roomNumberSnapshot: roomNumber, option: input.option, summary, staffName: user.fullName, performedAt: new Date(),
      addedNights: plan.addedNights, addedAmount: plan.addedAmount, before, after: now, ledger: ledger(res), ...occupantConfirmation });
    await audit(tx, actor, res.reservationId, 'CheckedIn', 'Early arrival: normal room lifecycle transition', stay, { ...checkedIn, ...occupantConfirmation });
    return { reservationRoomId: stayId, option: input.option, ...now };
  });
}

async function undoPlan(tx: any, context: any) {
  const { res, stay, today, roomNumber } = context;
  const history = await tx.auditLog.findMany({ where: { propertyId: res.propertyId, entityType: 'Reservation', action: ACTION, newData: { path: ['reservationId'], equals: res.reservationId } }, orderBy: { auditLogId: 'desc' } });
  const entry = history.find((h: any) => h.newData?.value?.reservationRoomId === stay.reservationRoomId);
  if (!entry || !stay.originalCheckInDate) throw fail('This room has no early arrival to undo.');
  const { before, after } = entry.newData.value;
  if (!['CheckedIn', 'Reserved'].includes(stay.status) || !['Confirmed', 'InHouse'].includes(res.status)) throw fail('Only a room that is still checked in, or returned to reserved, can have its early arrival undone.');
  if (dateOnly(stay.checkInDate) !== today || after.room.checkInDate !== today) throw fail('An early arrival can only be undone on the day it was made, because nights have been used since. Use Shorten or Check out instead.');
  if (stay.roomId !== after.room.roomId) throw fail('The guest has been moved to another room since. The early arrival cannot be undone.');
  if (dateOnly(stay.checkOutDate) !== after.room.checkOutDate || Number(stay.agreedPricePerNight) !== after.room.agreedPricePerNight || money(res.totalAmount) !== after.totalAmount) throw fail('The stay dates or booking total changed after the early arrival. Undo the later change first.');
  if (res.refunds.some((r: any) => r.createdAt > entry.createdAt)) throw fail('A refund was recorded after the early arrival. It cannot be undone; correct the stay dates instead.');
  await moneySettled(tx, res);
  const checkInDate = midnight(before.room.checkInDate), checkOutDate = midnight(before.room.checkOutDate);
  await availableInventory(tx, stay.roomId, res.propertyId);
  await noConflict(tx, stay.roomId, stay.reservationRoomId, checkInDate, checkOutDate);
  const credit = Math.max(0, money(Number(res.amountPaid) - before.totalAmount));
  const creditState = before.totalAmount === after.totalAmount ? {} : creditFields(res, before.totalAmount);
  const refundable = Math.min(credit, money(refundableAtHotel(res) / 100));
  return { entry, before, after, checkInDate, checkOutDate, credit, creditState, refundable, notRefundable: money(credit - refundable), roomNumber };
}
export async function previewUndoEarlyArrival(stayId: number, actor: Actor) {
  return atomic(async tx => {
    const context = await load(tx, stayId, actor);
    const plan = await undoPlan(tx, context);
    return { version: context.version, roomNumber: plan.roomNumber, checkInDate: plan.before.room.checkInDate, checkOutDate: plan.before.room.checkOutDate, nights: plan.before.room.nights,
      currentCheckInDate: dateOnly(context.stay.checkInDate), currentCheckOutDate: dateOnly(context.stay.checkOutDate), currentTotal: money(context.res.totalAmount),
      totalAmount: plan.before.totalAmount, amountPaid: money(context.res.amountPaid), balanceDue: Math.max(0, money(plan.before.totalAmount - Number(context.res.amountPaid))),
      credit: plan.credit, refundableCredit: plan.refundable, onlineCredit: plan.notRefundable, nonRefundableHotel: await hotelIsNonRefundable(tx, actor.propertyId), checkedIn: context.stay.status === 'CheckedIn' };
  });
}
export async function undoEarlyArrival(stayId: number, actor: Actor, input: any) {
  const reason = reasonText(input?.reason);
  return atomic(async tx => {
    const context = await load(tx, stayId, actor);
    const { res, user, stay, version, roomNumber } = context;
    if (input.expectedVersion !== version) throw fail('The booking changed after the preview. Review the figures again before confirming.', 'PREVIEW_STALE');
    const plan = await undoPlan(tx, context);
    await releaseOccupiedRoom(tx, stay);
    const old = plan.before.room;
    const restored = await tx.reservationRoom.update({ where: { reservationRoomId: stayId }, data: {
      checkInDate: plan.checkInDate, checkOutDate: plan.checkOutDate, status: 'Reserved', actualCheckIn: null, actualCheckOut: null,
      originalCheckInDate: old.originalCheckInDate ? new Date(old.originalCheckInDate) : null, originalCheckOutDate: old.originalCheckOutDate ? new Date(old.originalCheckOutDate) : null,
      occupantName: old.occupantName, occupantPhone: old.occupantPhone, guestPresenceStatus: 'InRoom', guestOutAt: null, expectedReturnAt: null,
    } });
    const rooms = res.reservationRooms.map((r: any) => r.reservationRoomId === stayId ? restored : r);
    await tx.reservation.update({ where: { reservationId: res.reservationId }, data: { ...bookingSpan(rooms), totalAmount: plan.before.totalAmount, ...plan.creditState } });
    await derive(tx, res.reservationId);
    const after = await tx.reservation.findUniqueOrThrow({ where: { reservationId: res.reservationId } });
    const was = figures(res, stay, Number(res.totalAmount), Number(res.amountPaid));
    const now = figures(after, restored, Number(after.totalAmount), Number(after.amountPaid));
    await audit(tx, actor, res.reservationId, 'Correction:undo-early-arrival', reason, { ...was, ...ledger(res) }, {
      reservationRoomId: stayId, roomNumberSnapshot: roomNumber, undoesAuditLogId: plan.entry.auditLogId, option: plan.entry.newData.value.option, staffName: user.fullName, performedAt: new Date(),
      summary: `Arrival back to ${shortDate(plan.checkInDate)}, departure ${shortDate(plan.checkOutDate)}, total GHS ${was.totalAmount.toFixed(2)} → ${now.totalAmount.toFixed(2)}${plan.credit > 0 ? `, credit GHS ${plan.credit.toFixed(2)}` : ''}`,
      before: was, after: now, credit: plan.credit, refundableCredit: plan.refundable, onlineCredit: plan.notRefundable, ledger: ledger(res) });
    return { reservationRoomId: stayId, ...now };
  });
}
