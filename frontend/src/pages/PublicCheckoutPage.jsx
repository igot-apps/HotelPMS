import { useState, useEffect, useRef } from 'react';
import { defaultToday } from '../lib/period';
import { Link, useParams, useSearchParams, useNavigate, useLocation } from 'react-router-dom';
import { useQuery, useMutation } from '@tanstack/react-query';
import { Calendar, Check, ChevronDown, Loader2, CheckCircle2, CreditCard, AlertCircle, Clock, Lock, Moon } from 'lucide-react';
import BookingSteps from '../components/public/BookingSteps';
import api from '../lib/axios';
import toast from 'react-hot-toast';
import PublicNavbar from '../components/public/PublicNavbar';
import BackButton from '../components/ui/BackButton';
import MomoPaymentPanel from '../components/public/MomoPaymentPanel';
import { reusableCheckoutBooking, checkoutBookingKey } from '../lib/checkout-booking.mjs';
import StayNights from '../components/ui/StayNights';
import NightsStepper from '../components/public/NightsStepper';
import { publicImageSrc } from '../lib/publicImages';
import './landing.css';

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
  // The chosen room's own photo when it has one, otherwise the hotel's cover photo.
  const coverPhoto = selectedRoom?.coverImage || property?.coverImage ? publicImageSrc(selectedRoom?.coverImage || property.coverImage) : null;
  const prettyDate = value => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return '—';
    return new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GH', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  };
  const dateInputClass = 'block w-full min-w-0 max-w-full [min-inline-size:0] box-border rounded-xl border border-[#0c2a21]/15 bg-[var(--paper)]/60 px-3 py-2.5 text-sm text-[var(--ink)] outline-none transition focus:border-emerald-600 focus:ring-2 focus:ring-emerald-600/20';

  return (
    <div className="lp min-h-screen">
      <PublicNavbar />

      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
        <BackButton fallback={hotelUrl} label="Back to rooms" disabled={initializePaymentMutation.isPending} useHistory={false} className="mb-6" />

        <div className="lp-fade mb-8 rounded-2xl border border-[#0c2a21]/10 bg-white/70 p-4"><BookingSteps current={1} /></div>

        <form onSubmit={handlePay} className="grid min-w-0 grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start">

          {/* Left: stay and guest */}
          <div className="min-w-0 space-y-6">
            <div className="lp-fade" style={{ animationDelay: '80ms' }}>
              <p className="lp-mono text-xs font-semibold uppercase text-[var(--leaf)]">Almost there</p>
              <h1 className="lp-serif mt-2 text-4xl font-semibold sm:text-5xl">Review &amp; pay</h1>
              <p className="mt-2 text-[var(--ink-soft)]">Check your stay, then pay securely to confirm your room.</p>
            </div>

            <section className="lp-fade min-w-0 max-w-full overflow-hidden rounded-3xl border border-[#0c2a21]/10 bg-white p-5 sm:p-7" style={{ animationDelay: '160ms' }}>
              <div className="flex min-w-0 items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="lp-mono text-[11px] font-semibold uppercase text-[var(--ink-soft)]">Your stay</p>
                  <h2 className="lp-serif mt-1 text-2xl font-semibold">{selectedRoom?.typeName || 'Selected Room'}</h2>
                  <p className="text-sm text-[var(--ink-soft)]">{property?.propertyName} • {property?.city}</p>
                </div>
                <p className="shrink-0 rounded-full bg-[var(--ink)] px-3 py-1 text-xs font-bold text-white">
                  {nights} Night{nights > 1 ? 's' : ''}
                </p>
              </div>

              {/* Arrival → departure at a glance */}
              <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-3 rounded-2xl bg-[var(--paper)]/70 p-4 text-center">
                <div className="min-w-0">
                  <p className="lp-mono text-[10px] uppercase text-[var(--ink-soft)]">Check in</p>
                  <p className="lp-serif mt-1 truncate text-lg font-semibold sm:text-xl">{prettyDate(checkIn)}</p>
                  {property?.checkInTime && <p className="text-xs text-[var(--ink-soft)]">from {property.checkInTime}</p>}
                </div>
                <div className="flex items-center gap-1 text-[var(--clay)]" aria-hidden="true">
                  <span className="h-px w-5 bg-current sm:w-10" /><Moon size={15} /><span className="h-px w-5 bg-current sm:w-10" />
                </div>
                <div className="min-w-0">
                  <p className="lp-mono text-[10px] uppercase text-[var(--ink-soft)]">Check out</p>
                  <p className="lp-serif mt-1 truncate text-lg font-semibold sm:text-xl">{prettyDate(checkOut)}</p>
                  {property?.checkOutTime && <p className="text-xs text-[var(--ink-soft)]">by {property.checkOutTime}</p>}
                </div>
              </div>

              {/* Editable dates */}
              <details className="group mt-4">
                <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm font-semibold text-[var(--leaf)] [&::-webkit-details-marker]:hidden">
                  <Calendar size={16} /> Change dates <ChevronDown size={16} className="transition group-open:rotate-180" />
                </summary>
                <div className="mt-2 grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="min-w-0">
                    <label htmlFor="checkout-check-in" className="lp-mono mb-1 block text-[10px] font-semibold uppercase text-[var(--ink-soft)]">Check In</label>
                    <input id="checkout-check-in" type="date" value={checkIn} onChange={(e) => updateStayDate('checkIn', e.target.value)} min={defaultToday()} className={dateInputClass} />
                  </div>
                  <div className="min-w-0">
                    <label htmlFor="checkout-check-out" className="lp-mono mb-1 block text-[10px] font-semibold uppercase text-[var(--ink-soft)]">Check Out<StayNights checkIn={checkIn} checkOut={checkOut} /></label>
                    <input id="checkout-check-out" type="date" value={checkOut} onChange={(e) => updateStayDate('checkOut', e.target.value)} min={checkIn} className={dateInputClass} />
                  </div>
                  <NightsStepper checkIn={checkIn} checkOut={checkOut} onChange={(value) => updateStayDate('checkOut', value)} className="sm:col-span-2" />
                </div>
              </details>

              {selectedRoom?.amenities?.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-2 border-t border-[#0c2a21]/10 pt-4">
                  {selectedRoom.amenities.map((link) => (
                    <span key={link.amenityId} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--paper)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-soft)]">
                      <Check size={13} className="text-[var(--leaf)]" /> {link.amenity.name}
                    </span>
                  ))}
                </div>
              )}
            </section>

            <section className="lp-fade rounded-3xl border border-[#0c2a21]/10 bg-white p-5 sm:p-7" style={{ animationDelay: '240ms' }}>
              <p className="lp-mono text-[11px] font-semibold uppercase text-[var(--ink-soft)]">Guest details</p>
              {hasGuestSession ? (
                <div className="mt-3 flex items-center gap-4">
                  <span className="lp-serif flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] text-xl font-semibold text-[var(--mint)]">{guestInfo.fullName?.[0] || '?'}</span>
                  <div className="min-w-0">
                    <p className="text-sm text-[var(--ink-soft)]">Booking for:</p>
                    <p className="truncate font-bold">{guestInfo.fullName}</p>
                    <p className="truncate text-sm text-[var(--ink-soft)]">{guestInfo.phone} {guestInfo.email ? `• ${guestInfo.email}` : ''}</p>
                  </div>
                </div>
              ) : (
                <div className="mt-3 space-y-3">
                  <p className="text-sm text-[var(--ink-soft)]">Sign in or create an account to continue. Your guest details will come from your account.</p>
                  <button type="button" onClick={signIn} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-[#0c2a21]/25 px-5 font-semibold transition hover:bg-[var(--paper)]">Sign in / Create account</button>
                </div>
              )}
            </section>

            {!bookingPaused && (
              <section className="lp-fade grid gap-3 sm:grid-cols-2" style={{ animationDelay: '320ms' }}>
                <div className="rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
                  <p className="flex items-start gap-2 font-semibold"><Clock size={16} className="mt-0.5 shrink-0" /> Your room is held for 10 minutes while you pay.</p>
                  <p className="mt-1 pl-6 text-xs leading-5">If payment doesn't go through, open <Link to="/public/reservations" className="font-semibold underline">My Reservations</Link> and tap <strong>Pay</strong> to try again within that time.</p>
                </div>
                <div className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">
                  <p className="flex items-start gap-2 font-semibold"><AlertCircle size={16} className="mt-0.5 shrink-0" /> Double-check your dates — changes after payment may need the hotel's approval.</p>
                  {property && <p role="note" className="mt-1 pl-6 text-xs leading-5">Non-refundable: online payments are not refunded, even if you cancel.</p>}
                </div>
              </section>
            )}
          </div>

          {/* Right: the bill, styled like a receipt */}
          <aside className="lp-fade lg:sticky lg:top-20" style={{ animationDelay: '200ms' }}>
            <div className="lp-receipt overflow-hidden rounded-t-3xl shadow-[0_30px_60px_-30px_rgba(12,42,33,.55)]">
              <div className="relative h-36 overflow-hidden bg-[var(--ink)]">
                {coverPhoto ? <img src={coverPhoto} alt="" className="h-full w-full object-cover" width="1280" height="900" /> : <div className="hp-pattern h-full w-full" />}
                <div className="absolute inset-0 bg-gradient-to-t from-black/70 to-transparent" />
                <p className="lp-serif absolute bottom-3 left-5 right-5 truncate text-2xl font-semibold text-white">{property?.propertyName}</p>
              </div>

              <div className="p-5 sm:p-6">
                <h2 className="lp-mono text-[11px] font-semibold uppercase text-[var(--ink-soft)]">Price details</h2>
                <div className="lp-mono mt-4 space-y-3 text-sm">
                  <div className="flex justify-between gap-3">
                    <span>GH₵ {basePrice.toFixed(2)} x {nights} night{nights > 1 ? 's' : ''}</span>
                    <span>GH₵ {subtotal.toFixed(2)}</span>
                  </div>
                  {taxRate > 0 && (
                    <div className="flex justify-between gap-3">
                      <span>Tax ({taxRate}%)</span>
                      <span>GH₵ {taxAmount.toFixed(2)}</span>
                    </div>
                  )}
                </div>
                <div className="mt-4 flex items-end justify-between gap-3 border-t border-dashed border-[#0c2a21]/25 pt-4">
                  <span className="font-bold">Total</span>
                  <span className="lp-serif text-4xl font-semibold text-[var(--leaf)]">GH₵ {totalAmount.toFixed(2)}</span>
                </div>

                <div className="mt-6">
                  {bookingPaused ? (
                    <div role="status" className="rounded-xl border border-warning-200 bg-warning-50 p-3 text-sm text-warning-800">
                      <p className="font-semibold">This hotel is temporarily unable to accept online bookings.</p>
                      <p className="mt-1">If you already started a payment, check <Link to="/public/reservations" className="font-semibold underline">My Reservations</Link> for its status.</p>
                    </div>
                  ) : payingReservationId ? (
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
                      <Link to="/public/reservations" className="mt-3 inline-flex min-h-11 w-full items-center justify-center rounded-full border border-[#0c2a21]/20 px-4 text-sm font-semibold text-[var(--leaf)]">Go to My Reservations to retry later</Link>
                    </>
                  ) : (
                    <>
                      <button
                        type="submit"
                        disabled={initializePaymentMutation.isPending}
                        className="group flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full bg-[var(--ink)] px-6 py-3 font-bold text-white transition hover:bg-[var(--leaf)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-emerald-300 active:scale-[0.99] disabled:opacity-50"
                      >
                        {initializePaymentMutation.isPending ? (
                          <><Loader2 className="animate-spin" size={18} /> Initializing...</>
                        ) : (
                          <><CreditCard size={18} /> {hasGuestSession ? 'Continue to secure payment' : 'Sign in to continue'}</>
                        )}
                      </button>
                      <div className="mt-4 flex items-center justify-center gap-2 text-[11px] text-[var(--ink-soft)]">
                        <Lock size={12} className="shrink-0" />
                        <span>Secure mobile money checkout by Moolre · MTN · Telecel · AT</span>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>
            <div className="h-3" />
          </aside>
        </form>
      </div>
    </div>
  );
}
