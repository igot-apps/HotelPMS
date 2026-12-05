import { describe, expect, jest, test } from '@jest/globals';

jest.mock('../src/shared/utils/prisma', () => ({ prisma: {} }));

import { extraGuestCharge, nightsLeft } from '../src/modules/reservation/guests.service';
import { guestPolicyFields } from '../src/modules/room/room-type.service';

describe('extra guests in a room', () => {
  test('fee applies only above the guests the price covers, per night', () => {
    const policy = { includedGuests: 2, extraGuestFee: 50 };
    expect(extraGuestCharge(policy, 2, 3)).toEqual({ fee: 0, amount: 0 });
    expect(extraGuestCharge(policy, 3, 3)).toEqual({ fee: 50, amount: 150 });
    expect(extraGuestCharge({ includedGuests: 1, extraGuestFee: 0 }, 2, 3)).toEqual({ fee: 0, amount: 0 });
  });
  test('nights left: whole stay before check-in, from tonight once checked in', () => {
    const stay = { checkInDate: '2026-12-04', checkOutDate: '2026-12-07' };
    expect(nightsLeft({ ...stay, status: 'Reserved' }, '2026-12-05')).toBe(3);
    expect(nightsLeft({ ...stay, status: 'CheckedIn' }, '2026-12-05')).toBe(2);
    expect(nightsLeft({ ...stay, status: 'CheckedIn' }, '2026-12-07')).toBe(1);
  });
  test('room type policy is checked', () => {
    expect(guestPolicyFields({ maxOccupancy: '3', includedGuests: 2, extraGuestFee: '40.5' })).toEqual({ maxOccupancy: 3, includedGuests: 2, extraGuestFee: 40.5 });
    expect(() => guestPolicyFields({ includedGuests: 3 }, { maxOccupancy: 2, includedGuests: 1 })).toThrow('cannot be more than max guests');
    expect(() => guestPolicyFields({ extraGuestFee: -1 })).toThrow();
  });
});
