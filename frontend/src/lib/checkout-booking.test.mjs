import test from 'node:test';
import assert from 'node:assert/strict';
import { reusableCheckoutBooking, checkoutBookingKey } from './checkout-booking.mjs';

test('the assistant and the checkout page build the same key for the same stay', () => {
  // The hotel assistant prepares the booking and hands it to the checkout page.
  // If the two keys differ, the guest ends up with two bookings for one stay.
  const stay = { propertyCode: 'l400', roomTypeId: 7, checkIn: '2026-12-05', checkOut: '2026-12-07' };
  const fromAssistant = checkoutBookingKey({ ...stay, guestId: 42 });
  const fromCheckout = checkoutBookingKey({ ...stay, guestId: 42 });
  assert.equal(fromAssistant, fromCheckout);
  assert.equal(fromAssistant, 'l400:7:2026-12-05:2026-12-07:42');
});

test('a different guest, room or date never reuses another booking', () => {
  const base = { propertyCode: 'l400', roomTypeId: 7, checkIn: '2026-12-05', checkOut: '2026-12-07', guestId: 42 };
  const key = checkoutBookingKey(base);
  for (const change of [{ guestId: 43 }, { roomTypeId: 8 }, { checkIn: '2026-12-06' }, { checkOut: '2026-12-08' }]) {
    assert.notEqual(checkoutBookingKey({ ...base, ...change }), key);
  }
});

const saved = { key: 'hotel:room:dates:guest', reservationId: 'old-booking' };
test('released checkout is discarded so the same room and dates can be booked again', async () => {
  assert.equal(await reusableCheckoutBooking(saved, saved.key, async id => {
    assert.equal(id, 'old-booking'); return { status: 'released' };
  }), null);
});
test('active, uncertain, and paid checkouts are retained to avoid duplicate bookings', async () => {
  for (const status of ['pending', 'unknown', 'unpaid', 'paid']) {
    assert.equal(await reusableCheckoutBooking(saved, saved.key, async () => ({ status })), saved);
  }
});
test('status failures preserve duplicate prevention rather than authorizing a new booking', async () => {
  await assert.rejects(reusableCheckoutBooking(saved, saved.key, async () => { throw new Error('Offline'); }), /Offline/);
});
test('unrelated dates or guests do not reuse a saved booking', async () => {
  assert.equal(await reusableCheckoutBooking(saved, 'other', async () => { throw new Error('Must not check another booking'); }), null);
});
