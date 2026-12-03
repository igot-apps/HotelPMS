import test from 'node:test';
import assert from 'node:assert/strict';
import { actualText, bookingLeavingText, bookingNightsText, compactText, leavingText, nightsBetween, stayProgress } from './stayProgress.js';
import { hotelToday } from './period.js';

const iso = (day) => `${day}T00:00:00.000Z`;
const stay = (from, to, more = {}) => ({ checkInDate: iso(from), checkOutDate: iso(to), status: 'CheckedIn', ...more });
const at = (value, today, more) => stayProgress(value, { today, timeZone: 'Africa/Accra', ...more });
const counts = (p) => [p.state, p.consumed, p.remaining, p.tonight];
const two = (from, to) => stay(from, to);

test('future: total only, even on the arrival day', () => {
  for (const today of ['2026-11-01', '2026-11-25', '2026-11-27']) {
    const p = at(stay('2026-11-25', '2026-12-09', { status: 'Reserved' }), today);
    assert.deepEqual([p.booked, ...counts(p)], [14, 'booked', null, null, null]);
    assert.equal(compactText(p), '14 nights booked');
  }
});
test('check-in day, in house, last night, departure day, overstay', () => {
  const s = two('2026-11-25', '2026-12-09');
  assert.deepEqual(counts(at(s, '2026-11-25')), ['inHouse', 0, 14, 1]);
  assert.deepEqual(counts(at(s, '2026-11-30')), ['inHouse', 5, 9, 6]);
  assert.deepEqual(counts(at(s, '2026-12-08')), ['inHouse', 13, 1, 14]);
  assert.deepEqual(counts(at(s, '2026-12-09')), ['leavesToday', 14, 0, null]);
  const over = at(s, '2026-12-11');
  assert.deepEqual([...counts(over), over.overstayDays], ['overstayed', 14, 0, null, 2]);
  assert.equal(compactText(at(s, '2026-11-30')), '5 of 14 nights used · 9 left');
  assert.equal(compactText(at(s, '2026-12-09')), '14 of 14 nights used · leaves today');
  assert.equal(compactText(over), '14 of 14 nights used · overstayed by 2 days');
  assert.equal(leavingText(at(s, '2026-12-08')), '1 night left');
});
test('one night and long stays; never negative', () => {
  assert.deepEqual(counts(at(two('2026-12-03', '2026-12-04'), '2026-12-03')), ['inHouse', 0, 1, 1]);
  assert.equal(compactText(at(two('2026-12-03', '2026-12-04'), '2026-12-04')), '1 of 1 night used · leaves today');
  const long = at(two('2026-01-01', '2027-01-01'), '2026-12-31');
  assert.deepEqual([long.booked, long.consumed, long.remaining], [365, 364, 1]);
  assert.equal(at(two('2026-12-05', '2026-12-07'), '2026-12-03').consumed, 0);
  assert.equal(stayProgress(two('2026-12-05', '2026-12-05'), { today: '2026-12-05' }), null);
  assert.equal(stayProgress({}, {}), null);
});
test('late arrival counts from the booked date and says so', () => {
  const p = at(two('2026-11-25', '2026-12-09'), '2026-11-28');
  assert.equal(p.lateNights, 0);
  const late = at(stay('2026-11-25', '2026-12-09', { actualCheckIn: '2026-11-27T15:00:00Z' }), '2026-11-28');
  assert.deepEqual([late.consumed, late.lateNights, late.arrivedDay], [3, 2, '2026-11-27']);
});
test('early arrival: revised total, original kept apart', () => {
  const p = at(stay('2026-11-25', '2026-12-09', { originalCheckInDate: iso('2026-11-27') }), '2026-11-26');
  assert.deepEqual([p.booked, p.originalBooked, p.consumed], [14, 12, 1]);
  assert.equal(at(stay('2026-11-25', '2026-12-09'), '2026-11-26').originalBooked, null);
});
test('extended and shortened: total follows departure, consumed unchanged', () => {
  const ext = at(stay('2026-11-25', '2026-12-12', { originalCheckOutDate: iso('2026-12-09') }), '2026-11-30');
  const cut = at(stay('2026-11-25', '2026-12-02'), '2026-11-30');
  assert.deepEqual([ext.booked, ext.consumed, ext.remaining], [17, 5, 12]);
  assert.deepEqual([cut.booked, cut.consumed, cut.remaining], [7, 5, 2]);
});
test('checked out: actual nights apart from booked', () => {
  const out = (checkIn, checkOut) => at(stay('2026-11-25', '2026-12-09', { status: 'CheckedOut', actualCheckIn: checkIn, actualCheckOut: checkOut }), '2026-12-20');
  const early = out('2026-11-25T14:00:00Z', '2026-11-30T09:00:00Z');
  assert.deepEqual([early.state, early.consumed, early.actualNights], ['left', null, 5]);
  assert.equal(actualText(early), 'Stayed 5 of 14 booked nights');
  assert.equal(actualText(out('2026-11-25T14:00:00Z', '2026-12-09T09:00:00Z')), 'Stayed all 14 booked nights');
  assert.equal(actualText(out('2026-11-25T14:00:00Z', '2026-12-10T09:00:00Z')), 'Stayed 15 nights · 14 booked');
  assert.equal(actualText(out('2026-11-25T14:00:00Z', '2026-11-25T20:00:00Z')), 'Left the same day · 14 nights booked');
  assert.equal(actualText(out(null, '2026-11-30T09:00:00Z')), '14 nights booked');
});
test('cancelled and expired never show consumed nights', () => {
  for (const status of ['Cancelled', 'NoShow']) assert.deepEqual(counts(at(stay('2026-11-25', '2026-12-09', { status }), '2026-11-30')), ['closed', null, null, null]);
  for (const bookingStatus of ['Cancelled', 'Expired', 'NoShow']) assert.equal(at(two('2026-11-25', '2026-12-09'), '2026-11-30', { bookingStatus }).consumed, null);
});
test('unknown hotel time: total only', () => {
  for (const today of [null, undefined, '', 'bad']) assert.equal(compactText(at(two('2026-11-25', '2026-12-09'), today)), '14 nights booked');
});
test('month end, leap day, year end and daylight saving changes', () => {
  assert.equal(nightsBetween('2026-01-31', '2026-02-01'), 1);
  assert.equal(nightsBetween('2028-02-28', '2028-03-01'), 2);
  assert.equal(nightsBetween('2026-12-30', '2027-01-02'), 3);
  assert.equal(nightsBetween('2026-03-28', '2026-03-30'), 2);
  assert.deepEqual(counts(at(two('2026-12-30', '2027-01-02'), '2027-01-01')), ['inHouse', 2, 1, 3]);
});
test('hotel midnight, not UTC or browser midnight', () => {
  const s = two('2026-12-01', '2026-12-05');
  const used = (zone, moment) => stayProgress(s, { today: hotelToday(zone, new Date(moment)) }).consumed;
  assert.equal(used('Africa/Accra', '2026-12-02T23:59:59Z'), 1);
  assert.equal(used('Africa/Accra', '2026-12-03T00:00:00Z'), 2);
  assert.equal(used('Asia/Tokyo', '2026-12-02T14:59:59Z'), 1);
  assert.equal(used('Asia/Tokyo', '2026-12-02T15:00:00Z'), 2);
  assert.equal(used('America/New_York', '2026-12-03T04:59:59Z'), 1);
  assert.equal(used('America/New_York', '2026-12-03T05:00:00Z'), 2);
  const left = stayProgress(stay('2026-12-01', '2026-12-05', { status: 'CheckedOut', actualCheckIn: '2026-12-01T01:00:00Z', actualCheckOut: '2026-12-02T16:00:00Z' }), { timeZone: 'Asia/Tokyo' });
  assert.equal(left.actualNights, 2);
});
test('matches the server nightsUsed rule for every day around a stay', () => {
  const DAY = 86400000;
  const nights = (from, to) => Math.max(0, Math.round((to.getTime() - from.getTime()) / DAY)); // glance.service.ts
  for (let length = 1; length <= 60; length += 1) {
    const from = new Date(iso('2026-12-15')); const to = new Date(from.getTime() + length * DAY);
    for (let offset = -2; offset <= length + 3; offset += 1) {
      const now = new Date(from.getTime() + offset * DAY);
      assert.equal(stayProgress({ status: 'CheckedIn', checkInDate: from, checkOutDate: to }, { today: now.toISOString().slice(0, 10) }).consumed, Math.min(nights(from, now), nights(from, to)));
    }
  }
});
test('multi-room totals and list text never blend different rooms', () => {
  const a = two('2026-11-25', '2026-12-09'); const b = two('2026-11-25', '2026-11-28');
  const list = (rooms, today = '2026-11-27', status = 'InHouse') => bookingLeavingText({ status, reservationRooms: rooms }, today);
  assert.equal(bookingNightsText([a, a]), '14 nights');
  assert.equal(bookingNightsText([a, b]), '3–14 nights, varies by room');
  assert.equal(bookingNightsText([a, { ...b, status: 'Cancelled' }]), '14 nights');
  assert.equal(list([a]), '12 nights left'); assert.equal(list([a, a]), '12 nights left');
  assert.equal(list([a, b]), 'Next departure Nov 28'); assert.equal(list([a, b], '2026-11-28'), 'Next departure today');
  assert.equal(list([a, b], '2026-11-29'), '1 room overstayed');
  assert.equal(list([a, { ...a, status: 'Reserved' }]), 'Next departure Dec 9');
  assert.equal(list([a, { ...b, status: 'CheckedOut' }]), 'Next departure Dec 9');
  assert.equal(list([a, { ...b, status: 'NoShow' }]), '12 nights left');
  assert.equal(list([{ ...a, status: 'Reserved' }]), null);
  assert.equal(list([a], null), null); assert.equal(list([a], '2026-11-27', 'Cancelled'), null);
});
