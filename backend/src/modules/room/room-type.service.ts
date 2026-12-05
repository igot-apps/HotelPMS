import { assertCapacity } from '../payment/subscription-access';
import * as roomTypeRepository from './room-type.repository';

export const MAX_ROOM_PHOTOS = 3;

// Room photos arrive as one ordered list (the first is the cover). Same rules as hotel photos.
export const roomPhotoFields = (photos: unknown) => {
  if (photos === undefined) return {};
  if (!Array.isArray(photos) || photos.length > MAX_ROOM_PHOTOS) throw new Error('Choose no more than three room photos.');
  for (const photo of photos) {
    if (typeof photo !== 'string' || photo.length > 500_000) throw new Error('Each uploaded photo must be 350 KB or smaller.');
    if (!/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(photo) && !/^https:\/\/.+/.test(photo)) throw new Error('Room photos must be JPEG uploads or secure image URLs.');
  }
  const unique = [...new Set(photos as string[])];
  return { coverImage: unique[0] ?? null, galleryImages: unique.slice(1) };
};

// Photos may only be set through `photos`, which is checked above.
const withoutRawPhotoFields = (data: Record<string, any>) => {
  const { coverImage: _cover, galleryImages: _gallery, photos, ...rest } = data;
  return { rest, photos };
};

// The manager's extra-guest policy: how many guests fit, how many the room price covers, and the
// fee per extra guest per night (0 = extra guests stay free).
export const guestPolicyFields = (data: Record<string, any>, current?: { maxOccupancy: number; includedGuests: number }) => {
  const out: Record<string, any> = {};
  const whole = (value: unknown, label: string) => {
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < 1 || n > 20) throw new Error(`${label} must be a whole number from 1 to 20.`);
    return n;
  };
  if (data.maxOccupancy !== undefined) out.maxOccupancy = whole(data.maxOccupancy, 'Max guests');
  if (data.includedGuests !== undefined) out.includedGuests = whole(data.includedGuests, 'Guests included in the price');
  if (data.extraGuestFee !== undefined) {
    const fee = Number(data.extraGuestFee === '' || data.extraGuestFee === null ? 0 : data.extraGuestFee);
    if (!Number.isFinite(fee) || fee < 0 || fee > 99999 || Math.round(fee * 100) / 100 !== fee) throw new Error('Extra guest fee must be 0 or more, with at most two decimal places.');
    out.extraGuestFee = fee;
  }
  const max = out.maxOccupancy ?? current?.maxOccupancy ?? 1;
  const included = out.includedGuests ?? current?.includedGuests ?? 1;
  if (included > max) throw new Error('Guests included in the price cannot be more than max guests.');
  return out;
};

export const createRoomType = async (data: {
  propertyId: number;
  typeName: string;
  description?: string;
  basePrice: number;
  maxOccupancy: number;
  isActive?: boolean;
  amenityIds?: number[]; // 🌟 NEW
}) => {
  if (!data.propertyId) throw new Error('Property ID is required');
  if (!data.typeName) throw new Error('Room type name is required');
  if (!data.basePrice) throw new Error('Base price is required');
  
  const { rest, photos } = withoutRawPhotoFields(data);
  return roomTypeRepository.createRoomType({ ...rest, ...guestPolicyFields(rest), ...roomPhotoFields(photos) } as any);
};

export const getRoomTypes = async (
  propertyId?: number,
  page: number = 1,
  limit: number = 10
) => {
  return roomTypeRepository.findRoomTypes(propertyId, page, limit);
};

export const getRoomTypeById = async (roomTypeId: number) => {
  const roomType = await roomTypeRepository.findRoomTypeById(roomTypeId);
  if (!roomType) throw new Error('Room type not found');
  return roomType;
};

export const getRoomTypeStats = async (roomTypeId: number) => {
  const stats = await roomTypeRepository.getRoomTypeStats(roomTypeId);
  if (!stats) throw new Error('Room type not found');
  return stats;
};

export const updateRoomType = async (
  roomTypeId: number, 
  data: Partial<{
    typeName: string;
    description: string;
    basePrice: number;
    maxOccupancy: number;
    isActive: boolean;
    amenityIds: number[]; // 🌟 NEW
  }>
) => {
  const roomType = await roomTypeRepository.findRoomTypeById(roomTypeId);
  if (!roomType) throw new Error('Room type not found');
  if (data.isActive === true && !roomType.isActive) {
    // Reactivating a type brings its rooms back into the plan's room count.
    const returning = roomType.rooms.filter((r: any) => !(r.operationalStatus === 'Maintenance' && r.maintenanceReason === 'Room deactivated')).length;
    await assertCapacity(roomType.propertyId, 'rooms', returning);
  }

  const { rest, photos } = withoutRawPhotoFields(data);
  return roomTypeRepository.updateRoomType(roomTypeId, { ...rest, ...guestPolicyFields(rest, roomType as any), ...roomPhotoFields(photos) } as any);
};

export const deleteRoomType = async (roomTypeId: number) => {
  const roomType = await roomTypeRepository.findRoomTypeById(roomTypeId);
  if (!roomType) throw new Error('Room type not found');
  
  return roomTypeRepository.deleteRoomType(roomTypeId);
};

// 🌟 NEW: Hard Delete Room Type
export const hardDeleteRoomType = async (roomTypeId: number) => {
  return roomTypeRepository.hardDeleteRoomType(roomTypeId);
};
