import { randomUUID } from 'node:crypto';
import { prisma } from '../../shared/utils/prisma';
import { expireOnlineHolds } from './online-hold.service';
import { canBookOnline, OnlineBookingPausedError } from './public-booking-policy';
import { hotelDate } from '../reports/daily-overview.service';
import { onlineBookableRoom, overdueOccupancyClause } from './stay-timing';

/** The booking exactly as first created. Stored once on the reservation and never updated, so later changes can be compared with it. */
export function originalTerms(t: { source: string; staffId: number | null; checkInDate: Date; checkOutDate: Date; totalAmount: number; taxPercent: number; rooms: any[]; priceReason?: string | null; amountPaidAtCreation?: number; enteredLate?: boolean }) {
  const nights = Math.round((t.checkOutDate.getTime() - t.checkInDate.getTime()) / 86400000);
  return {
    recordedAt: new Date().toISOString(), source: t.source, createdByStaffId: t.staffId, checkInDate: t.checkInDate.toISOString().slice(0, 10), checkOutDate: t.checkOutDate.toISOString().slice(0, 10), nights,
    rooms: t.rooms.map(r => ({ roomId: r.roomId, roomNumber: r.roomNumberSnapshot, roomType: r.roomTypeNameSnapshot, agreedPricePerNight: Number(r.agreedPricePerNight), listPricePerNight: r.listPricePerNight == null ? null : Number(r.listPricePerNight), nights })),
    taxPercent: t.taxPercent, totalAmount: t.totalAmount, ...(t.priceReason ? { priceReason: t.priceReason } : {}),
    ...(t.amountPaidAtCreation ? { amountPaidAtCreation: t.amountPaidAtCreation } : {}), ...(t.enteredLate ? { enteredLate: true } : {}),
  };
}

