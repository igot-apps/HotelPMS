import { useState } from 'react';
import { X, Printer } from 'lucide-react';
import { printWithFallback } from '../../lib/printReceipt';
import PrintUnavailableNotice from './PrintUnavailableNotice';
import useReceiptPrint, { reprintLabel } from '../../hooks/useReceiptPrint';
import { formatPaymentMethod } from '../../utils/payment';
import { serverNow } from '../../lib/serverClock';
import { hotelToday } from '../../lib/period';

const MAX_PAYMENT_LINES = 3;
export default function ThermalReceiptModal({ isOpen, onClose, reservation, stats, highlightPaymentId = null }) {
  const [printUnavailable, setPrintUnavailable] = useState(false);
  const { record, recordThenPrint } = useReceiptPrint(reservation?.reservationId, 'Thermal');
  if (!isOpen || !reservation) return null;

  // Prints as before; if a phone never opens its print screen, offer Share instead.
  const handlePrint = () => { setPrintUnavailable(false); recordThenPrint(() => printWithFallback(() => setPrintUnavailable(true))); };

  const formatDate = (dateStr) => new Date(dateStr).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const formatTime = (dateStr) => new Date(dateStr).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const formatCurrency = (val) => parseFloat(val || 0).toFixed(2);
  const receiptReference = reservation.confirmationCode || `#${reservation.reservationId?.slice(0, 8).toUpperCase()}`;
  // Thermal paper is a short slip: only money that actually moved, newest few lines.
  const receiptPayments = (reservation.payments || []).filter(p => p.status === 'Completed' || p.status === 'Refunded');
  const hiddenPayments = Math.max(0, receiptPayments.length - MAX_PAYMENT_LINES);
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
    <div className="mobile-dialog-overlay fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm thermal-modal-wrapper">
      <div className="bg-white w-full max-w-sm rounded-2xl shadow-xl overflow-hidden max-h-[90vh] flex flex-col thermal-modal-wrapper">
        
        {/* Screen-only Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-4 border-b border-gray-200 print:hidden">
          <h2 className="min-w-0 text-lg font-bold text-gray-800">Thermal Receipt (80mm)</h2>
          <div className="ml-auto flex items-center gap-2">
            <button onClick={handlePrint} className="inline-flex items-center gap-2 px-3 py-1.5 bg-primary-600 text-white text-xs font-semibold rounded-lg hover:bg-primary-700 transition">
              <Printer size={14} /> Print
            </button>
            <button aria-label="Close receipt" onClick={onClose} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-500 transition">
              <X size={18} />
            </button>
          </div>
        </div>

        {printUnavailable && <PrintUnavailableNotice contentId="thermal-receipt-content" title="Guest receipt" />}

        {/* Scrollable Area */}
        <div className="flex-1 overflow-y-auto p-4 bg-gray-100 thermal-scroll-area">
          
          {/* THE ACTUAL THERMAL RECEIPT CONTENT */}
          <div 
            className="bg-white shadow-lg mx-auto thermal-paper" 
            id="thermal-receipt-content"
            style={{ 
              width: '80mm', 
              fontFamily: "'Courier New', Courier, monospace", 
              fontSize: '12px', 
              lineHeight: '1.4', 
              color: '#000',
              padding: '2mm'
            }}
          >
            {/* Hotel Header */}
            <div className="text-center mb-2">
              <h1 className="text-base font-bold uppercase tracking-wider">{reservation.property?.propertyName || 'Hotel PMS'}</h1>
              {[reservation.property?.address, reservation.property?.city].filter(Boolean).join(', ') && <p className="text-[10px]">{[reservation.property?.address, reservation.property?.city].filter(Boolean).join(', ')}</p>}
              {reservation.property?.primaryPhone && <p className="text-[10px]">Tel: {reservation.property.primaryPhone}</p>}
            </div>

            <div className="border-t border-dashed border-black my-2"></div>

            {/* Receipt Meta */}
            <div className="mb-2 border-2 border-black px-2 py-1.5 text-center">
              <p className="text-[9px] font-bold uppercase tracking-widest">Booking code</p>
              <p className="text-[16px] font-bold tracking-wider">{receiptReference}</p>
            </div>
            <div className="text-[10px] mb-1">
              <div className="flex justify-between gap-2">
                <span>Date: {formatDate(printedAt)}</span>
                <span>Time: {formatTime(printedAt)}</span>
              </div>
              <p className="mt-0.5">Cashier: {reservation.staff?.fullName || 'System'}</p>
              {reprintLabel(record) && <p className="mt-0.5">{reprintLabel(record)}</p>}
            </div>

            <div className="border-t border-dashed border-black my-2"></div>

            {/* Guest Info */}
            <div className="text-[11px] mb-1">
              <p className="font-bold">GUEST: {guest.fullName || ''}</p>
              {guest.phone && <p>{guest.phone}</p>}
            </div>
            <div className="flex justify-between text-[11px] mb-1">
              <span>Check-in: {formatDate(reservation.checkInDate)}</span>
              <span>Departure: {formatDate(latestCheckOutDate)}</span>
            </div>
            <div className="text-[11px] font-bold mb-1">
              TOTAL NIGHTS: {nights}
            </div>

            <div className="border-t border-dashed border-black my-2"></div>

            {/* Charges */}
            <p className="text-[11px] font-bold mb-1">ACCOMMODATION CHARGES:</p>
            {reservation.reservationRooms?.map((rr) => {
              if (rr.removedAt) return penaltyOf(rr) > 0 ? <div key={rr.reservationRoomId} className="flex justify-between text-[11px] mb-1"><span>Cancelled room {rr.roomNumberSnapshot} (kept)</span><span>{formatCurrency(penaltyOf(rr))}</span></div> : null;
              const rate = parseFloat(rr.agreedPricePerNight || 0);
              const roomNights = getRoomNights(rr);
              const subtotal = rate * roomNights;
              return (
                <div key={rr.reservationRoomId} className="text-[11px] mb-1">
                  <div className="flex justify-between">
                    <span>Room {rr.room?.roomNumber || rr.roomNumberSnapshot || 'Removed'} ({rr.roomType?.typeName || rr.roomTypeNameSnapshot || 'Room type removed'})</span>
                  </div>
                  <div className="flex justify-between pl-2">
                    <span>{nightsLabel(roomNights)} x {formatCurrency(rate)}</span>
                    <span>{formatCurrency(subtotal)}</span>
                  </div>
                  {parseFloat(rr.usedNightsAdjustment || 0) !== 0 && (
                    <div className="flex justify-between pl-2">
                      <span>Nights before room change (earlier price)</span>
                      <span>{formatCurrency(parseFloat(rr.usedNightsAdjustment))}</span>
                    </div>
                  )}
                  {penaltyOf(rr) > 0 && (
                    <div className="flex justify-between pl-2">
                      <span>Early departure charge</span>
                      <span>{formatCurrency(penaltyOf(rr))}</span>
                    </div>
                  )}
                  {leftEarlyOn(rr) && <div className="pl-2 text-[10px]">Left early on {leftEarlyOn(rr)}. All booked nights charged.</div>}
                </div>
              );
            })}

            {reservation.charges?.map((charge) => (
              <div key={`c${charge.chargeId}`} className="flex justify-between gap-2 text-[11px] mb-1"><span className="min-w-0 break-words">{charge.description}</span><span>{formatCurrency(charge.amount)}</span></div>
            ))}

            <div className="border-t border-dashed border-black my-2"></div>

            {/* Totals */}
            <div className="flex justify-between text-[11px] mb-1">
              <span>Subtotal:</span>
              <span>{formatCurrency(stats?.totalAmount)} GHS</span>
            </div>
            <div className="flex justify-between text-[11px] mb-1">
              <span>Total Paid:</span>
              <span>{formatCurrency(stats?.totalPaid)} GHS</span>
            </div>
            <div className="border-t border-black my-1"></div>
            <div className="flex justify-between text-sm font-bold mb-2">
              <span>BALANCE DUE:</span>
              <span>{formatCurrency(stats?.balanceDue)} GHS</span>
            </div>

            <div className="border-t border-dashed border-black my-2"></div>

            {/* Payment Details */}
            {receiptPayments.length > 0 && (
              <>
                <p className="text-[11px] font-bold mb-1">PAYMENTS:</p>
                {hiddenPayments > 0 && <p className="text-[9px] mb-1">+ {hiddenPayments} earlier payment{hiddenPayments === 1 ? '' : 's'} (see full receipt)</p>}
                {receiptPayments.slice(-MAX_PAYMENT_LINES).map(p => (
                  <div key={p.paymentId} className="text-[11px] mb-1">
                    <div className="flex justify-between">
                      <span>{formatDate(p.paymentDate)} {formatPaymentMethod(p.paymentMethod)}{p.status === 'Refunded' ? ' (refunded)' : ''}</span>
                      <span>{formatCurrency(p.amount)}</span>
                    </div>
                    {highlightPaymentId != null && String(p.paymentId) === String(highlightPaymentId) && <p className="pl-2 text-[10px] font-bold">** THIS PAYMENT **</p>}
                    {p.gatewayReference && <p className="pl-2 text-[9px]">Ref: {p.gatewayReference}</p>}
                  </div>
                ))}
                <div className="border-t border-dashed border-black my-2"></div>
              </>
            )}

            {/* Footer */}
            <div className="text-center text-[10px] mt-3 mb-1">
              <p className="font-bold">THANK YOU FOR STAYING WITH US!</p>
            </div>
          </div>
        </div>
      </div>

      {/* 🖨️ BULLETPROOF THERMAL PRINT STYLES */}
      <style>{`
        @media print {
          /* 1. Hide EVERYTHING on the screen */
          body * {
            visibility: hidden !important;
          }
          
          /* 2. Show ONLY the receipt and its children */
          #thermal-receipt-content, #thermal-receipt-content * {
            visibility: visible !important;
          }
          
          /* 3. Break the receipt out of the modal overlay */
          #thermal-receipt-content {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 80mm !important;
            max-width: 80mm !important;
            margin: 0 !important;
            padding: 2mm !important;
            background: white !important;
            color: black !important;
            box-shadow: none !important;
            border: none !important;
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
            display: block !important;
            /* Force B&W for thermal */
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            color-adjust: exact !important;
          }

          /* 4. Force ALL parent modal containers to stop acting as fixed overlays */
          .thermal-modal-wrapper, .thermal-scroll-area, .thermal-paper {
            position: static !important;
            inset: auto !important;
            background: transparent !important;
            backdrop-filter: none !important;
            display: block !important;
            padding: 0 !important;
            margin: 0 !important;
            width: auto !important;
            height: auto !important;
            max-height: none !important;
            overflow: visible !important;
            box-shadow: none !important;
            border: none !important;
            transform: none !important;
          }

          /* 5. Page setup */
          @page {
            margin: 0;
            /* FIX: Removed 'size: 80mm auto;' because Chrome/Edge fails to render 
               PDFs when the page height is 'auto'. The content width is locked to 
               80mm above. When printing, set the paper size in your OS/Printer settings. */
          }
        }
      `}</style>
    </div>
  );
}
