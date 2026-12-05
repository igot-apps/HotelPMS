import { describe, expect, jest, test } from '@jest/globals';

jest.mock('../src/shared/utils/prisma', () => ({ prisma: {} }));

import { hotelTime, shouldRemind } from '../src/modules/dashboard/arrivals-due.service';

describe('arrivals waiting for check-in', () => {
  test('overdue arrivals are always shown; today only after check-in time', () => {
    expect(shouldRemind('2026-12-04', '2026-12-05', '08:00', '14:00')).toBe(true);
    expect(shouldRemind('2026-12-05', '2026-12-05', '13:59', '14:00')).toBe(false);
    expect(shouldRemind('2026-12-05', '2026-12-05', '14:00', '14:00')).toBe(true);
    expect(shouldRemind('2026-12-06', '2026-12-05', '23:00', '14:00')).toBe(false);
  });
  test('hotel time uses the hotel time zone', () => {
    expect(hotelTime(new Date('2026-12-05T14:30:00Z'), 'Africa/Accra')).toBe('14:30');
    expect(hotelTime(new Date('2026-12-05T14:30:00Z'), 'Africa/Lagos')).toBe('15:30');
  });
});