// Allocation shares SERIALIZABLE transactions and room locks with recovery actions.
export async function createHotelReservation(input: any, online = false): Promise<any> {
  const from = new Date(input.checkInDate), to = new Date(input.checkOutDate);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) throw new Error('Valid arrival and departure dates are required.');
  from.setUTCHours(0, 0, 0, 0); to.setUTCHours(0, 0, 0, 0);
  const badDates = () => new Error('Arrival cannot be in the past and departure must be after arrival.');
  if (to <= from || from.getTime() < Date.now() - 2 * 86400000) throw badDates();
  await expireOnlineHolds(Number(input.propertyId));
  for (let attempt = 0; ; attempt++) {
    try {
      const reservation = await prisma.$transaction(async tx => {
        const property = await tx.property.findUnique({ where: { propertyId: Number(input.propertyId) } });
        if (online && property && !canBookOnline(property)) throw new OnlineBookingPausedError();
        if (!property || !property.isActive || property.status !== 'Active') throw new Error('Hotel is not active.');
        // "Today" is the hotel's calendar day, the same rule as check-in.
        if (from < new Date(`${hotelDate(new Date(), property.timezone || 'Africa/Accra')}T00:00:00Z`)) throw badDates();
        const guest = input.propertyGuestId
          ? await tx.propertyGuest.findFirst({ where: { guestId: Number(input.propertyGuestId), propertyId: property.propertyId, isActive: true } })
          : await tx.platformGuest.findFirst({ where: { guestId: Number(input.platformGuestId), isActive: true } });
        if (!guest) throw new Error('Guest not found for this booking.');
        const overlapping = { reservation: { status: { in: ['Pending', 'Confirmed', 'InHouse'] as any[] } }, status: { in: ['Reserved', 'CheckedIn'] }, checkInDate: { lt: to }, checkOutDate: { gt: from } };
        let selections = input.rooms;
        if (online) {
          if (!property.isOnlineBookingEnabled) throw new Error('Online booking is disabled.');
          const candidate = await tx.room.findFirst({ where: { propertyId: property.propertyId, roomTypeId: Number(input.roomTypeId), roomType: { isActive: true }, ...onlineBookableRoom(from, to, property.timezone || 'Africa/Accra') }, orderBy: { roomId: 'asc' }, include: { roomType: true } });
          if (!candidate) throw new Error('No room is available for the selected dates.');
          selections = [{ roomId: candidate.roomId, roomTypeId: candidate.roomTypeId, agreedPricePerNight: Number(candidate.roomType.basePrice) }];
        }
        if (!Array.isArray(selections) || !selections.length || new Set(selections.map((r: any) => r.roomId)).size !== selections.length) throw new Error('Choose one or more distinct rooms.');
        const allocations: any[] = [];
        const agreedPrices: any[] = [];
        const priceReason = typeof input.priceReason === 'string' ? input.priceReason.trim().replace(/\s+/g, ' ') : '';
        for (const selected of [...selections].sort((a, b) => a.roomId - b.roomId)) {
          await tx.$queryRaw`SELECT "roomId" FROM rooms WHERE "roomId" = ${Number(selected.roomId)} FOR UPDATE`;
          // Staff bookings also respect a guest still checked in past departure (online uses the same rule via onlineBookableRoom).
          const overdue = overdueOccupancyClause(from, property.timezone || 'Africa/Accra'); // re-checked under the room lock, staff and online alike
          const room = await tx.room.findFirst({ where: { roomId: Number(selected.roomId), propertyId: property.propertyId, roomTypeId: Number(selected.roomTypeId), roomType: { isActive: true }, operationalStatus: { not: 'Maintenance' }, reservationRooms: { none: overdue ? { OR: [overlapping, overdue] } : overlapping } }, include: { roomType: true } });
          if (!room && overdue && await tx.reservationRoom.findFirst({ where: { roomId: Number(selected.roomId), ...overdue } })) throw new Error('This room still has a checked-in guest past their departure date. Check them out or verify their departure first.');
          if (!room) throw new Error('A selected room is no longer available. Refresh availability.');
          const rate = Number(selected.agreedPricePerNight);
          if (!Number.isFinite(rate) || rate <= 0 || Math.round(rate * 100) / 100 !== rate) throw new Error('Room price must be a positive amount with at most two decimal places.');
          const list = Number(room.roomType.basePrice);
          let planPrice = list;
          if (selected.ratePlanId) {
            const plan = await tx.ratePlan.findFirst({ where: { ratePlanId: Number(selected.ratePlanId), propertyId: property.propertyId, roomTypeId: room.roomTypeId, isActive: true } });
            if (!plan) throw new Error('Rate plan is not valid for this room.');
            planPrice = Math.round(list * (100 - Number(plan.discountPercent || 0))) / 100;
          }
          // Staff may agree another price with the guest; the list price and the reason are kept.
          if (!online && rate !== list && rate !== planPrice) {
            if (priceReason.length < 5 || priceReason.length > 300) throw Object.assign(new Error(`Room ${room.roomNumber}: the price differs from the hotel price (GHS ${list.toFixed(2)}). Enter why it was agreed (at least 5 characters).`), { code: 'PRICE_REASON' });
            agreedPrices.push({ roomNumber: room.roomNumber, listPrice: list, agreedPrice: rate });
          }
          allocations.push({ roomId: room.roomId, roomTypeId: room.roomTypeId, ratePlanId: selected.ratePlanId || null, checkInDate: from, checkOutDate: to, agreedPricePerNight: rate, listPricePerNight: list, roomNumberSnapshot: room.roomNumber, roomTypeNameSnapshot: room.roomType.typeName });
        }
        const nights = (to.getTime() - from.getTime()) / 86400000;
        const subtotal = allocations.reduce((sum, r) => sum + r.agreedPricePerNight * nights, 0);
        const totalAmount = Math.round(subtotal * (online ? 1 + Number(property.taxPercentage) / 100 : 1) * 100) / 100;
        const created = await tx.reservation.create({ data: {
          originalTerms: originalTerms({ source: online ? 'Website' : input.source || 'WalkIn', staffId: input.staffId ?? null, checkInDate: from, checkOutDate: to, totalAmount,
            taxPercent: online ? Number(property.taxPercentage) : 0, rooms: allocations, priceReason: agreedPrices.length ? priceReason : null }),
          propertyId: property.propertyId, propertyGuestId: input.propertyGuestId ? Number(input.propertyGuestId) : null,
          platformGuestId: input.propertyGuestId ? null : Number(input.platformGuestId), staffId: input.staffId,
          source: online ? 'Website' : input.source || 'WalkIn', checkInDate: from, checkOutDate: to, status: online ? 'Pending' : 'Confirmed', notes: input.notes || '',
          guestNameSnapshot: guest.fullName, guestPhoneSnapshot: guest.phone,
          totalAmount,
          amountPaid: 0, confirmationCode: `RES-${randomUUID().slice(0, 12).toUpperCase()}`,
          reservationRooms: { create: allocations },
        }, include: { reservationRooms: { include: { room: { include: { roomType: true } } } }, propertyGuest: true, platformGuest: { select: { fullName: true, phone: true, email: true } } } });
        // Keep the amount as it was when booked; the booking total can change later (extensions, moves).
        if (input.staffId) await tx.auditLog.create({ data: { propertyId: property.propertyId, userId: input.staffId, entityType: 'Reservation', action: 'BookingCreated',
          newData: { reservationId: created.reservationId, source: created.source, amount: Number(created.totalAmount || 0), roomNumbers: allocations.map(r => r.roomNumberSnapshot),
            ...(agreedPrices.length ? { priceReason, agreedPrices, reason: priceReason, summary: agreedPrices.map(p => `Room ${p.roomNumber}: GHS ${p.agreedPrice.toFixed(2)} a night instead of ${p.listPrice.toFixed(2)}`).join('; ') } : {}) } } });
        return created;
      }, { isolationLevel: 'Serializable', timeout: 15000 });
      return reservation;
    } catch (error: any) { if ((error.code !== 'P2034' && error.meta?.code !== '40001') || attempt >= 2) throw error; }
  }
}
