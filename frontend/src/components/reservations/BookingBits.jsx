import { Globe, ConciergeBell } from 'lucide-react';
import { bookingStatusLabel, expiryReason, roomStatusLabel, roomStatusTone } from '../../lib/statusLabels';

// Small pieces shared by the booking row (desktop) and card (phone).
const STATUS_TONE = {
  Confirmed: 'bg-primary-50 text-primary-700 ring-1 ring-primary-600/20',
  InHouse: 'bg-success-50 text-success-700 ring-1 ring-success-600/20',
  Cancelled: 'bg-danger-50 text-danger-700 ring-1 ring-danger-600/20',
  NoShow: 'bg-orange-50 text-orange-700 ring-1 ring-orange-600/20',
  Expired: 'bg-warning-50 text-warning-700 ring-1 ring-warning-600/20',
};
export const guestNameOf = (res) => res.guestNameSnapshot || res.platformGuest?.fullName || res.propertyGuest?.fullName || 'Guest name unavailable';
export const guestPhoneOf = (res) => res.guestPhoneSnapshot || res.platformGuest?.phone || res.propertyGuest?.phone;
export const codeOf = (res) => res.confirmationCode || `#${res.reservationId.slice(0, 8)}`;
// Cancel only before anyone is in the room (same rule as the server).
export const canCancel = (res) => ['Pending', 'Confirmed'].includes(res.status) && !res.reservationRooms?.some((stay) => stay.status === 'CheckedIn');

export function StatusBadge({ res }) {
  const reason = expiryReason(res.status);
  return (
    <span className="inline-flex flex-col items-start gap-1">
      <span className={`inline-flex whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_TONE[res.status] || 'bg-secondary-100 text-secondary-700'}`}>{bookingStatusLabel(res.status, res.reservationRooms)}</span>
      {reason && <span className="text-xs text-text-muted">{reason}</span>}
    </span>
  );
}

export function BookingTags({ res }) {
  const Icon = res.bookedBy === 'online' ? Globe : ConciergeBell;
  return (
    <span className="mt-1.5 flex flex-wrap gap-1.5">
      {res.bookedBy && (
        <span title={res.bookedBy === 'online' ? "Guest booked through the hotel's website" : 'Receptionist created the booking'} className="inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-secondary-100 px-2 py-0.5 text-xs font-medium text-secondary-700">
          <Icon size={12} aria-hidden="true" /> {res.bookedBy === 'online' ? 'Online' : 'Front desk'}
        </span>
      )}
      {res.lateArrival && <span className="whitespace-nowrap rounded-full bg-warning-50 px-2 py-0.5 text-xs font-semibold text-warning-700">Late arrival</span>}
      {res.overdueCheckout && <span className="whitespace-nowrap rounded-full bg-danger-50 px-2 py-0.5 text-xs font-semibold text-danger-700">Overdue checkout</span>}
    </span>
  );
}

// Every room of the booking with its own status, so partly checked-in/out bookings are clear at a glance.
export function RoomChips({ res, fallback }) {
  const stays = res.reservationRooms || [];
  const rooms = stays.map((stay) => stay.room?.roomNumber || stay.roomNumberSnapshot || 'Removed').join(', ') || fallback;
  if (!stays.length || (stays.length === 1 && ['Cancelled', 'Expired', 'NoShow'].includes(res.status))) return <span>{rooms}</span>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {stays.map((stay) => (
        <li key={stay.reservationRoomId} className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ${roomStatusTone(stay.status)}`}>
          {stay.room?.roomNumber || stay.roomNumberSnapshot || 'Removed'} · {roomStatusLabel(stay.status)}
        </li>
      ))}
    </ul>
  );
}
