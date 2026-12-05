// Guests sharing a booked room ("my partner is joining me tonight"). The manager's policy on the room
// type decides how many fit (maxOccupancy), how many the room price covers (includedGuests) and the
// fee per extra guest per night (extraGuestFee, 0 = free). The fee is added as a normal extra charge
// so it shows on the balance, receipt and audit trail. Rooms are never filled beyond their maximum.
import { randomUUID } from 'crypto';
import { Actor, atomic, booking, money } from './recovery.service';
import { settleTotal } from './booking-changes';
import { hotelDate } from '../reports/daily-overview.service';

const fail = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const DAY = 86400000;
const day = (value: Date | string) => new Date(`${String(value instanceof Date ? value.toISOString() : value).slice(0, 10)}T00:00:00Z`).getTime();
const text = (value: unknown, max: number) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ').slice(0, max) : '');

/** Nights the new guest will stay: the whole stay before check-in, otherwise from tonight to checkout (at least 1). */
export function nightsLeft(stay: { status: string; checkInDate: Date | string; checkOutDate: Date | string }, today: string) {
  const from = stay.status === 'CheckedIn' ? Math.max(day(stay.checkInDate), day(today)) : day(stay.checkInDate);
  return Math.max(1, Math.round((day(stay.checkOutDate) - from) / DAY));
}

/** The fee for the guest who would bring the room to `newCount` guests. */
export function extraGuestCharge(policy: { includedGuests: number; extraGuestFee: unknown }, newCount: number, nights: number) {
  const fee = money(policy.extraGuestFee);
  if (newCount <= policy.includedGuests || fee <= 0) return { fee: 0, amount: 0 };
  return { fee, amount: money(fee * nights) };
}

async function load(tx: any, actor: Actor, id: string, stayId: unknown) {
  const { res, user } = await booking(tx, id, actor);
  if (!['Manager', 'Receptionist'].includes(user.role.roleName)) throw fail('Front desk staff required.', 403);
  const stay = res.reservationRooms.find((r: any) => r.reservationRoomId === Number(stayId));
  if (!stay || stay.removedAt) throw fail('Choose a room of this booking.', 404);
  const typeId = stay.roomTypeId ?? (stay.roomId ? (await tx.room.findUnique({ where: { roomId: stay.roomId }, select: { roomTypeId: true } }))?.roomTypeId : null);
  const type = typeId ? await tx.roomType.findUnique({ where: { roomTypeId: typeId }, select: { typeName: true, maxOccupancy: true, includedGuests: true, extraGuestFee: true } }) : null;
  if (!type) throw fail('This room has no room type, so its guest limit is unknown.');
  const property = await tx.property.findUnique({ where: { propertyId: actor.propertyId }, select: { timezone: true } });
  return { res, user, stay, type, today: hotelDate(new Date(), property?.timezone || 'Africa/Accra'), room: stay.roomNumberSnapshot ? `Room ${stay.roomNumberSnapshot}` : 'This room' };
}

/** What adding one guest would mean, for the dialog (no changes made). */
export async function guestQuote(actor: Actor, id: string, stayId: unknown) {
  return atomic(async tx => {
    const { stay, type, today, room } = await load(tx, actor, id, stayId);
    const nights = nightsLeft(stay, today);
    const charge = extraGuestCharge(type, stay.guestCount + 1, nights);
    return {
      room, roomType: type.typeName, guestCount: stay.guestCount, maxGuests: type.maxOccupancy, includedGuests: type.includedGuests,
      policyFee: money(type.extraGuestFee), nights, full: stay.guestCount >= type.maxOccupancy, feePerNight: charge.fee, amount: charge.amount,
      guests: Array.isArray(stay.extraGuests) ? stay.extraGuests : [],
    };
  });
}

