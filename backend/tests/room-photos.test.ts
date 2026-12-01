import { expect, jest, test } from '@jest/globals';

jest.mock('../src/shared/utils/prisma', () => ({ prisma: {} }));
import { roomPhotoFields } from '../src/modules/room/room-type.service';
import { publicRoomPhotoReferences } from '../src/modules/public/public-images.routes';

const jpeg = 'data:image/jpeg;base64,/9j/AAAA';

test('room photos: first is the cover, the rest is the gallery, duplicates dropped', () => {
  expect(roomPhotoFields([jpeg, 'https://cdn.example.test/a.jpg', jpeg])).toEqual({ coverImage: jpeg, galleryImages: ['https://cdn.example.test/a.jpg'] });
  expect(roomPhotoFields([])).toEqual({ coverImage: null, galleryImages: [] });
  expect(roomPhotoFields(undefined)).toEqual({});
});

test('room photos: rejects too many, non-JPEG, insecure and oversized photos', () => {
  expect(() => roomPhotoFields([jpeg, jpeg + 'A', jpeg + 'B', jpeg + 'C'])).toThrow('no more than three');
  expect(() => roomPhotoFields(['data:image/png;base64,AAAA'])).toThrow('JPEG');
  expect(() => roomPhotoFields(['http://example.test/a.jpg'])).toThrow('JPEG');
  expect(() => roomPhotoFields([`data:image/jpeg;base64,${'A'.repeat(500_001)}`])).toThrow('350 KB');
  expect(() => roomPhotoFields('not a list')).toThrow();
});

test('uploaded room photos are served by address, not sent inline', () => {
  const updatedAt = new Date('2026-12-01T10:00:00Z');
  expect(publicRoomPhotoReferences('my-hotel', 7, jpeg, ['https://cdn.example.test/b.jpg'], updatedAt, 'card'))
    .toEqual([`/public/images/my-hotel/rooms/7/0/card?v=${updatedAt.getTime()}`, 'https://cdn.example.test/b.jpg']);
});
