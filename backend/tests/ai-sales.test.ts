import { expect, jest, test } from '@jest/globals';

jest.mock('../src/shared/utils/prisma', () => ({ prisma: {} }));
import { planFit } from '../src/modules/ai/ai.service';

const plans = [
  { name: 'Pro', rooms: 20, staff: 4, monthlyPriceGhs: 350 },
  { name: 'Standard', rooms: 10, staff: 2, monthlyPriceGhs: 200 },
];

test('picks the cheapest plan that covers the rooms, so 12 rooms is Pro, not Custom', () => {
  expect(planFit('12 rooms, mostly WhatsApp bookings', plans, true)).toEqual(expect.objectContaining({ rooms: 12, staff: null, smallestFittingPlan: 'Pro' }));
  expect(planFit('We have 8 rooms', plans, true)?.smallestFittingPlan).toBe('Standard');
});

test('staff count can move the guest to a bigger plan', () => {
  expect(planFit('8 rooms and 3 staff', plans, true)?.smallestFittingPlan).toBe('Pro');
});

test('too big for fixed plans points to Custom, and no numbers means no guess', () => {
  expect(planFit('45 rooms', plans, true)).toEqual(expect.objectContaining({ smallestFittingPlan: null, note: expect.stringContaining('Custom') }));
  expect(planFit('How does it work?', plans, true)).toBeNull();
});