export async function addGuest(actor: Actor, id: string, stayId: unknown, input: any) {
  const name = text(input?.name, 100);
  const phone = text(input?.phone, 30);
  if (name && name.length < 2) throw fail('Enter the guest name, or leave it empty.');
  return atomic(async tx => {
    const { res, user, stay, type, today, room } = await load(tx, actor, id, stayId);
    if (!['Confirmed', 'InHouse'].includes(res.status) || !['Reserved', 'CheckedIn'].includes(stay.status)) throw fail('Guests can be added before checkout only.');
    if (stay.guestCount >= type.maxOccupancy) throw fail(`${room} (${type.typeName}) allows ${type.maxOccupancy} ${type.maxOccupancy === 1 ? 'guest' : 'guests'} and already has ${stay.guestCount}. Move the booking to a bigger room or add a second room.`, 409);
    const newCount = stay.guestCount + 1;
    const nights = nightsLeft(stay, today);
    const { fee, amount } = extraGuestCharge(type, newCount, nights);
    if (Number(input?.expectedAmount ?? amount) !== amount) throw fail('The extra guest fee has changed. Close and open Add guest again.', 409);

    let chargeId: number | null = null;
    let totalAmount = res.totalAmount === null ? null : Number(res.totalAmount);
    if (amount > 0) {
      if (totalAmount === null || !Number.isFinite(totalAmount)) throw fail('The booking total must be reconciled first.');
      const description = `Extra guest${name ? ` (${name})` : ''}: ${nights} ${nights === 1 ? 'night' : 'nights'} × GHS ${fee.toFixed(2)}`;
      const charge = await tx.reservationCharge.create({ data: { propertyId: actor.propertyId, reservationId: id, roomNumber: stay.roomNumberSnapshot, description, amount, recordedBy: actor.userId, recordedByName: user.fullName } });
      chargeId = charge.chargeId;
      totalAmount = money(totalAmount + amount);
      await settleTotal(tx, id, totalAmount, actor.propertyId, { extrasTotal: money(Number(res.extrasTotal) + amount) });
    }
    const guest = { id: randomUUID(), name: name || null, phone: phone || null, chargeId, amount, addedBy: actor.userId, addedByName: user.fullName, addedAt: new Date().toISOString() };
    const extraGuests = [...(Array.isArray(stay.extraGuests) ? stay.extraGuests : []), guest];
    await tx.reservationRoom.update({ where: { reservationRoomId: stay.reservationRoomId }, data: { guestCount: newCount, extraGuests } });
    await tx.auditLog.create({ data: { propertyId: actor.propertyId, userId: actor.userId, entityType: 'Reservation', action: 'GuestAdded',
      oldData: { reservationId: id, reservationRoomId: stay.reservationRoomId, guestCount: stay.guestCount, totalAmount: res.totalAmount === null ? null : Number(res.totalAmount) },
      newData: { reservationId: id, reservationRoomId: stay.reservationRoomId, roomNumber: stay.roomNumberSnapshot, guestCount: newCount, guestName: guest.name, amount, chargeId, totalAmount, summary: `Guest added to ${room}${guest.name ? `: ${guest.name}` : ''}${amount > 0 ? ` (GHS ${amount.toFixed(2)})` : ' (no charge)'}`, staffName: user.fullName } } });
    return { guestCount: newCount, maxGuests: type.maxOccupancy, guest, amount, totalAmount };
  });
}

/** Take back a guest added by mistake or who left; their extra-guest fee is reversed with a linked entry. */
export async function removeGuest(actor: Actor, id: string, stayId: unknown, guestId: unknown, input: any) {
  const reason = text(input?.reason, 300) || 'Extra guest removed from the room';
  return atomic(async tx => {
    const { res, user, stay, room } = await load(tx, actor, id, stayId);
    if (!['Confirmed', 'InHouse'].includes(res.status) || !['Reserved', 'CheckedIn'].includes(stay.status)) throw fail('Guests can be changed before checkout only.');
    const list = Array.isArray(stay.extraGuests) ? stay.extraGuests as any[] : [];
    const guest = list.find(g => g.id === guestId);
    if (!guest) throw fail('Guest not found in this room.', 404);
    let totalAmount = res.totalAmount === null ? null : Number(res.totalAmount);
    let reversed = 0;
    if (guest.chargeId) {
      const found = await tx.reservationCharge.findFirst({ where: { chargeId: guest.chargeId, reservationId: id, propertyId: actor.propertyId }, include: { reversedBy: true } });
      if (found && !found.reversedBy) {
        if (await tx.correctionRequest.findFirst({ where: { reservationId: id, action: 'refund', status: { in: ['Pending', 'Approved'] } } })) throw fail('This booking has an open refund request. Complete or withdraw it first.');
        reversed = Number(found.amount);
        await tx.reservationCharge.create({ data: { propertyId: actor.propertyId, reservationId: id, roomNumber: found.roomNumber, description: `Reversal: ${found.description}`.slice(0, 200), amount: -reversed, reason, recordedBy: actor.userId, recordedByName: user.fullName, reversesChargeId: found.chargeId } });
        totalAmount = money(Number(totalAmount) - reversed);
        await settleTotal(tx, id, totalAmount, actor.propertyId, { extrasTotal: money(Number(res.extrasTotal) - reversed) });
      }
    }
    const newCount = Math.max(1, stay.guestCount - 1);
    await tx.reservationRoom.update({ where: { reservationRoomId: stay.reservationRoomId }, data: { guestCount: newCount, extraGuests: list.filter(g => g.id !== guestId) } });
    await tx.auditLog.create({ data: { propertyId: actor.propertyId, userId: actor.userId, entityType: 'Reservation', action: 'GuestRemoved',
      oldData: { reservationId: id, reservationRoomId: stay.reservationRoomId, guestCount: stay.guestCount, guest },
      newData: { reservationId: id, reservationRoomId: stay.reservationRoomId, roomNumber: stay.roomNumberSnapshot, guestCount: newCount, amount: -reversed, reason, totalAmount, summary: `Guest removed from ${room}${guest.name ? `: ${guest.name}` : ''}${reversed > 0 ? ` (GHS ${reversed.toFixed(2)} reversed)` : ''}`, staffName: user.fullName } } });
    return { guestCount: newCount, reversed, totalAmount };
  }).catch((error: any) => { if (error.code === 'P2002') throw fail('This fee was already reversed.', 409); throw error; });
}
