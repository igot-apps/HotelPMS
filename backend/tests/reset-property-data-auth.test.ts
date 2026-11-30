import { beforeEach, expect, jest, test } from '@jest/globals';

const prisma: any = { user: { findUnique: jest.fn() } };
const resetPropertyData = jest.fn<(...args: any[]) => Promise<any>>();
const comparePassword = jest.fn<(password: string, hash: string) => Promise<boolean>>();

jest.mock('../src/shared/utils/prisma', () => ({ prisma }));
jest.mock('../src/shared/utils/password', () => ({ comparePassword }));
jest.mock('../src/modules/property/property.repository', () => ({ resetPropertyData }));
jest.mock('../src/modules/payment/moolre.client', () => ({ platformMoolreConfig: jest.fn() }));
jest.mock('../src/modules/property/website-domain.service', () => ({ defaultHotelHostname: jest.fn() }));

import { resetPropertyData as resetWithAuthentication } from '../src/modules/property/property.service';

beforeEach(() => {
  jest.clearAllMocks();
  prisma.user.findUnique.mockResolvedValue({
    passwordHash: 'stored-hash', isActive: true, isPlatformAdmin: true, propertyId: null, invitationPending: false,
  });
});

test('verifies the signed-in platform administrator password before resetting hotel data', async () => {
  comparePassword.mockResolvedValue(true);
  resetPropertyData.mockResolvedValue({ propertyCode: 'hotel-one' });

  await resetWithAuthentication(7, 'hotel-one', 99, 'correct-password');

  expect(comparePassword).toHaveBeenCalledWith('correct-password', 'stored-hash');
  expect(resetPropertyData).toHaveBeenCalledWith(7, 'hotel-one', 99);
});

test('does not start the reset when the administrator password is incorrect', async () => {
  comparePassword.mockResolvedValue(false);

  await expect(resetWithAuthentication(7, 'hotel-one', 99, 'wrong-password')).rejects.toThrow('Administrator password is incorrect');
  expect(resetPropertyData).not.toHaveBeenCalled();
});

test('does not allow a hotel user password to authorize a platform reset', async () => {
  prisma.user.findUnique.mockResolvedValue({
    passwordHash: 'stored-hash', isActive: true, isPlatformAdmin: false, propertyId: 7, invitationPending: false,
  });

  await expect(resetWithAuthentication(7, 'hotel-one', 99, 'password')).rejects.toThrow('Administrator password is incorrect');
  expect(comparePassword).not.toHaveBeenCalled();
  expect(resetPropertyData).not.toHaveBeenCalled();
});
