import { beforeEach, expect, jest, test } from '@jest/globals';

const mock = () => jest.fn<(...args: any[]) => any>();
const tx: any = { user: { findFirst: mock() }, cashCount: { findFirst: mock(), updateMany: mock() }, auditLog: { create: mock() } };
const db: any = { $transaction: (callback: (transaction: any) => Promise<any>) => callback(tx) };
jest.mock('../src/shared/utils/prisma', () => ({ get prisma() { return db; } }));
import { cancelCashCount, countStatus } from '../src/modules/reports/cash-reconciliation.service';

const receptionist = { userId: 1, fullName: 'Ama', role: { roleName: 'Receptionist' }, property: { timezone: 'Africa/Accra' } };
const manager = { userId: 9, fullName: 'Manager', role: { roleName: 'Manager' }, property: { timezone: 'Africa/Accra' } };
const count = (over: any = {}) => ({ cashCountId: 4, staffUserId: 2, businessDate: new Date('2026-01-05T00:00:00Z'), countedAmount: 450, expectedAmount: 500, note: null, cancelledAt: null, staff: { fullName: 'Kofi' }, ...over });

beforeEach(() => {
  jest.clearAllMocks();
  tx.user.findFirst.mockResolvedValue(manager);
  tx.cashCount.findFirst.mockResolvedValue(count());
  tx.cashCount.updateMany.mockResolvedValue({ count: 1 });
  tx.auditLog.create.mockResolvedValue({});
});

test('the manager cancels any count; it is marked, not deleted, and logged', async () => {
  await cancelCashCount({ userId: 9, propertyId: 3 }, '4');
  expect(tx.cashCount.updateMany).toHaveBeenCalledWith({ where: { cashCountId: 4, cancelledAt: null }, data: expect.objectContaining({ cancelledBy: 9 }) });
  expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ action: 'CashCountCancelled', entityId: 4 }) });
});

test('staff cannot cancel counts; they correct them instead', async () => {
  tx.user.findFirst.mockResolvedValue(receptionist);
  await expect(cancelCashCount({ userId: 1, propertyId: 3 }, 4)).rejects.toThrow('Correct this count');
  expect(tx.cashCount.updateMany).not.toHaveBeenCalled();
});

test('a count cannot be cancelled twice', async () => {
  tx.cashCount.findFirst.mockResolvedValue(count({ cancelledAt: new Date() }));
  await expect(cancelCashCount({ userId: 9, propertyId: 3 }, 4)).rejects.toThrow('already cancelled');
});

test('history labels: current, corrected (with new amount), cancelled, and legacy replaced', () => {
  const t = (m: number) => new Date(Date.UTC(2026, 11, 1, 23, m));
  const counts = [ // newest first, as the report loads them
    { cashCountId: 5, staffUserId: 1, recordedAt: t(39), cancelledAt: null, countedAmount: 500 },
    { cashCountId: 4, staffUserId: 1, recordedAt: t(28), cancelledAt: t(39), countedAmount: 450 },
    { cashCountId: 3, staffUserId: 1, recordedAt: t(20), cancelledAt: null, countedAmount: 300 },
    { cashCountId: 2, staffUserId: 1, recordedAt: t(10), cancelledAt: t(15), countedAmount: 100 },
  ];
  expect(countStatus(counts[0], counts)).toEqual({ status: 'current', correctedTo: null });
  expect(countStatus(counts[1], counts)).toEqual({ status: 'corrected', correctedTo: 500 });
  expect(countStatus(counts[2], counts)).toEqual({ status: 'replaced', correctedTo: null });
  expect(countStatus(counts[3], counts)).toEqual({ status: 'cancelled', correctedTo: null });
});
