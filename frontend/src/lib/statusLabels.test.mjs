import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingStatusLabel, expiryReason } from './statusLabels.js';

test('a booking with checked-out and expired rooms reads Completed; otherwise unchanged', () => {
  assert.equal(bookingStatusLabel('Completed', [{ status: 'CheckedOut' }, { status: 'NoShow' }]), 'Completed');
  assert.equal(bookingStatusLabel('Completed', [{ status: 'CheckedOut' }]), 'Checked out');
  assert.equal(bookingStatusLabel('Completed'), 'Checked out');
  assert.equal(bookingStatusLabel('NoShow', [{ status: 'NoShow' }]), 'Expired');
});

test('both expired kinds read Expired, each with its own reason; cancelled is not expired', () => {
  assert.equal(bookingStatusLabel('Expired'), 'Expired');
  assert.equal(expiryReason('NoShow'), 'Did not arrive');
  assert.equal(expiryReason('Expired'), 'Payment not completed');
  assert.equal(expiryReason('Cancelled'), null);
});
