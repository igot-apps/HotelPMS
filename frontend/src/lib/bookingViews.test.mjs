import test from 'node:test';
import assert from 'node:assert/strict';
import { sortOptions, stayDates, tabForDates, tabForStatus, tabFromParams } from './bookingViews.js';

const tab = (query) => tabFromParams(new URLSearchParams(query));
test('Today is the default; links with a search, status, dates or a booking open over every booking', () => {
  assert.equal(tab(''), 'today');
  assert.equal(tab('new=1&room=4'), 'today');
  assert.equal(tab('search=024&back=dashboard'), 'all');
  assert.equal(tab('status=InHouse'), 'all');
  assert.equal(tab('fromDate=2026-12-01&toDate=2026-12-31'), 'all');
  assert.equal(tab('open=abc&do=checkin'), 'all');
  assert.equal(tab('view=past&status=Cancelled'), 'past');
  assert.equal(tab('view=bogus'), 'today');
});
test('status and date filters move to All unless they fit Past', () => {
  assert.equal(tabForStatus('today', 'Cancelled'), 'all');
  assert.equal(tabForStatus('past', 'Cancelled'), 'past');
  assert.equal(tabForStatus('past', 'InHouse'), 'all');
  assert.equal(tabForStatus('upcoming', 'all'), 'upcoming');
  assert.equal(tabForDates('today'), 'all'); assert.equal(tabForDates('past'), 'past');
});
test('stay dates never shift and show the year only when it differs', () => {
  assert.deepEqual(stayDates('2026-12-03T00:00:00.000Z', '2026-12-04T00:00:00.000Z', '2026-12-03'), { checkIn: 'Dec 3', checkOut: 'Dec 4', nights: '1 night' });
  assert.equal(stayDates('2026-12-30T00:00:00.000Z', '2027-01-02T00:00:00.000Z', '2026-12-03').checkOut, 'Jan 2, 2027');
});
test('each tab offers no duplicate sort', () => {
  assert.deepEqual(sortOptions('all').map(([key]) => key), ['', 'arrival', 'departure']);
  assert.deepEqual(sortOptions('upcoming').map(([key]) => key), ['', 'departure', 'booked']);
});
