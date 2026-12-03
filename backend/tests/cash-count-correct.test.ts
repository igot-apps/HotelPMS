import { beforeEach, expect, jest, test } from '@jest/globals';

// recordCashCount: a new count replaces the person's current count for that day in one step.
const mock = () => jest.fn<(...args: any[]) => any>();
const tx: any = {
  user: { findFirst: mock() },
  payment: { findMany: mock() }, refund: { findMany: mock() }, cashMovement: { findMany: mock() },
  cashCount: { create: mock(), findMany: mock(), updateMany: mock() },
  auditLog: { create: mock() },
};
const db: any = { $transaction: (callback: (transaction: any) => Promise<any>) => callback(tx) };
jest.mock('../src/shared/utils/prisma', () => ({ get prisma() { return db; } }));
import { recordCashCount } from '../src/modules/reports/cash-reconciliation.service';

const recordedAt = new Date('2026-12-01T23:39:00Z');

beforeEach(() => {
  jest.clearAllMocks();
  tx.user.findFirst.mockResolvedValue({ userId: 1, fullName: 'Ama', role: { roleName: 'Receptionist' }, property: { timezone: 'Africa/Accra' } });
  tx.payment.findMany.mockResolvedValue([]); // no cash activity: expected is 0
  tx.refund.findMany.mockResolvedValue([]);
  tx.cashMovement.findMany.mockResolvedValue([]);
  tx.cashCount.create.mockResolvedValue({ cashCountId: 9, businessDate: new Date('2026-12-01T00:00:00Z'), recordedAt });
  tx.cashCount.updateMany.mockResolvedValue({ count: 1 });
  tx.auditLog.create.mockResolvedValue({});
});

test('a first count replaces nothing', async () => {
  tx.cashCount.findMany.mockResolvedValue([]);
  const result = await recordCashCount({ userId: 1, propertyId: 3 }, { date: '2026-12-01', countedAmount: 450 });
  expect(result.corrected).toBe(false);
  expect(tx.cashCount.updateMany).not.toHaveBeenCalled();
  expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'CashCountRecorded' }) });
});

test('a new count marks the current one as corrected at the same moment', async () => {
  tx.cashCount.findMany.mockResolvedValue([{ cashCountId: 4, countedAmount: 450 }]);
  const result = await recordCashCount({ userId: 1, propertyId: 3 }, { date: '2026-12-01', countedAmount: 500 });
  expect(result.corrected).toBe(true);
  expect(tx.cashCount.updateMany).toHaveBeenCalledWith({ where: { cashCountId: { in: [4] }, cancelledAt: null }, data: { cancelledAt: recordedAt, cancelledBy: 1 } });
  expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'CashCountCorrected' }) });
});
