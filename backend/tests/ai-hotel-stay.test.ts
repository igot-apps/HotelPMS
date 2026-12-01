import { expect, test } from '@jest/globals';
import { resolveStay } from '../src/modules/ai/hotel-stay';

const now = new Date('2026-12-01T12:00:00Z');

test('resolves a relative arrival and stay duration', () => {
  expect(resolveStay('Do you have a room tomorrow for two nights?', {}, now)).toEqual({ checkIn: '2026-12-02', checkOut: '2026-12-04' });
});

test('remembers arrival when a guest supplies the missing duration later', () => {
  const first = resolveStay('I arrive on December 10', {}, now);
  expect(resolveStay('For 3 nights', first, now)).toEqual({ checkIn: '2026-12-10', checkOut: '2026-12-13' });
});

test('resolves weekend dates without relying on the guest browser timezone', () => {
  expect(resolveStay('Any availability this weekend?', {}, now)).toEqual({ checkIn: '2026-12-05', checkOut: '2026-12-07' });
});

test('understands a conversational day range and abbreviated month', () => {
  expect(resolveStay('Can I stay from 10th to 12th Dec?', {}, now)).toEqual({ checkIn: '2026-12-10', checkOut: '2026-12-12' });
});

test('treats a standalone follow-up date as the missing departure', () => {
  expect(resolveStay('December 12', { checkIn: '2026-12-10', checkOut: '' }, now)).toEqual({ checkIn: '2026-12-10', checkOut: '2026-12-12' });
});

test('understands bare weekdays: "Friday and check out Sunday" (today is Tuesday)', () => {
  expect(resolveStay('Friday and check out Sunday', { checkIn: '2026-12-05', checkOut: '2026-12-07' }, now)).toEqual({ checkIn: '2026-12-04', checkOut: '2026-12-06' });
});

test('a departure weekday after a later arrival is the one after that arrival', () => {
  expect(resolveStay('Check out Sunday', { checkIn: '2026-12-16', checkOut: '' }, now)).toEqual({ checkIn: '2026-12-16', checkOut: '2026-12-20' });
});

test('remembers booking details across turns and does not lose them on an unrelated question', () => {
  const first = resolveStay('I want to book a room for this weekend', {}, now);
  expect(resolveStay('Do you have parking?', first, now)).toEqual(first);
});
