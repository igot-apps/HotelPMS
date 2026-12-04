import { Fragment, useState } from 'react';
import { printWithFallback } from '../../lib/printReceipt';
import PrintUnavailableNotice from './PrintUnavailableNotice';
import useReceiptPrint, { reprintLabel } from '../../hooks/useReceiptPrint';
import { X, Printer } from 'lucide-react';
import { formatPaymentMethod } from '../../utils/payment';
import { serverNow } from '../../lib/serverClock';
import { hotelToday } from '../../lib/period';

export default function ReceiptModal({ isOpen, onClose, reservation, stats }) {
  const [printUnavailable, setPrintUnavailable] = useState(false);
  const { record, recordThenPrint } = useReceiptPrint(reservation?.reservationId, 'A4');
  if (!isOpen || !reservation) return null;

  // Prints as before; if a phone never opens its print screen, offer Share instead.
  const handlePrint = () => { setPrintUnavailable(false); recordThenPrint(() => printWithFallback(() => setPrintUnavailable(true))); };

  const formatDate = (dateStr) => new Date(dateStr).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const formatCurrency = (val) => parseFloat(val || 0).toFixed(2);
  const receiptReference = reservation.confirmationCode || `#${reservation.reservationId?.slice(0, 8).toUpperCase()}`;
  // Bookings carry the guest as propertyGuest (desk) or platformGuest (online).
  const guest = reservation.guest || reservation.propertyGuest || reservation.platformGuest || {};
  const printedAt = serverNow() || new Date(); // hotel (and test) clock, not the computer's
  const nightsLabel = (n) => `${n} night${n === 1 ? '' : 's'}`;
  const penaltyOf = (room) => parseFloat(room.earlyDeparturePenalty || 0);
  // Checked out before the booked departure without shortening the stay: every booked night stays charged.
  const leftEarlyOn = (room) => {
    if (room.status !== 'CheckedOut' || !room.actualCheckOut) return null;
    const left = hotelToday(reservation.property?.timezone, new Date(room.actualCheckOut));
    return left && left < String(room.checkOutDate).slice(0, 10) ? new Date(`${left}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : null;
  };
  const getRoomNights = (room) => Math.max(0, Math.ceil(
    (new Date(room.checkOutDate || reservation.checkOutDate) - new Date(room.checkInDate || reservation.checkInDate))
      / (1000 * 60 * 60 * 24)
  ));
  const latestCheckOutDate = reservation.reservationRooms?.filter(room => !room.removedAt).reduce((latest, room) => {
    const roomCheckOut = new Date(room.checkOutDate || reservation.checkOutDate);
    return roomCheckOut > latest ? roomCheckOut : latest;
  }, new Date(reservation.checkOutDate)) || new Date(reservation.checkOutDate);
  const nights = reservation.reservationRooms?.filter(room => !room.removedAt).reduce((maximum, room) => Math.max(maximum, getRoomNights(room)), 0)
    || Math.max(0, Math.ceil((latestCheckOutDate - new Date(reservation.checkInDate)) / (1000 * 60 * 60 * 24)));

  return (
    <div className="mobile-dialog-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm print-modal-wrapper">
      <div className="bg-white w-full max-w-2xl rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col print-modal-wrapper">
        
        {/* Screen-only Header (Hidden when printing) */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-b border-gray-200 print:hidden">
          <h2 className="min-w-0 text-lg font-bold text-gray-800">Guest Folio / Receipt</h2>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={handlePrint} className="inline-flex items-center gap-2 px-4 py-2 bg-primary-600 text-white text-sm font-semibold rounded-lg hover:bg-primary-700 transition">
              <Printer size={16} /> Print / Save as PDF
            </button>
            <button aria-label="Close receipt" onClick={onClose} className="p-2 rounded-lg hover:bg-gray-100 text-gray-500 transition">
              <X size={20} />
            </button>
          </div>
        </div>

        {printUnavailable && <PrintUnavailableNotice contentId="print-receipt-content" title="Guest receipt" />}

        {/* Scrollable Area */}
        <div className="flex-1 overflow-y-auto p-8 print-scroll-area">
          
          {/* THE ACTUAL RECEIPT CONTENT (This ID is targeted by the CSS) */}
          <div className="max-w-md mx-auto font-sans text-gray-800" id="print-receipt-content">
            
            {/* Hotel Header */}
            <div className="text-center border-b-2 border-gray-800 pb-4 mb-6">
              <h1 className="text-2xl font-bold tracking-tight">{reservation.property?.propertyName || 'Hotel PMS'}</h1>
              {reservation.property?.address && <p className="text-sm text-gray-600 mt-1">{reservation.property.address}</p>}
              {[reservation.property?.city, reservation.property?.country].filter(Boolean).join(', ') && <p className="text-sm text-gray-600">{[reservation.property?.city, reservation.property?.country].filter(Boolean).join(', ')}</p>}
              {reservation.property?.primaryPhone && <p className="text-sm text-gray-600">Tel: {reservation.property.primaryPhone}</p>}
            </div>

            {/* Receipt Info */}
            <div className="flex justify-between text-sm mb-6">
              <div>
                <p className="font-bold text-gray-900">GUEST FOLIO / RECEIPT</p>
                <p className="text-gray-600">Date: {formatDate(printedAt)}</p>
                {reprintLabel(record) && <p className="text-xs text-gray-600">{reprintLabel(record)}</p>}
              </div>
              <div className="text-right">
                <p className="text-gray-600">Status: <span className="font-bold text-gray-900">{reservation.status}</span></p>
              </div>
            </div>

            <div className="mb-6 rounded-lg border-2 border-gray-800 px-4 py-2 text-center">
              <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-gray-600">Booking code</p>
              <p className="text-xl font-bold tracking-wider text-gray-900">{receiptReference}</p>
            </div>

            {/* Guest Info */}
            <div className="mb-6 p-3 bg-gray-50 rounded-lg print:bg-gray-100 print:p-2 print:border print:border-gray-300">
              <p className="text-xs font-bold text-gray-500 uppercase mb-1">Guest Details</p>
              <p className="text-sm font-bold text-gray-900">{guest.fullName || '—'}</p>
              {[guest.phone, guest.email].filter(Boolean).join(' • ') && <p className="text-xs text-gray-600">{[guest.phone, guest.email].filter(Boolean).join(' • ')}</p>}
              {guest.idNumber && <p className="text-xs text-gray-600">ID: {guest.idNumber}</p>}
            </div>

            {/* Stay Details */}
            <div className="mb-4">
              <p className="text-xs font-bold text-gray-500 uppercase mb-2">Stay Details</p>
              <div className="grid grid-cols-3 gap-2 text-sm">
                <div>
                  <p className="text-gray-600 text-xs">Check-in</p>
                  <p className="font-semibold">{formatDate(reservation.checkInDate)}</p>
                </div>
                <div>
                  <p className="text-gray-600 text-xs">Departure date</p>
                  <p className="font-semibold">{formatDate(latestCheckOutDate)}</p>
                </div>
                <div>
                  <p className="text-gray-600 text-xs">Nights</p>
                  <p className="font-semibold">{nights}</p>
                </div>
              </div>
            </div>

            {/* Charges Table */}
            <div className="mb-4">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b-2 border-gray-300">
                    <th className="text-left py-2 text-xs font-bold text-gray-500 uppercase">Description</th>
                    <th className="text-center py-2 text-xs font-bold text-gray-500 uppercase">Qty</th>
                    <th className="text-right py-2 text-xs font-bold text-gray-500 uppercase">Rate</th>
                    <th className="text-right py-2 text-xs font-bold text-gray-500 uppercase">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {reservation.reservationRooms?.map((rr) => {
                    if (rr.removedAt) return penaltyOf(rr) > 0 ? <tr key={rr.reservationRoomId} className="border-b border-gray-100"><td className="py-2 text-gray-700" colSpan={3}>Cancelled room {rr.roomNumberSnapshot} (kept)</td><td className="text-right py-2 font-semibold text-gray-900">{formatCurrency(penaltyOf(rr))}</td></tr> : null;
                    const rate = parseFloat(rr.agreedPricePerNight || 0);
                    const roomNights = getRoomNights(rr);
                    const subtotal = rate * roomNights;
                    return (
                      <Fragment key={rr.reservationRoomId}>
                      <tr className="border-b border-gray-100">
                        <td className="py-2">
                          <p className="font-semibold text-gray-900">Room {rr.room?.roomNumber || rr.roomNumberSnapshot || 'Removed'}</p>
                          <p className="text-xs text-gray-500">{rr.roomType?.typeName || rr.room?.roomType?.typeName || rr.roomTypeNameSnapshot || 'Room type removed'}</p>
                        </td>
                        <td className="text-center py-2 text-gray-700">{roomNights}</td>
                        <td className="text-right py-2 text-gray-700">{formatCurrency(rate)}</td>
                        <td className="text-right py-2 font-semibold text-gray-900">{formatCurrency(subtotal)}</td>
                      </tr>
                      {parseFloat(rr.usedNightsAdjustment || 0) !== 0 && (
                        <tr className="border-b border-gray-100">
                          <td className="py-2 text-gray-700" colSpan={3}>Nights before the room change (earlier price)</td>
                          <td className="text-right py-2 font-semibold text-gray-900">{formatCurrency(parseFloat(rr.usedNightsAdjustment))}</td>
                        </tr>
                      )}
                      {penaltyOf(rr) > 0 && (
                        <tr className="border-b border-gray-100">
                          <td className="py-2 text-gray-700" colSpan={3}>Early departure charge · Room {rr.room?.roomNumber || rr.roomNumberSnapshot || 'Removed'}</td>
                          <td className="text-right py-2 font-semibold text-gray-900">{formatCurrency(penaltyOf(rr))}</td>
                        </tr>
                      )}
                      {leftEarlyOn(rr) && (
                        <tr className="border-b border-gray-100">
                          <td className="py-2 text-xs text-gray-500" colSpan={4}>Guest left early on {leftEarlyOn(rr)}. All booked nights are charged.</td>
                        </tr>
                      )}
                      </Fragment>
                    );
                  })}
                  {reservation.charges?.map((charge) => <tr key={`c${charge.chargeId}`} className="border-b border-gray-100"><td className="py-2 text-gray-700" colSpan={3}>{charge.description}</td><td className="text-right py-2 font-semibold text-gray-900">{formatCurrency(charge.amount)}</td></tr>)}
                </tbody>
              </table>
            </div>

            {/* Totals */}
            <div className="border-t-2 border-gray-800 pt-2 mb-6">
              <div className="flex justify-between text-sm py-1">
                <span className="text-gray-700">Subtotal</span>
                <span className="font-semibold text-gray-900">{formatCurrency(stats?.totalAmount)} GHS</span>
              </div>
              <div className="flex justify-between text-sm py-1">
                <span className="text-gray-700">Total Paid</span>
                <span className="font-semibold text-green-600">{formatCurrency(stats?.totalPaid)} GHS</span>
              </div>
              <div className="flex justify-between text-base py-2 border-t border-gray-300 mt-2">
                <span className="font-bold text-gray-900">Balance Due</span>
                <span className="font-bold text-gray-900">{formatCurrency(stats?.balanceDue)} GHS</span>
              </div>
            </div>

            {/* Payment History */}
            {reservation.payments?.length > 0 && (
              <div className="mb-6">
                <p className="text-xs font-bold text-gray-500 uppercase mb-2">Payment History</p>
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-gray-300">
                      <th className="text-left py-1">Date</th>
                      <th className="text-left py-1">Method</th>
                      <th className="text-left py-1">Reference</th>
                      <th className="text-right py-1">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reservation.payments.map(p => (
                      <tr key={p.paymentId} className="border-b border-gray-100">
                        <td className="py-1">{formatDate(p.paymentDate)}</td>
                        <td className="py-1">{formatPaymentMethod(p.paymentMethod)} · {p.status}</td>
                        <td className="py-1 text-gray-500">{p.gatewayReference || '-'}</td>
                        <td className="text-right py-1 font-semibold">{formatCurrency(p.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Footer & Signatures */}
            <div className="text-center mt-12 pt-6 border-t border-gray-200">
              <p className="text-sm font-semibold text-gray-800 mb-1">Thank you for staying with us!</p>
              <p className="text-xs text-gray-500 mb-6">We look forward to welcoming you back.</p>
              
              <div className="flex justify-between mt-12 text-xs text-gray-600">
                <div className="text-center">
                  <div className="border-t border-gray-400 w-32 pt-1">Guest Signature</div>
                </div>
                <div className="text-center">
                  <div className="border-t border-gray-400 w-32 pt-1">Authorized Signature</div>
                </div>
              </div>
              
              <p className="text-[10px] text-gray-400 mt-8">Generated by {reservation.property?.propertyName || 'Hotel PMS'} • {printedAt.toLocaleString()}</p>
            </div>
          </div>
        </div>
      </div>

      {/* 🖨️ BULLETPROOF PRINT STYLES */}
      <style>{`
        @media print {
          /* 1. Hide EVERYTHING on the screen */
          body * {
            visibility: hidden !important;
          }
          
          /* 2. Show ONLY the receipt and its children */
          #print-receipt-content, #print-receipt-content * {
            visibility: visible !important;
          }
          
          /* 3. Break the receipt out of the modal overlay and place it at the top of the page */
          #print-receipt-content {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 20px !important;
            background: white !important;
            box-shadow: none !important;
            border: none !important;
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
            display: block !important;
          }

          /* 4. Force ALL parent modal containers to stop acting as fixed overlays or clipping content */
          .print-modal-wrapper, .print-scroll-area {
            position: static !important;
            inset: auto !important;
            background: transparent !important;
            backdrop-filter: none !important;
            display: block !important;
            padding: 0 !important;
            margin: 0 !important;
            width: 100% !important;
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
            box-shadow: none !important;
            border: none !important;
            transform: none !important;
          }
          
          /* 5. Force browsers to print background colors and borders */
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }

          @page {
            margin: 1.5cm;
            size: A4;
          }
        }
      `}</style>
    </div>
  );
}
