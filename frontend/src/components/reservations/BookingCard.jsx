import { Link } from 'react-router-dom';
import { Eye, Undo2, XCircle } from 'lucide-react';
import RefundApprovalBadge from './RefundApprovalBadge';
import ReservationPaymentStatus from './ReservationPaymentStatus';
import { BookingTags, RoomChips, StatusBadge, canCancel, codeOf, guestNameOf, guestPhoneOf } from './BookingBits';
import { bookingLeavingText } from '../../lib/stayProgress';
import { stayDates } from '../../lib/bookingViews';

// One booking on a phone.
export default function BookingCard({ res, today, hotelDate, highlighted, canRefund, onCancel }) {
  const id = res.reservationId;
  const dates = stayDates(res.checkInDate, res.checkOutDate, today);
  const leaving = bookingLeavingText(res, hotelDate);
  const phone = guestPhoneOf(res);
  return (
    <article data-booking={id} className={`overflow-hidden rounded-xl border bg-surface shadow-sm ${highlighted ? 'border-primary-400 ring-2 ring-primary-500/30' : 'border-border'}`}>
      <div className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-bold uppercase tracking-wide text-primary-700">{codeOf(res)}</p>
            <p className="mt-2 text-xs text-text-muted">Booking contact</p>
            <h3 className="mt-1 break-words text-base font-bold leading-snug text-text">{guestNameOf(res)}</h3>
            {phone && <p className="mt-0.5 text-sm text-text-muted">{phone}</p>}
          </div>
          <div className="shrink-0"><StatusBadge res={res} /></div>
        </div>
        <BookingTags res={res} />

        <div className="mt-4 grid grid-cols-2 gap-3 rounded-lg bg-secondary-50/70 p-3 text-sm">
          <div className="min-w-0">
            <p className="text-xs font-medium text-text-muted">Stay dates</p>
            <p className="mt-1 font-semibold text-text">{dates.checkIn} – {dates.checkOut}</p>
            <p className="text-xs text-text-muted">{dates.nights}</p>
            {leaving && <p className={`block text-xs font-semibold ${/overstayed/i.test(leaving) ? 'text-danger-700' : 'text-primary-700'}`}>{leaving}</p>}
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-text-muted">Room{res.reservationRooms?.length === 1 ? '' : 's'}</p>
            <div className="mt-1"><RoomChips res={res} fallback="Not assigned" /></div>
          </div>
        </div>

        <RefundApprovalBadge reservation={res} />
        <div className="mt-3"><ReservationPaymentStatus reservation={res} showTotal /></div>

        <div className="mt-2 flex gap-2">
          {['Cancelled', 'Expired'].includes(res.status) && res.refundStatus === 'Pending' && canRefund && (
            <Link to={`/reservations/${id}#refunds`} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-danger-200 bg-danger-50 px-3 text-sm font-semibold text-danger-700">
              <Undo2 size={16} /> Manage refund {parseFloat(res.refundDue || 0).toFixed(2)} GHS
            </Link>
          )}
          {['Cancelled', 'Expired'].includes(res.status) && Number(res.refundDue) <= 0 && res.refunds?.length > 0 && <Link to={`/reservations/${id}#refunds`} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-border px-3 text-sm font-semibold text-primary-700">Refund history</Link>}
          <Link to={`/reservations/${id}`} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-lg border border-primary-200 bg-primary-50 px-3 text-sm font-semibold text-primary-700 hover:bg-primary-100">
            <Eye size={16} /> Open booking
          </Link>
        </div>

        {/* Always visible so staff don't have to look for it; it still asks for confirmation. Rooms whose guest never arrives expire automatically on the departure date. */}
        {canCancel(res) && (
          <div className="mt-2 flex gap-2">
            <button onClick={() => onCancel(res)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-danger-200 px-3 text-sm font-semibold text-danger-700 hover:bg-danger-50"><XCircle size={16} /> Cancel booking</button>
          </div>
        )}
      </div>
    </article>
  );
}
