import { useState } from 'react';

const suggestions = {
  refund: ['Reservation was cancelled and a refund is due.', 'Guest decided to reduce the stay.', 'Guest departed early and the charges were corrected.', 'Payment arrived after the room hold expired.'],
  'reject-correction': ['The requested correction is not appropriate for this booking.', 'Reservation details have changed. Please submit an updated request.', 'Please confirm the details with the guest before requesting this correction.'],
  cancel: ['Guest changed their plans.', 'Guest did not confirm or pay.', 'Duplicate booking.', 'Booking was created by mistake.', 'Guest booked somewhere else.'],
  extend: ['Guest requested a longer stay.', 'Travel plans changed.', 'Departure date was entered incorrectly.'],
  'reverse-refund': ['Refund was recorded but the money was not returned.', 'Refund was recorded twice.', 'Refund amount was entered incorrectly.', 'Refund was recorded on the wrong booking.'],
  'guest-cancel': ['My travel plans have changed.', 'I selected the wrong dates or room.', 'I made a duplicate reservation.', 'I no longer need accommodation.'],
  'undo-checkin': ['Checked in the wrong guest or room by mistake.', 'Guest has not arrived; check-in was recorded too early.', 'Check-in was recorded on the wrong reservation.'],
  'undo-checkout': ['Checked out the wrong guest or room by mistake.', 'Guest is still staying; checkout was recorded too early.'],
  'early-arrival': ['Guest arrived before the booked date.', 'Guest asked to start the stay earlier.'],
  'undo-early-arrival': ['Early arrival was recorded by mistake.', 'Guest decided not to stay early.', 'The wrong early-arrival choice was selected.'],
  restore: ['Cancelled the wrong reservation by mistake.', 'Guest confirmed they still need the reservation.'],
  'correct-date': ['Guest requested a longer stay.', 'Guest requested an earlier departure.', 'Departure date was entered incorrectly.'],
  'change-arrival': ['Guest asked to arrive on another day.', 'Arrival date was entered incorrectly.', 'Travel plans changed.'],
  'correct-price': ['Price agreed with the guest.', 'Price was entered incorrectly.', 'Discount for a problem during the stay.'],
  'cancel-room': ['Guest needs fewer rooms.', 'Room was added by mistake.'],
  'add-room': ['Guest needs another room.', 'Room was left out of the booking.'],
  'late-entry': ['Guest arrived after midnight.', 'No power or internet when the guest arrived.', 'The stay was not recorded by the previous shift.'],
  'actual-departure': ['Guest left earlier than check-out was recorded.', 'Check-out was recorded late.'],
  'reverse-charge': ['Charge was added to the wrong booking.', 'Charge was added twice.', 'Amount was entered incorrectly.', 'Guest did not use this.'],
  transfer: ['Guest reported a maintenance problem.', 'Guest requested a different room.', 'Wrong room was assigned at check-in.'],
  'correct-payment': ['Payment amount was entered incorrectly.', 'Payment was recorded twice.', 'Payment was recorded against the wrong reservation.', 'Payment was recorded but no money was received.'],
  'credit-checkout': ['Guest will pay the balance later.', 'Company account will settle the outstanding balance.', 'Guest and manager agreed on a payment arrangement.'],
};

export default function ReasonSelect({ action, value, onChange, className, disabled }) {
  const [custom, setCustom] = useState(false);
  const options = suggestions[action] || ['Incorrect details were recorded.', 'Guest requested a change.'];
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
