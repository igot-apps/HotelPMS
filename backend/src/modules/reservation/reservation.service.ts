import * as reservationRepository from './reservation.repository';
import * as recovery from './recovery.service';

import { createHotelReservation } from './booking-creation.service';
import { BookingFilters, bookingViewCounts, listBookings } from './booking-views';

export const createReservation = (data: any) => createHotelReservation(data);

export const getReservations = async (propertyId: number, filters: BookingFilters, page: number = 1, limit: number = 10) => {
  await recovery.expireUnarrivedStays(propertyId);
  return listBookings(propertyId, filters, page, limit);
};

export const getViewCounts = async (propertyId: number) => {
  await recovery.expireUnarrivedStays(propertyId);
  return bookingViewCounts(propertyId);
};

export const getReservationById = async (reservationId: string) => {
  const reservation = await reservationRepository.findReservationById(reservationId);
  if (!reservation) throw new Error('Reservation not found');
  return reservation;
};

export const updateReservation = async (reservationId: string, data: any, actor: recovery.Actor) => {
  const allowed = { notes: data.notes, source: data.source };
  if (Object.keys(data).some(key => !['notes', 'source'].includes(key))) throw new Error('Use the dedicated reservation or manager correction actions.');
  return recovery.atomic(async tx => {
    const { res } = await recovery.booking(tx, reservationId, actor);
    const updated = await tx.reservation.update({ where: { reservationId }, data: allowed });
    const pick = (row: any) => ({ notes: row.notes ?? null, source: row.source });
    if (JSON.stringify(pick(res)) !== JSON.stringify(pick(updated))) await recovery.audit(tx, actor, reservationId, 'BookingDetailsUpdated', 'Staff edited the booking notes or source', pick(res), pick(updated));
    return updated;
  });
};

// 🌟 PERFECT: Auto-flags reservation for refund if money was paid
export const cancelReservation = (reservationId: string, actor: recovery.Actor, reason?: unknown) =>
  // Browsers still running the previous version send no reason; they are recorded as such, never refused.
  recovery.cancelSafely(reservationId, actor, reason === undefined || reason === null || reason === '' ? 'No reason given (older app)' : recovery.reasonText(reason));

export const checkInGuest = (reservationId: string, actor: recovery.Actor) => recovery.checkinBooking(reservationId, actor);

export const checkOutGuest = (reservationId: string, actor: recovery.Actor, overrideReason?: unknown) =>
  recovery.checkoutBooking(reservationId, actor, overrideReason);

export const getReservationsByDateRange = async (
  propertyId: number,
  fromDate: string,
  toDate: string
) => {
  const from = new Date(fromDate);
  const to = new Date(toDate);
  if (from > to) {
    throw new Error('From date must be before to date');
  }
  return reservationRepository.findReservationsByDateRange(propertyId, from, to);
};

export const getReservationStats = async (reservationId: string) => {
  const stats = await reservationRepository.getReservationStats(reservationId);
  if (!stats) throw new Error('Reservation not found');
  return stats;
};

export const updateReservationFinancials = async (
  reservationId: string,
  amountPaid: number
) => {
  const reservation = await reservationRepository.findReservationById(reservationId);
  if (!reservation) throw new Error('Reservation not found');
  const totalAmount = Number(reservation.totalAmount || 0);
  const newAmountPaid = Number(reservation.amountPaid || 0) + amountPaid;
  if (newAmountPaid > totalAmount) {
    throw new Error('Amount paid cannot exceed total amount');
  }
  return reservationRepository.updateReservationFinancials(
    reservationId,
    totalAmount,
    newAmountPaid
  );
};

export const updateReservationRoomStatus = (
  reservationRoomId: number, status: string, occupantName: string | undefined,
  occupantPhone: string | undefined, actor: recovery.Actor, overrideReason?: unknown, duplicateOccupantConfirmation?: unknown, uncleanRoomConfirmed?: unknown, departureNote?: unknown, sameOccupantReason?: unknown,
) => recovery.transitionStay(reservationRoomId, status, actor, { occupantName, occupantPhone, overrideReason, duplicateOccupantConfirmation, uncleanRoomConfirmed, departureNote, sameOccupantReason });

export const extendReservationRoom = async (reservationRoomId: number, newCheckOutDate: string, actor: recovery.Actor, reason?: unknown) => {
  const stay = await reservationRepository.findReservationRoomById(reservationRoomId);
  if (!stay || stay.reservation.propertyId !== actor.propertyId) throw new Error('Reservation room not found for this hotel.');
  if (new Date(newCheckOutDate) <= stay.checkOutDate) throw new Error('New departure must be after the current departure. Use manager corrections to shorten a stay.');
  const input = { action: 'correct-date', stayId: reservationRoomId, newCheckOutDate, reason: reason ? recovery.reasonText(reason) : 'Guest requested a stay extension' };
  const preview = await recovery.correctBooking(stay.reservationId, actor, { ...input, preview: true });
  return recovery.correctBooking(stay.reservationId, actor, { ...input, expectedVersion: preview.version });
};

export const updateGuestPresence = async (
  reservationRoomId: number,
  action: 'out' | 'returned',
  userId: number,
  propertyId: number,
  expectedReturnAt?: string
) => {
  if (action !== 'out' && action !== 'returned') throw new Error('Invalid guest presence action.');

  let expectedReturn: Date | undefined;
  if (expectedReturnAt) {
    expectedReturn = new Date(expectedReturnAt);
    if (Number.isNaN(expectedReturn.getTime()) || expectedReturn <= new Date()) {
      throw new Error('Expected return time must be in the future.');
    }
  }
  if (action === 'returned' && expectedReturnAt) {
    throw new Error('An expected return time can only be set when marking a guest out.');
  }

  return reservationRepository.updateGuestPresence(
    reservationRoomId,
    action,
    userId,
    propertyId,
    expectedReturn
  );
};

// ============================================================
// 🌟 NEW: REFUND A CANCELLED RESERVATION
// ============================================================
export const refundReservation = async (_reservationId: string): Promise<never> => { throw new Error('Use refund requests, manager approval, and money-return recording.'); };
