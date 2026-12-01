import { beforeEach, describe, expect, it, jest } from '@jest/globals';

// The hotel assistant prepares bookings only through the existing createHotelReservation()
// and reads payment state only through checkGuestPaymentStatus(). These tests pin down the
// guarantees the assistant relies on.
const tx: any = {
  property: { findUnique: jest.fn<any>() },
  platformGuest: { findFirst: jest.fn<any>() },
  propertyGuest: { findFirst: jest.fn<any>() },
  room: { findFirst: jest.fn<any>() },
  reservationRoom: { findFirst: jest.fn<any>() },
  ratePlan: { findFirst: jest.fn<any>() },
  reservation: { create: jest.fn<any>() },
  auditLog: { create: jest.fn<any>() },
  $queryRaw: jest.fn<any>(),
};
const db: any = {
  $transaction: jest.fn<any>(),
  reservation: { findFirst: jest.fn<any>() },
  guestPaymentAttempt: { findFirst: jest.fn<any>(), updateMany: jest.fn<any>() },
};
jest.mock('../src/shared/utils/prisma', () => ({ prisma: db }));
jest.mock('../src/modules/reservation/online-hold.service', () => ({ expireOnlineHolds: jest.fn<any>().mockResolvedValue(0), isExpiredOnlineHold: () => false }));
jest.mock('../src/modules/payment/guest-payment.service', () => ({ verifyGuestPayment: jest.fn<any>(), paymentConfiguration: jest.fn<any>() }));

import { createHotelReservation } from '../src/modules/reservation/booking-creation.service';
import { expireOnlineHolds } from '../src/modules/reservation/online-hold.service';
import { checkGuestPaymentStatus } from '../src/modules/payment/guest-payment-attempt.service';
import { verifyGuestPayment } from '../src/modules/payment/guest-payment.service';

const verify = verifyGuestPayment as jest.Mock<any>;
const property = { propertyId: 1, isActive: true, status: 'Active', isOnlineBookingEnabled: true, subscriptionStatus: 'Active', trialEndsAt: null, subscriptionEndsAt: new Date('2099-01-01'), taxPercentage: 12.5, timezone: 'Africa/Accra' };
const room = { roomId: 11, roomTypeId: 3, roomNumber: '101', roomType: { typeName: 'Standard', basePrice: '200.00' } };
const stay = { propertyId: 1, platformGuestId: 7, roomTypeId: 3, checkInDate: '2099-03-06', checkOutDate: '2099-03-08', source: 'Website' };

beforeEach(() => {
  jest.clearAllMocks();
  db.$transaction.mockImplementation(async (fn: any) => fn(tx));
  tx.property.findUnique.mockResolvedValue(property);
  tx.platformGuest.findFirst.mockResolvedValue({ guestId: 7, fullName: 'Guest', phone: '0240000000' });
  tx.room.findFirst.mockResolvedValue(room);
  tx.$queryRaw.mockResolvedValue([]);
  tx.reservation.create.mockImplementation(async ({ data }: any) => ({ reservationId: 'r1', ...data }));
});

describe('preparing a booking from the assistant', () => {
  it('creates a Pending website hold for the signed-in guest with the server-calculated total', async () => {
    // A browser-sent price is ignored for online bookings: the room type's own rate is used.
    const created = await createHotelReservation({ ...stay, agreedPricePerNight: 1 }, true);
    expect(expireOnlineHolds).toHaveBeenCalledWith(1);
    expect(db.$transaction).toHaveBeenCalledWith(expect.any(Function), expect.objectContaining({ isolationLevel: 'Serializable' }));
    expect(tx.$queryRaw).toHaveBeenCalled(); // the room row is locked before the final check
    expect(created).toEqual(expect.objectContaining({ status: 'Pending', source: 'Website', platformGuestId: 7, amountPaid: 0 }));
    // 2 nights × GHS 200 + 12.5% tax
    expect(created.totalAmount).toBe(450);
  });

  it('refuses when no room of that type is free any more (availability changed after the chat showed it)', async () => {
    tx.room.findFirst.mockResolvedValueOnce(null);
    await expect(createHotelReservation(stay, true)).rejects.toThrow('No room is available for the selected dates.');
    expect(tx.reservation.create).not.toHaveBeenCalled();
  });

  it('refuses when another booking takes the room between the search and the room lock', async () => {
    tx.room.findFirst.mockResolvedValueOnce(room).mockResolvedValueOnce(null);
    await expect(createHotelReservation(stay, true)).rejects.toThrow('no longer available');
    expect(tx.reservation.create).not.toHaveBeenCalled();
  });

  it('refuses past dates and inverted stays before touching inventory', async () => {
    await expect(createHotelReservation({ ...stay, checkInDate: '2020-01-01', checkOutDate: '2020-01-03' }, true)).rejects.toThrow('Arrival cannot be in the past');
    await expect(createHotelReservation({ ...stay, checkOutDate: '2099-03-05' }, true)).rejects.toThrow('departure must be after arrival');
    expect(db.$transaction).not.toHaveBeenCalled();
  });
});

describe('payment status the assistant shows', () => {
  const booking = { reservationId: 'r1', status: 'Pending', confirmationCode: 'RES-1', totalAmount: 450, amountPaid: 0, refundDue: 0, refundStatus: null };
  const attempt = { attemptId: 1, reference: 'RES-r1-x', status: 'Pending', updatedAt: new Date(), payer: '0241234567' };

  it('is paid only when the booking itself records the full amount', async () => {
    db.reservation.findFirst.mockResolvedValue({ ...booking, status: 'Confirmed', amountPaid: 450 });
    db.guestPaymentAttempt.findFirst.mockResolvedValue(null);
    expect((await checkGuestPaymentStatus('hotel-one', 'r1', 7)).status).toBe('paid');
  });

  it('a failed payment marks the attempt failed and leaves the booking payable again', async () => {
    db.reservation.findFirst.mockResolvedValue(booking);
    db.guestPaymentAttempt.findFirst.mockResolvedValue(attempt);
    verify.mockResolvedValue({ status: 'failed' });
    const result = await checkGuestPaymentStatus('hotel-one', 'r1', 7);
    expect(db.guestPaymentAttempt.updateMany).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'Failed' } }));
    expect(result).toEqual(expect.objectContaining({ status: 'unpaid', providerStatus: 'failed', balanceDue: 450 }));
  });

  it('a prompt still waiting is pending, never paid', async () => {
    db.reservation.findFirst.mockResolvedValue(booking);
    db.guestPaymentAttempt.findFirst.mockResolvedValue(attempt);
    verify.mockResolvedValue({ status: 'pending' });
    expect((await checkGuestPaymentStatus('hotel-one', 'r1', 7)).status).toBe('pending');
  });

  it('an expired hold is reported as released', async () => {
    db.reservation.findFirst.mockResolvedValue({ ...booking, status: 'Expired' });
    db.guestPaymentAttempt.findFirst.mockResolvedValue(null);
    expect((await checkGuestPaymentStatus('hotel-one', 'r1', 7)).status).toBe('released');
  });

  it("another guest's booking is not found", async () => {
    db.reservation.findFirst.mockResolvedValue(null);
    await expect(checkGuestPaymentStatus('hotel-one', 'r1', 99)).rejects.toThrow('Booking not found.');
    expect(db.reservation.findFirst).toHaveBeenCalledWith({ where: { reservationId: 'r1', platformGuestId: 99, property: { propertyCode: 'hotel-one' } } });
  });
});
