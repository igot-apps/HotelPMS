import { useState, useEffect, useRef } from 'react';
import { defaultToday } from '../lib/period';
import { Link, useParams, useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Calendar, Tag, Loader2, CheckCircle2, CreditCard, ShieldCheck, AlertCircle, Clock, Lock } from 'lucide-react';
import BookingSteps from '../components/public/BookingSteps';
import api from '../lib/axios';
import toast from 'react-hot-toast';
import PublicNavbar from '../components/public/PublicNavbar';
import BackButton from '../components/ui/BackButton';
import MomoPaymentPanel from '../components/public/MomoPaymentPanel';
import { reusableCheckoutBooking, checkoutBookingKey } from '../lib/checkout-booking.mjs';
import StayNights from '../components/ui/StayNights';

export default function PublicCheckoutPage() {
  const { propertyCode, roomTypeId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const location = useLocation();
  const savedBooking = useRef(null);
  const paymentBusy = useRef(false);
  const arrivedWithoutDates = useRef(!searchParams.get('checkIn') || !searchParams.get('checkOut'));

  // Keep the hotel and review pages on the same selected stay dates.
  const checkIn = searchParams.get('checkIn') || '';
  const checkOut = searchParams.get('checkOut') || '';
  const updateStayDate = (field, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(field, value);
    else next.delete(field);
    setSearchParams(next, { replace: true });
  };
  const hotelUrl = `/public/${propertyCode}?${searchParams.toString()}`;

  // 🌟 2. Check if user is already logged in (from localStorage)
  const [guestInfo, setGuestInfo] = useState(() => {
    const str = localStorage.getItem('guestInfo');
    try { return str && str !== 'undefined' ? JSON.parse(str) : null; } catch { return null; }
  });
  useEffect(() => {
    const syncGuestSession = () => {
      try {
        const info = JSON.parse(localStorage.getItem('guestInfo') || 'null');
        setGuestInfo(localStorage.getItem('guestToken') ? info : null);
      } catch { setGuestInfo(null); }
    };
    syncGuestSession();
    window.addEventListener('guest-session-changed', syncGuestSession);
    window.addEventListener('storage', syncGuestSession);
    return () => {
      window.removeEventListener('guest-session-changed', syncGuestSession);
      window.removeEventListener('storage', syncGuestSession);
    };
  }, []);
  const hasGuestSession = Boolean(guestInfo && localStorage.getItem('guestToken'));
  const signIn = () => {
    const query = new URLSearchParams(searchParams);
    if (checkIn) query.set('checkIn', checkIn);
    if (checkOut) query.set('checkOut', checkOut);
    navigate('/public/auth', { state: { from: { pathname: location.pathname, search: `?${query}` } } });
  };

  // A direct visit without stay dates returns to the hotel page.
  useEffect(() => {
    if (arrivedWithoutDates.current) {
      navigate(`/public/${propertyCode}`);
    }
  }, [navigate, propertyCode]);

  // Fetch Property (for tax rate)
  const { data: property, isLoading: isLoadingProp } = useQuery({
    queryKey: ['publicProperty', propertyCode],
    queryFn: async () => (await api.get(`/public/${propertyCode}`)).data.data,
  });

  // Fetch Room Types
  const { data: roomTypes, isLoading: isLoadingRooms } = useQuery({
    queryKey: ['publicRooms', propertyCode],
    queryFn: async () => (await api.get(`/public/${propertyCode}/room-types`)).data.data,
  });

  const selectedRoom = roomTypes?.find(r => r.roomTypeId === parseInt(roomTypeId));

  // 🌟 Calculate Pricing Safely (Recalculates when dates change)
  const nights = Math.max(1, Math.ceil((new Date(checkOut) - new Date(checkIn)) / (1000 * 60 * 60 * 24)));
  const basePrice = selectedRoom ? parseFloat(selectedRoom.basePrice) : 0;
  const subtotal = basePrice * nights;
  const taxRate = property ? parseFloat(property.taxPercentage || 0) : 0;
  const taxAmount = subtotal * (taxRate / 100);
  const totalAmount = subtotal + taxAmount;

  // Payment Initialization Mutation
  const initializePaymentMutation = useMutation({
    mutationFn: async (guestData) => {
      // 1. Create the reservation using the CURRENT state dates
      const bookingKey = checkoutBookingKey({ propertyCode, roomTypeId, checkIn, checkOut, guestId: guestData.platformGuestId });
      if (savedBooking.current?.key !== bookingKey) {
        try { savedBooking.current = JSON.parse(sessionStorage.getItem(`checkout-booking:${bookingKey}`) || 'null'); } catch { /* Booking retry still works if storage is unavailable. */ }
      }
      const previousBooking = savedBooking.current;
      savedBooking.current = await reusableCheckoutBooking(previousBooking, bookingKey, async reservationId =>
        (await api.get(`/public/${propertyCode}/reservations/${reservationId}/payment-status`)).data.data);
      if (previousBooking?.key === bookingKey && !savedBooking.current) {
        try { sessionStorage.removeItem(`checkout-booking:${bookingKey}`); } catch { /* Storage is optional. */ }
      }
      if (savedBooking.current?.key !== bookingKey) {
      const resData = await api.post(`/public/${propertyCode}/reservations`, {
        checkInDate: checkIn,
        checkOutDate: checkOut,
        roomTypeId: parseInt(roomTypeId),
        guestFullName: guestData.name,
        guestPhone: guestData.phone,
        guestEmail: guestData.email || undefined,
        platformGuestId: guestData.platformGuestId,
        agreedPricePerNight: basePrice,
      }, { skipErrorToast: true });

      savedBooking.current = { key: bookingKey, reservationId: resData.data.data.reservationId, totalAmount: Number(resData.data.data.totalAmount) };
      try { sessionStorage.setItem(`checkout-booking:${bookingKey}`, JSON.stringify(savedBooking.current)); } catch { /* Keep the in-memory booking ID. */ }
      }
      const reservationId = savedBooking.current.reservationId;

      // 2. Pay with mobile money (Moolre) in the panel below.
      // The booking's own total (from the server) is shown when known, never the page's estimate.
      const serverTotal = Number(savedBooking.current.totalAmount);
      return { reservationId, serverTotal: Number.isFinite(serverTotal) && serverTotal > 0 ? serverTotal : null };
    },
    onSuccess: ({ reservationId, serverTotal }) => { setBookedTotal(serverTotal); setPayingReservationId(reservationId); },
    onError: (err) => {
      if (err.response?.data?.code !== 'ONLINE_BOOKING_PAUSED') {
        toast.error(err.response?.data?.message || 'Could not reserve the room. Please try again.');
      }
    },
    onSettled: () => { paymentBusy.current = false; },
  });
  const bookingPaused = property?.onlineBookingAvailable === false
    || initializePaymentMutation.error?.response?.data?.code === 'ONLINE_BOOKING_PAUSED';

  const [confirmationData, setConfirmationData] = useState(null);
  const [payingReservationId, setPayingReservationId] = useState(null);
  const [bookedTotal, setBookedTotal] = useState(null);
  const paymentReleased = (message) => {
    if (savedBooking.current) {
      try { sessionStorage.removeItem(`checkout-booking:${savedBooking.current.key}`); } catch { /* Storage is optional. */ }
      savedBooking.current = null;
    }
    setPayingReservationId(null);
    toast(message || 'This booking has been released. Check My Reservations.'); navigate('/public/reservations');
  };

  // 🌟 Handle Pay (Smart logic for logged-in vs guest)
  const startPayment = () => {
    if (paymentBusy.current || bookingPaused || payingReservationId) return;

    let name, phone, email, platformGuestId;

    if (hasGuestSession) {
      name = guestInfo.fullName;
      phone = guestInfo.phone;
      email = guestInfo.email;
      platformGuestId = guestInfo.guestId ?? guestInfo.platformGuestId;
    } else {
      signIn();
      return;
    }

    paymentBusy.current = true;
    initializePaymentMutation.mutate({ name, phone, email, platformGuestId });
  };

  const handlePay = (e) => {
    e.preventDefault();
    startPayment();
  };

  // The hotel assistant can prepare the booking first and send the guest here
  // to pay. Open the payment panel straight away on the booking it already made.
  const autoPayStarted = useRef(false);
  useEffect(() => {
    if (autoPayStarted.current) return;
    if (searchParams.get('pay') !== '1') return;
    if (!hasGuestSession || !checkIn || !checkOut) return;
    if (isLoadingProp || isLoadingRooms) return;
    autoPayStarted.current = true;
    startPayment();
  }, [hasGuestSession, checkIn, checkOut, isLoadingProp, isLoadingRooms]); // eslint-disable-line react-hooks/exhaustive-deps

  if (isLoadingProp || isLoadingRooms) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="animate-spin text-primary-600" size={48} />
      </div>
    );
  }

  // ==========================================
  // SUCCESS STATE
  // ==========================================
  if (confirmationData) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-4">
        <div className="max-w-lg w-full bg-surface rounded-2xl shadow-xl border border-border p-8 text-center">
          <div className="w-16 h-16 bg-success-50 rounded-full flex items-center justify-center mx-auto mb-4">
            <CheckCircle2 size={32} className="text-success-600" />
          </div>
          <h1 className="text-2xl font-bold text-text mb-2">Booking Confirmed!</h1>
          <p className="text-text-muted mb-6">Your reservation at {property?.propertyName} has been successfully processed.</p>

          <div className="bg-background p-4 rounded-lg border border-border text-left space-y-3 mb-6">
            <div className="flex justify-between text-sm">
              <span className="text-text-muted">Confirmation Code:</span>
              <span className="font-bold text-primary-600 uppercase tracking-wider">{confirmationData.confirmationCode}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-text-muted">Guest:</span>
              <span className="font-semibold text-text">{confirmationData.guestName}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-text-muted">Total Amount:</span>
              <span className="font-bold text-text">GH₵ {confirmationData.totalAmount.toFixed(2)}</span>
            </div>
          </div>

          <div className="bg-warning-50 border border-warning-200 p-4 rounded-lg text-left mb-6 flex items-start gap-3">
            <AlertCircle size={18} className="text-warning-700 mt-0.5 shrink-0" />
            <div>
              <p className="text-sm font-semibold text-warning-800 mb-1">Notification Status</p>
              <p className="text-xs text-warning-700">
                SMS notifications are currently being configured. Please save your confirmation code above. A confirmation email will be sent shortly if you provided a valid email address.
              </p>
            </div>
          </div>

          <p className="text-xs text-text-muted mb-6">Please save your confirmation code. You will need it for check-in.</p>

          <button
            onClick={() => navigate(`/public/${propertyCode}`)}
            className="w-full py-3 bg-primary-600 text-text-inverted font-bold rounded-lg hover:bg-primary-700 transition"
          >
            Return to Hotel Page
          </button>
        </div>
      </div>
    );
  }

  // ==========================================
  // CHECKOUT STATE
  // ==========================================
  return (
    <div className="min-h-screen bg-background">
      <PublicNavbar />

      <div className="max-w-4xl mx-auto px-4 py-6 sm:py-10">
        <BackButton fallback={hotelUrl} label="Back to rooms" disabled={initializePaymentMutation.isPending} useHistory={false} className="mb-6" />

        <div className="mb-6 rounded-xl border border-border bg-surface p-4 shadow-sm"><BookingSteps current={1} /></div>

        <form onSubmit={handlePay} className="grid min-w-0 grid-cols-1 lg:grid-cols-3 gap-8">

          {/* Left Column: Booking Summary & Guest Details */}
          <div className="min-w-0 lg:col-span-2 space-y-6">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-text sm:text-3xl">Review & pay</h1>
              <p className="mt-1 text-sm text-text-muted">Check your stay, then pay securely to confirm your room.</p>
            </div>

            {/* 🌟 UPDATED: Editable Trip Details */}
            <div className="min-w-0 max-w-full overflow-hidden bg-surface p-4 sm:p-6 rounded-xl border border-border shadow-sm">
              <h2 className="text-lg font-bold text-text mb-4 flex items-center gap-2">
                <Calendar size={20} className="text-primary-600"/> Your Trip
              </h2>
              <div className="min-w-0 max-w-full overflow-hidden p-4 bg-background rounded-lg border border-border space-y-4">
                <div className="flex min-w-0 justify-between items-start gap-3">
                  <div className="min-w-0">
                    <p className="font-bold text-text">{selectedRoom?.typeName || 'Selected Room'}</p>
                    <p className="text-sm text-text-muted">{property?.propertyName} • {property?.city}</p>
                  </div>
                  <p className="shrink-0 text-xs font-bold text-primary-600 bg-primary-50 px-2 py-1 rounded-md border border-primary-100">
                    {nights} Night{nights > 1 ? 's' : ''}
                  </p>
                </div>

                {/* Editable Date Inputs */}
                <div className="grid min-w-0 grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-border">
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">Check In</label>
                    <input
                      type="date"
                      value={checkIn}
                      onChange={(e) => updateStayDate('checkIn', e.target.value)}
                      min={defaultToday()}
                      className="block w-full min-w-0 max-w-full [min-inline-size:0] box-border px-3 py-2 bg-surface border border-border rounded-lg text-sm text-text outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition"
                    />
                  </div>
                  <div className="min-w-0">
                    <label className="block text-[10px] font-bold text-text-muted uppercase mb-1">Check Out<StayNights checkIn={checkIn} checkOut={checkOut} /></label>
                    <input
                      type="date"
                      value={checkOut}
                      onChange={(e) => updateStayDate('checkOut', e.target.value)}
                      min={checkIn}
                      className="block w-full min-w-0 max-w-full [min-inline-size:0] box-border px-3 py-2 bg-surface border border-border rounded-lg text-sm text-text outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition"
                    />
                  </div>
                </div>
              </div>

              {selectedRoom?.amenities?.length > 0 && (
                <div className="flex flex-wrap gap-2 mt-4">
                  {selectedRoom.amenities.map((link) => (
                    <span key={link.amenityId} className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-secondary-50 text-secondary-700 border border-secondary-200">
                      <Tag size={12} /> {link.amenity.name}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Smart Guest Details Section */}
            <div className="bg-surface p-4 sm:p-6 rounded-xl border border-border shadow-sm">
              <h2 className="text-lg font-bold text-text mb-4 flex items-center gap-2">
                <ShieldCheck size={20} className="text-primary-600"/> Guest Details
              </h2>

              {hasGuestSession ? (
                <div className="p-4 bg-background rounded-lg border border-border space-y-1">
                  <p className="text-sm text-text-muted">Booking for:</p>
                  <p className="font-bold text-text">{guestInfo.fullName}</p>
                  <p className="text-sm text-text-muted">{guestInfo.phone} {guestInfo.email ? `• ${guestInfo.email}` : ''}</p>
                </div>

              ) : (
                <div className="space-y-3">
                  <p className="text-sm text-text-muted">Sign in or create an account to continue. Your guest details will come from your account.</p>
                  <button type="button" onClick={signIn} className="font-semibold text-primary-600 hover:underline">Sign in / Create account</button>
                </div>
              )}
            </div>
          </div>

          {/* Right Column: Price Breakdown & Pay */}
          <div className="lg:col-span-1">
            <div className="bg-surface p-4 sm:p-6 rounded-xl border border-border shadow-sm lg:sticky lg:top-20">
              <h2 className="text-lg font-bold text-text mb-4">Price details</h2>
              <div className="space-y-3 text-sm mb-6">
                <div className="flex justify-between text-text">
                  <span>GH₵ {basePrice.toFixed(2)} x {nights} night{nights > 1 ? 's' : ''}</span>
                  <span>GH₵ {subtotal.toFixed(2)}</span>
                </div>
                {taxRate > 0 && (
                  <div className="flex justify-between text-text">
                    <span>Tax ({taxRate}%)</span>
                    <span>GH₵ {taxAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="border-t border-border pt-3 flex justify-between font-bold text-base text-text">
                  <span>Total</span>
                  <span className="text-primary-600">GH₵ {totalAmount.toFixed(2)}</span>
                </div>
              </div>

              {bookingPaused ? (
                <div role="status" className="rounded-lg border border-warning-200 bg-warning-50 p-3 text-sm text-warning-800">
                  <p className="font-semibold">This hotel is temporarily unable to accept online bookings.</p>
                  <p className="mt-1">If you already started a payment, check <Link to="/public/reservations" className="font-semibold underline">My Reservations</Link> for its status.</p>
                </div>
              ) : <>
              <div className="mb-4 space-y-2 rounded-lg border border-primary-100 bg-primary-50/60 p-3 text-xs text-primary-900">
                <p className="flex items-start gap-2 font-semibold"><Clock size={14} className="mt-0.5 shrink-0" /> Your room is held for 10 minutes while you pay.</p>
                <p className="pl-6">If payment doesn't go through, open <Link to="/public/reservations" className="min-h-11 inline-flex items-center font-semibold underline">My Reservations</Link> and tap <strong>Pay</strong> to try again within that time.</p>
                <p className="flex items-start gap-2"><AlertCircle size={14} className="mt-0.5 shrink-0" /> Double-check your dates — changes after payment may need the hotel's approval.</p>
              </div>
              {property && <p role="note" className="mb-4 rounded-lg border border-warning-100 bg-warning-50 p-3 text-xs font-semibold text-warning-700"><AlertCircle size={14} className="mr-1 inline -mt-0.5" /> Non-refundable: online payments are not refunded, even if you cancel.</p>}

              {payingReservationId ? (
                <>
                  <MomoPaymentPanel
                    propertyCode={propertyCode}
                    reservationId={payingReservationId}
                    amount={bookedTotal ?? totalAmount}
                    defaultPhone={guestInfo?.phone}
                    testMode={property?.paymentTestMode}
                    onPaid={reference => navigate(`/public/${propertyCode}/booking-success${reference ? `?reference=${encodeURIComponent(reference)}` : ''}`)}
                    onReleased={paymentReleased}
                  />
                  <Link to="/public/reservations" className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-lg border border-border px-4 text-sm font-semibold text-primary-700">Go to My Reservations to retry later</Link>
                </>
              ) : <>
              <button
                type="submit"
                disabled={initializePaymentMutation.isPending}
                className="w-full py-3 bg-primary-600 text-text-inverted font-bold rounded-lg hover:bg-primary-700 transition flex items-center justify-center gap-2 disabled:opacity-50 shadow-lg shadow-primary-600/20"
              >
                {initializePaymentMutation.isPending ? (
                  <><Loader2 className="animate-spin" size={18} /> Initializing...</>
                ) : (
                  <><CreditCard size={18} /> {hasGuestSession ? 'Continue to secure payment' : 'Sign in to continue'}</>
                )}
              </button>

              <div className="mt-4 flex items-center justify-center gap-2 text-[11px] text-text-muted">
                <Lock size={12} className="shrink-0" />
                <span>Secure mobile money checkout by Moolre · MTN · Telecel · AT</span>
              </div>
              </>}
              </>}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
