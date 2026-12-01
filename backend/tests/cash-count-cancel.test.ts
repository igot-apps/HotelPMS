import { beforeEach, expect, jest, test } from '@jest/globals';

const mock = () => jest.fn<(...args: any[]) => any>();
const tx: any = { user: { findFirst: mock() }, cashCount: { findFirst: mock(), updateMany: mock() }, auditLog: { create: mock() } };
const db: any = { $transaction: (callback: (transaction: any) => Promise<any>) => callback(tx) };
jest.mock('../src/shared/utils/prisma', () => ({ get prisma() { return db; } }));
import { cancelCashCount } from '../src/modules/reports/cash-reconciliation.service';
import { hotelDate } from '../src/modules/reports/daily-overview.service';

const today = hotelDate(new Date(), 'Africa/Accra');
const receptionist = { userId: 1, fullName: 'Ama', role: { roleName: 'Receptionist' }, property: { timezone: 'Africa/Accra' } };
const manager = { userId: 9, fullName: 'Manager', role: { roleName: 'Manager' }, property: { timezone: 'Africa/Accra' } };
const count = (over: any = {}) => ({ cashCountId: 4, staffUserId: 1, businessDate: new Date(`${today}T00:00:00Z`), countedAmount: 450, expectedAmount: 500, note: null, cancelledAt: null, staff: { fullName: 'Ama' }, ...over });

beforeEach(() => {
  jest.clearAllMocks();
  tx.user.findFirst.mockResolvedValue(receptionist);
  tx.cashCount.findFirst.mockResolvedValue(count());
  tx.cashCount.updateMany.mockResolvedValue({ count: 1 });
  tx.auditLog.create.mockResolvedValue({});
});

test('staff cancel their own count from today; it is marked, not deleted, and logged', async () => {
  const result = await cancelCashCount({ userId: 1, propertyId: 3 }, '4');
  expect(result.cashCountId).toBe(4);
  expect(tx.cashCount.updateMany).toHaveBeenCalledWith({ where: { cashCountId: 4, cancelledAt: null }, data: expect.objectContaining({ cancelledBy: 1 }) });
  expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'CashCountCancelled', entityId: 4 }) });
});

test('staff cannot cancel someone else\'s count or an older day', async () => {
  tx.cashCount.findFirst.mockResolvedValue(count({ staffUserId: 2 }));
  await expect(cancelCashCount({ userId: 1, propertyId: 3 }, 4)).rejects.toThrow('your own');
  tx.cashCount.findFirst.mockResolvedValue(count({ businessDate: new Date('2026-01-05T00:00:00Z') }));
  await expect(cancelCashCount({ userId: 1, propertyId: 3 }, 4)).rejects.toThrow('from today');
  expect(tx.cashCount.updateMany).not.toHaveBeenCalled();
});

test('a count cannot be cancelled twice, and the manager can cancel any count', async () => {
  tx.cashCount.findFirst.mockResolvedValue(count({ cancelledAt: new Date() }));
  await expect(cancelCashCount({ userId: 1, propertyId: 3 }, 4)).rejects.toThrow('already cancelled');
  tx.user.findFirst.mockResolvedValue(manager);
  tx.cashCount.findFirst.mockResolvedValue(count({ staffUserId: 2, businessDate: new Date('2026-01-05T00:00:00Z') }));
  await cancelCashCount({ userId: 9, propertyId: 3 }, 4);
  expect(tx.cashCount.updateMany).toHaveBeenCalledWith({ where: { cashCountId: 4, cancelledAt: null }, data: expect.objectContaining({ cancelledBy: 9 }) });
});
