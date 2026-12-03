import { Link } from 'react-router-dom';
import { Eye, Undo2, XCircle } from 'lucide-react';
import RefundApprovalBadge from './RefundApprovalBadge';
import ReservationPaymentStatus from './ReservationPaymentStatus';
import { BookingTags, RoomChips, StatusBadge, canCancel, codeOf, guestNameOf, guestPhoneOf } from './BookingBits';
import { bookingLeavingText } from '../../lib/stayProgress';
import { stayDates } from '../../lib/bookingViews';

// One booking in the desktop table.
export default function BookingRow({ res, today, hotelDate, highlighted, canRefund, onCancel }) {
  const id = res.reservationId;
  const dates = stayDates(res.checkInDate, res.checkOutDate, today);
  const leaving = bookingLeavingText(res, hotelDate);
  const closed = ['Cancelled', 'Expired'].includes(res.status);
  return (
    <tr data-booking={id} className={highlighted ? 'bg-primary-50/70' : 'border-b border-border last:border-0 hover:bg-secondary-50/50'}>
      <td className="px-4 py-4">
        <p className="text-sm font-bold tracking-wider text-primary-600">{codeOf(res)}</p>
        <p className="mt-0.5 text-xs font-medium text-text">{guestNameOf(res)}</p>
        <p className="mt-0.5 text-xs text-text-muted">{guestPhoneOf(res) || 'N/A'}</p>
        <BookingTags res={res} />
      </td>
      <td className="px-4 py-4 text-sm font-medium text-text"><RoomChips res={res} fallback="N/A" /></td>
      <td className="px-4 py-4 text-sm text-text-muted">
        <span className="whitespace-nowrap">{dates.checkIn} <span className="mx-1">→</span></span> <span className="whitespace-nowrap">{dates.checkOut}</span>
        <span className="block text-xs">{dates.nights}</span>
        {leaving && <span className={`block text-xs font-semibold ${/overstayed/i.test(leaving) ? 'text-danger-700' : 'text-primary-700'}`}>{leaving}</span>}
      </td>
      <td className="px-4 py-4">
        <div className="flex flex-col gap-1.5"><StatusBadge res={res} /><RefundApprovalBadge reservation={res} /></div>
      </td>
      <td className="px-4 py-4 text-right"><ReservationPaymentStatus reservation={res} showTotal align="right" compact /></td>
      <td className="px-4 py-4 text-right">
        <div className="flex items-center justify-end gap-2">
          <Link to={`/reservations/${id}`} className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-primary-200 bg-primary-50 px-3 py-1.5 text-xs font-semibold text-primary-700 hover:bg-primary-100" aria-label={`Open booking ${codeOf(res)}`}><Eye size={14} /> Open booking</Link>
          {closed && Number(res.refundDue) <= 0 && res.refunds?.length > 0
            ? <Link to={`/reservations/${id}#refunds`} className="inline-flex min-h-11 items-center rounded-lg border border-border px-3 text-xs font-semibold text-primary-700">Refund history</Link>
            : closed && res.refundStatus === 'Pending' && canRefund && <Link to={`/reservations/${id}#refunds`} className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-danger-200 px-3 py-1.5 text-xs font-semibold text-danger-600 transition hover:bg-danger-50"><Undo2 size={14} /> Manage refund</Link>}
          {canCancel(res) && <button onClick={() => onCancel(res)} className="inline-flex items-center gap-1 rounded-md border border-danger-200 px-3 py-1.5 text-xs font-semibold text-danger-600 transition hover:bg-danger-50"><XCircle size={14} /> Cancel</button>}
        </div>
      </td>
    </tr>
  );
}
