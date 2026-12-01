import { beforeEach, expect, jest, test } from '@jest/globals';
import { reserveUsage } from '../src/modules/ai/ai.service';
import { prisma } from '../src/shared/utils/prisma';

jest.mock('../src/shared/utils/prisma', () => ({ prisma: { $transaction: jest.fn() } }));

const transaction = prisma.$transaction as jest.Mock<any>;
const config = { salesEnabled: true, hotelEnabled: true, enabledPropertyIds: [7], monthlyLimitUsd: 2, salesLimitUsd: 1, hotelLimitUsd: 1, propertyLimitUsd: 0.5 };
function setup(overrides: Record<string, unknown> = {}, costs = { sales: 0.1, hotel: 0.2 }, hotelCost = 0.1) {
  const tx = {
    $queryRaw: jest.fn<() => Promise<any>>().mockResolvedValue([]),
    aiSettings: { findUnique: jest.fn<() => Promise<any>>().mockResolvedValue({ ...config, ...overrides }) },
    aiUsage: {
      groupBy: jest.fn<() => Promise<any>>().mockResolvedValue(Object.entries(costs).map(([kind, costUsd]) => ({ kind, _sum: { costUsd } }))),
      aggregate: jest.fn<() => Promise<any>>().mockResolvedValue({ _sum: { costUsd: hotelCost } }),
      create: jest.fn<(...args: any[]) => Promise<any>>().mockResolvedValue({ id: 1n }),
    },
  };
  transaction.mockImplementation(async (fn: any) => fn(tx));
  return tx;
}

beforeEach(() => { jest.clearAllMocks(); });

test('reserves cost under a transaction lock before a provider call', async () => {
  const tx = setup();
  await reserveUsage('hotel', 7, 'provider/model');
  expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  expect(tx.aiUsage.create).toHaveBeenCalledWith({ data: { kind: 'hotel', propertyId: 7, model: 'provider/model', costUsd: 0.1 } });
});

test('rejects hotels without access and never reserves cost', async () => {
  const tx = setup();
  await expect(reserveUsage('hotel', 8, 'provider/model')).rejects.toThrow('unavailable');
  expect(tx.aiUsage.create).not.toHaveBeenCalled();
});

test('rejects a hotel at its own limit even when the global limit remains', async () => {
  const tx = setup({}, { sales: 0.1, hotel: 0.2 }, 0.45);
  await expect(reserveUsage('hotel', 7, 'provider/model')).rejects.toThrow('usage limit');
  expect(tx.aiUsage.create).not.toHaveBeenCalled();
});

test('rejects a disabled assistant', async () => {
  const tx = setup({ salesEnabled: false });
  await expect(reserveUsage('sales', null, 'provider/model')).rejects.toThrow('unavailable');
  expect(tx.aiUsage.create).not.toHaveBeenCalled();
});
