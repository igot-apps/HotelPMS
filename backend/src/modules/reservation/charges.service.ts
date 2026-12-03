// Extra charges on a booking (laundry, minibar, damage). They are part of the booking total, without tax added.
// Never edited or deleted: a mistake is reversed with a linked negative entry.
import { Actor, atomic, booking, money, reasonText } from './recovery.service';
import { settleTotal } from './booking-changes';

const fail = (message: string, statusCode = 400) => Object.assign(new Error(message), { statusCode });
const frontDesk = (user: any) => { if (!['Manager', 'Receptionist'].includes(user.role.roleName)) throw fail('Front desk staff required.', 403); };
const result = (charge: any, totalAmount: number, paid: unknown) => ({ ...charge, amount: Number(charge.amount), totalAmount, balanceDue: Math.max(0, money(totalAmount - Number(paid))), credit: Math.max(0, money(Number(paid) - totalAmount)) });

export async function addCharge(actor: Actor, id: string, input: any) {
  const description = typeof input?.description === 'string' ? input.description.trim().replace(/\s+/g, ' ') : '';
  if (description.length < 3 || description.length > 200) throw fail('Say what the charge is for (3 to 200 characters).');
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0 || amount > 9999999 || money(amount) !== amount) throw fail('Enter a charge above zero with at most two decimal places.');
  return atomic(async tx => {
    const { res, user } = await booking(tx, id, actor);
    frontDesk(user);
    // Also after checkout (found later): the booking then shows the amount as owed.
    if (!['Confirmed', 'InHouse', 'Completed'].includes(res.status) || !res.reservationRooms.some((r: any) => ['CheckedIn', 'CheckedOut'].includes(r.status))) throw fail('Extra charges can be added once a guest has checked in.');
    if (res.totalAmount === null || !Number.isFinite(Number(res.totalAmount))) throw fail('The booking total must be reconciled first.');
    let roomNumber: string | null = null;
    if (input.stayId !== undefined && input.stayId !== null && input.stayId !== '') {
      const stay = res.reservationRooms.find((r: any) => r.reservationRoomId === Number(input.stayId));
      if (!stay) throw fail('Choose a room of this booking.');
      roomNumber = stay.roomNumberSnapshot;
    }
    const charge = await tx.reservationCharge.create({ data: { propertyId: actor.propertyId, reservationId: id, roomNumber, description, amount, recordedBy: actor.userId, recordedByName: user.fullName } });
    const totalAmount = money(Number(res.totalAmount) + amount);
    await settleTotal(tx, id, totalAmount, actor.propertyId, { extrasTotal: money(Number(res.extrasTotal) + amount) });
    await tx.auditLog.create({ data: { propertyId: actor.propertyId, userId: actor.userId, entityType: 'Reservation', action: 'ChargeAdded', oldData: { reservationId: id, totalAmount: Number(res.totalAmount), extrasTotal: Number(res.extrasTotal) },
      newData: { reservationId: id, chargeId: charge.chargeId, roomNumber, amount, summary: `${description}${res.status === 'Completed' ? ' (after checkout)' : ''}`, totalAmount, staffName: user.fullName } } });
    return result(charge, totalAmount, res.amountPaid);
  });
}

export async function reverseCharge(actor: Actor, id: string, chargeId: unknown, input: any) {
  const reason = reasonText(input?.reason);
  const number = Number(chargeId);
  if (!Number.isSafeInteger(number) || number < 1) throw fail('Charge not found.', 404);
  return atomic(async tx => {
    const { res, user } = await booking(tx, id, actor);
    frontDesk(user);
    const found = await tx.reservationCharge.findFirst({ where: { chargeId: number, reservationId: id, propertyId: actor.propertyId }, include: { reversedBy: true } });
    if (!found) throw fail('Charge not found.', 404);
    if (found.reversesChargeId !== null) throw fail('A reversal cannot be reversed. Add the charge again if needed.');
    if (found.reversedBy) throw fail('This charge was already reversed.', 409);
    if (await tx.correctionRequest.findFirst({ where: { reservationId: id, action: 'refund', status: { in: ['Pending', 'Approved'] } } })) throw fail('This booking has an open refund request. Complete or withdraw it first.');
    const amount = Number(found.amount);
    const charge = await tx.reservationCharge.create({ data: { propertyId: actor.propertyId, reservationId: id, roomNumber: found.roomNumber, description: `Reversal: ${found.description}`.slice(0, 200), amount: -amount, reason, recordedBy: actor.userId, recordedByName: user.fullName, reversesChargeId: number } });
    const totalAmount = money(Number(res.totalAmount) - amount);
    await settleTotal(tx, id, totalAmount, actor.propertyId, { extrasTotal: money(Number(res.extrasTotal) - amount) });
    await tx.auditLog.create({ data: { propertyId: actor.propertyId, userId: actor.userId, entityType: 'Reservation', action: 'ChargeReversed', oldData: { reservationId: id, chargeId: number, amount, description: found.description, recordedByName: found.recordedByName, totalAmount: Number(res.totalAmount) },
      newData: { reservationId: id, chargeId: charge.chargeId, reversesChargeId: number, roomNumber: found.roomNumber, amount: -amount, reason, summary: found.description, totalAmount, staffName: user.fullName } } });
    return result(charge, totalAmount, res.amountPaid);
  }).catch((error: any) => { if (error.code === 'P2002') throw fail('This charge was already reversed.', 409); throw error; });
}
