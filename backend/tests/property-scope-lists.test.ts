import { beforeEach, expect, jest, test } from '@jest/globals';

const mock = () => jest.fn<(...args: any[]) => any>();
const reservations: any = { getReservations: mock(), getReservationsByDateRange: mock(), getReservationById: mock(), getReservationStats: mock(), getViewCounts: mock() };
const roomTypes: any = { getRoomTypes: mock(), getRoomTypeById: mock(), getRoomTypeStats: mock() };
const ratePlans: any = { getRatePlans: mock() };
const payments: any = { getPayments: mock() };
jest.mock('../src/modules/reservation/reservation.service', () => reservations);
jest.mock('../src/shared/utils/prisma', () => ({ prisma: {} }));
jest.mock('../src/modules/reservation/recovery.service', () => ({}));
jest.mock('../src/modules/room/room-type.service', () => roomTypes);
jest.mock('../src/modules/room/rate-plan.service', () => ratePlans);
jest.mock('../src/modules/payment/payment.service', () => payments);
import * as reservationController from '../src/modules/reservation/reservation.controller';
import * as roomTypeController from '../src/modules/room/room-type.controller';
import * as ratePlanController from '../src/modules/room/rate-plan.controller';
import * as paymentController from '../src/modules/payment/payment.controller';

// Staff signed in at hotel 1 who send another hotel's ID, a made-up one or none.
const attempts = [{ propertyId: '2' }, { propertyId: 'abc' }, {}];
const call = async (handler: any, query: any, params: any = {}) => {
  const res: any = { code: 200, status(c: number) { this.code = c; return this; }, json(b: any) { this.body = b; return this; } };
  await handler({ query, params, user: { userId: 7, propertyId: 1 } }, res);
  return res;
};
const page = { reservations: [], roomTypes: [], ratePlans: [], payments: [], total: 0, page: 1, limit: 10 };

beforeEach(() => {
  jest.clearAllMocks();
  reservations.getReservations.mockResolvedValue(page); reservations.getReservationsByDateRange.mockResolvedValue([]);
  roomTypes.getRoomTypes.mockResolvedValue(page); ratePlans.getRatePlans.mockResolvedValue(page); payments.getPayments.mockResolvedValue(page);
});

test.each(attempts)('lists always use the signed-in hotel (%j)', async (query) => {
  await call(reservationController.getReservations, query);
  expect(reservations.getReservations.mock.calls[0][0]).toBe(1);
  await call(reservationController.getReservationsByDateRange, { ...query, fromDate: '2026-12-01', toDate: '2026-12-31' });
  expect(reservations.getReservationsByDateRange.mock.calls[0][0]).toBe(1);
  await call(reservationController.getViewCounts, query);
  expect(reservations.getViewCounts.mock.calls[0][0]).toBe(1);
  await call(roomTypeController.getRoomTypes, query);
  expect(roomTypes.getRoomTypes.mock.calls[0][0]).toBe(1);
  await call(ratePlanController.getRatePlans, query);
  expect(ratePlans.getRatePlans.mock.calls[0][0]).toBe(1);
  await call(paymentController.getPayments, query);
  expect(payments.getPayments.mock.calls[0][0]).toBe(1);
});

test('another hotel\'s booking and room-type stats are refused', async () => {
  reservations.getReservationById.mockResolvedValue({ propertyId: 2 });
  expect((await call(reservationController.getReservationStats, {}, { id: 'x' })).code).toBe(403);
  expect(reservations.getReservationStats).not.toHaveBeenCalled();
  roomTypes.getRoomTypeById.mockResolvedValue({ propertyId: 2 });
  expect((await call(roomTypeController.getRoomTypeStats, {}, { id: '5' })).code).toBe(403);
  expect(roomTypes.getRoomTypeStats).not.toHaveBeenCalled();
  reservations.getReservationById.mockResolvedValue({ propertyId: 1 });
  expect((await call(reservationController.getReservationStats, {}, { id: 'x' })).code).toBe(200);
});
