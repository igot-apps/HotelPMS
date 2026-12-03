import { beforeEach, expect, jest, test } from '@jest/globals';

const tx: any = {
  property: { findUnique: jest.fn() },
  refund: { deleteMany: jest.fn() },
  cashMovement: { deleteMany: jest.fn() },
  shiftNote: { deleteMany: jest.fn() },
  cashCountIssue: { deleteMany: jest.fn() },
  cashCount: { deleteMany: jest.fn() },
  payment: { deleteMany: jest.fn() },
  reservation: { deleteMany: jest.fn() },
  propertyGuest: { deleteMany: jest.fn() },
  hotelGuestAccount: { deleteMany: jest.fn() },
  guestEmailChallenge: { deleteMany: jest.fn() },
  simulatedSms: { deleteMany: jest.fn() },
  roomIssue: { deleteMany: jest.fn() },
  auditLog: { deleteMany: jest.fn(), create: jest.fn() },
  room: { updateMany: jest.fn() },
};
const db: any = { $transaction: jest.fn((work: any) => work(tx)) };

jest.mock('../src/shared/utils/prisma', () => ({ prisma: db }));
import { resetPropertyData } from '../src/modules/property/property.repository';

beforeEach(() => {
  jest.clearAllMocks();
  tx.property.findUnique.mockResolvedValue({ propertyCode: 'hotel-one' });
});

test('reset clears hotel activity while keeping staff and setup', async () => {
  await resetPropertyData(7, 'hotel-one', 99);

  expect(tx.reservation.deleteMany).toHaveBeenCalledWith({ where: { propertyId: 7 } });
  expect(tx.propertyGuest.deleteMany).toHaveBeenCalledWith({ where: { propertyId: 7 } });
  expect(tx.room.updateMany).toHaveBeenCalledWith({
    where: { propertyId: 7 },
    data: {
      operationalStatus: 'Available', housekeepingStatus: 'Clean', maintenanceReason: null,
      cleaningStartedById: null, cleaningStartedAt: null,
    },
  });
  expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ propertyId: 7, userId: 99, action: 'PropertyDataReset' }) });
  expect(tx.user).toBeUndefined();
  expect(tx.roomType).toBeUndefined();
  expect(tx.ratePlan).toBeUndefined();
  expect(tx.subscriptionPayment).toBeUndefined();
});

test('reset requires the exact hotel code before deleting anything', async () => {
  await expect(resetPropertyData(7, 'wrong', 99)).rejects.toThrow('exact property code');
  expect(tx.reservation.deleteMany).not.toHaveBeenCalled();
  expect(tx.room.updateMany).not.toHaveBeenCalled();
});
