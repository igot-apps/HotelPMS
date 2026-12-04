import { useState } from 'react';
import { OWING_REASONS } from './CheckoutOwingDialog';

// A suggestion is plain text, or { text, when } shown only when `when(context)` is true.
// Context (all optional; unknown = show): status (booking status), arrived (guest is in or was in the room), paid (money taken or booking confirmed).
const cancelled = c => c.status === undefined || c.status === 'Cancelled';
const notCancelled = c => c.status === undefined || c.status !== 'Cancelled';
const arrived = c => c.arrived !== false;
const notArrived = c => c.arrived !== true;
const suggestions = {
  refund: [{ text: 'Reservation was cancelled and a refund is due.', when: cancelled }, 'Guest paid more than the booking total.', { text: 'Guest decided to reduce the stay.', when: notCancelled }, { text: 'Guest departed early and the charges were corrected.', when: notCancelled }, { text: 'Payment arrived after the room hold expired.', when: c => c.status === undefined || c.status === 'Expired' }],
  'reject-correction': ['The requested correction is not appropriate for this booking.', 'Reservation details have changed. Please submit an updated request.', 'Please confirm the details with the guest before requesting this correction.'],
  cancel: ['Guest changed their plans.', { text: 'Guest did not confirm or pay.', when: c => c.paid !== true }, 'Duplicate booking.', 'Booking was created by mistake.', 'Guest booked somewhere else.'],
  extend: ['Guest requested a longer stay.', 'Travel plans changed.'],
  'reverse-refund': ['Refund was recorded but the money was not returned.', 'Refund was recorded twice.', 'Refund amount was entered incorrectly.', 'Refund was recorded on the wrong booking.'],
  'guest-cancel': ['My travel plans have changed.', 'I selected the wrong dates or room.', 'I made a duplicate reservation.', 'I no longer need accommodation.'],
  'undo-checkin': ['Checked in the wrong guest or room by mistake.', 'Guest has not arrived; check-in was recorded too early.', 'Check-in was recorded on the wrong reservation.'],
  'undo-checkout': ['Checked out the wrong guest or room by mistake.', 'Guest is still staying; checkout was recorded too early.'],
  'early-arrival': ['Guest arrived before the booked date.', 'Guest asked to start the stay earlier.'],
  'undo-early-arrival': ['Early arrival was recorded by mistake.', 'Guest decided not to stay early.', 'The wrong early-arrival choice was selected.'],
  restore: ['Cancelled the wrong reservation by mistake.', 'Guest confirmed they still need the reservation.'],
  'correct-date': ['Guest requested a longer stay.', 'Guest requested an earlier departure.', 'Departure date was entered incorrectly.'],
  'change-arrival': ['Guest asked to arrive on another day.', 'Arrival date was entered incorrectly.', 'Travel plans changed.'],
  'correct-price': ['Price agreed with the guest.', 'Price was entered incorrectly.', { text: 'Discount for a problem during the stay.', when: arrived }],
  'cancel-room': ['Guest needs fewer rooms.', 'Room was added by mistake.'],
  'add-room': ['Guest needs another room.', 'Room was left out of the booking.'],
  'late-entry': ['Guest arrived after midnight.', 'No power or internet when the guest arrived.', 'The stay was not recorded by the previous shift.'],
  'actual-departure': ['Guest left earlier than check-out was recorded.', 'Check-out was recorded late.'],
  'reverse-charge': ['Charge was added to the wrong booking.', 'Charge was added twice.', 'Amount was entered incorrectly.', 'Guest did not use this.'],
  transfer: ['The room is under maintenance.', { text: 'Guest reported a maintenance problem.', when: arrived }, 'Guest requested a different room.', { text: 'Wrong room was assigned at check-in.', when: arrived }, { text: 'Wrong room was assigned when booking.', when: notArrived }],
  'correct-payment': ['Payment amount was entered incorrectly.', 'Payment was recorded twice.', 'Payment was recorded against the wrong reservation.', 'Payment was recorded but no money was received.'],
  'credit-checkout': OWING_REASONS.filter(reason => reason !== 'Other'),
};

export default function ReasonSelect({ action, value, onChange, className, disabled, context = {} }) {
  const [custom, setCustom] = useState(false);
  const options = (suggestions[action] || ['Incorrect details were recorded.', 'Guest requested a change.'])
    .filter(item => typeof item === 'string' || item.when(context))
    .map(item => (typeof item === 'string' ? item : item.text));
  const selected = custom || (value && !options.includes(value)) ? 'other' : value;
  return <div className="space-y-2">
    <label className="block text-sm text-text">Reason
      <select required value={selected} disabled={disabled} className={className} onChange={event => {
        setCustom(event.target.value === 'other');
        onChange(event.target.value === 'other' ? '' : event.target.value);
      }}>
        <option value="">Select a reason</option>
        {options.map(reason => <option key={reason} value={reason}>{reason}</option>)}
        <option value="other">Other — enter a custom reason</option>
      </select>
    </label>
    {selected === 'other' && <label className="block text-sm text-text">Custom reason
      <textarea required minLength={5} maxLength={500} value={value} disabled={disabled} onChange={event => onChange(event.target.value)} className={className} />
    </label>}
  </div>;
}
